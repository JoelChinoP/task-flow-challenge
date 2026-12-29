import type { AppConfig } from '../../config/app-config.js';
import { ReportUnavailableError } from '../application/report.gateway.js';
import { GrpcReportGateway, toReport } from './grpc-report.gateway.js';

const generatedAt = { seconds: 1_798_542_000, nanos: 500_000_000 };

describe('toReport', () => {
  it('maps an unset average to null and unset counters to zero', () => {
    expect(toReport({ pendingTasks: 1, generatedAt })).toEqual({
      pendingTasks: 1,
      completedTasks: 0,
      averageResolutionSeconds: null,
      generatedAt: new Date(1_798_542_000_500),
    });
  });

  it('keeps an average of zero', () => {
    const report = toReport({ completedTasks: 1, averageResolutionSeconds: 0, generatedAt });
    expect(report.averageResolutionSeconds).toBe(0);
  });
});

describe('GrpcReportGateway', () => {
  it('gives up at the deadline when the worker is down', async () => {
    const gateway = new GrpcReportGateway({ analyticsGrpcUrl: '127.0.0.1:1' } as AppConfig);
    const startedAt = Date.now();
    await expect(gateway.getReport('user')).rejects.toThrow(ReportUnavailableError);
    expect(Date.now() - startedAt).toBeLessThan(3_000);
    gateway.onApplicationShutdown();
  });
});
