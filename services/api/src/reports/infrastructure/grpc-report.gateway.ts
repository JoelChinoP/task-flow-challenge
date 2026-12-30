import {
  type Client,
  credentials,
  loadPackageDefinition,
  Metadata,
  type requestCallback,
  type ServiceClientConstructor,
} from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';
import { PROTO_DIR } from '../../contracts.js';
import { currentTraceId, TRACE_HEADER } from '../../shared/trace.js';
import {
  type Report,
  ReportGateway,
  ReportUnavailableError,
} from '../application/report.gateway.js';

const DEADLINE_MS = 2_000;

/** The proto-loader leaves out fields with their default value, zeros included. */
export interface GetReportResponse {
  pendingTasks?: number;
  completedTasks?: number;
  averageResolutionSeconds?: number;
  generatedAt?: { seconds?: number; nanos?: number };
}

type AnalyticsClient = Client & {
  getReport(
    request: { userId: string },
    metadata: Metadata,
    options: { deadline: number },
    callback: requestCallback<GetReportResponse>,
  ): void;
};

@Injectable()
export class GrpcReportGateway extends ReportGateway implements OnApplicationShutdown {
  private readonly logger = new Logger(GrpcReportGateway.name);
  private readonly client: AnalyticsClient;

  constructor(config: AppConfig) {
    super();
    const definition = loadSync('analytics/v1/analytics.proto', {
      includeDirs: [PROTO_DIR],
      longs: Number,
    });
    const AnalyticsService = loadPackageDefinition(definition)['analytics'] as unknown as {
      v1: { AnalyticsService: ServiceClientConstructor };
    };
    this.client = new AnalyticsService.v1.AnalyticsService(
      config.analyticsGrpcUrl,
      credentials.createInsecure(),
      {
        // The defaults back off for up to two minutes and cache DNS for 30 seconds,
        // which would keep reports failing long after the worker is back.
        'grpc.initial_reconnect_backoff_ms': 200,
        'grpc.max_reconnect_backoff_ms': 1_000,
        'grpc.dns_min_time_between_resolutions_ms': 1_000,
      },
    ) as unknown as AnalyticsClient;
  }

  async getReport(userId: string): Promise<Report> {
    try {
      return toReport(await this.call(userId));
    } catch (error) {
      this.logger.warn(`GetReport failed: ${error instanceof Error ? error.message : error}`);
      throw new ReportUnavailableError();
    }
  }

  onApplicationShutdown(): void {
    this.client.close();
  }

  private call(userId: string): Promise<GetReportResponse> {
    // Within the deadline, wait for a reconnection instead of failing at once.
    const metadata = new Metadata({ waitForReady: true });
    const traceId = currentTraceId();
    if (traceId) metadata.set(TRACE_HEADER, traceId);
    return new Promise((resolve, reject) => {
      this.client.getReport(
        { userId },
        metadata,
        { deadline: Date.now() + DEADLINE_MS },
        (error, response) => {
          if (error || !response) reject(error ?? new Error('Empty response'));
          else resolve(response);
        },
      );
    });
  }
}

export function toReport(response: GetReportResponse): Report {
  const { generatedAt } = response;
  if (!generatedAt) throw new Error('GetReportResponse has no generated_at');
  return {
    pendingTasks: response.pendingTasks ?? 0,
    completedTasks: response.completedTasks ?? 0,
    averageResolutionSeconds: response.averageResolutionSeconds ?? null,
    generatedAt: new Date(
      (generatedAt.seconds ?? 0) * 1000 + Math.floor((generatedAt.nanos ?? 0) / 1_000_000),
    ),
  };
}
