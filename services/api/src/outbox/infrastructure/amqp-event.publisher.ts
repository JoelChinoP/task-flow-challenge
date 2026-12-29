import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { connect, type RecoveringChannelModel } from 'amqplib';
import { AppConfig } from '../../config/app-config.js';
import { EventPublisher, type PendingEvent } from '../application/ports.js';
import { ConfirmedChannel } from './confirmed-channel.js';

const TIMEOUT_MS = 5_000;

@Injectable()
export class AmqpEventPublisher
  extends EventPublisher
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(AmqpEventPublisher.name);
  private connection!: RecoveringChannelModel;
  private channel?: ConfirmedChannel;
  private opening = false;

  constructor(private readonly config: AppConfig) {
    super();
  }

  async onModuleInit(): Promise<void> {
    // amqplib reconnects on its own. Not waiting for the first connection lets
    // the API start and serve requests without RabbitMQ.
    this.connection = await connect(this.config.amqpUrl, {
      timeout: TIMEOUT_MS,
      recovery: { waitForConnect: false, maxDelay: 5_000 },
    });
    this.connection.on('connect', () => this.logger.log('Connected to RabbitMQ'));
    this.connection.on('connect-failed', (error) => this.logConnectionProblem(error));
    this.connection.on('disconnect', (error) => this.logConnectionProblem(error));
    // An 'error' without a listener would crash the process. 'disconnect' follows.
    this.connection.on('error', () => {});
    this.openChannel();
  }

  async publish(event: PendingEvent): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      // Failing at once keeps the event pending without piling up waits during an outage.
      this.openChannel();
      throw new Error('RabbitMQ channel is not open');
    }
    try {
      await rejectAfter(TIMEOUT_MS, channel.publish(event));
    } catch (error) {
      // A channel that does not confirm in time is not trusted again.
      if (error instanceof TimeoutError && this.channel === channel) {
        this.channel = undefined;
        channel.close().catch(() => {});
      }
      throw error;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }

  /** While disconnected, amqplib completes this after reconnecting. */
  private openChannel(): void {
    if (this.opening) return;
    this.opening = true;
    this.connection
      .createConfirmChannel()
      .then((channel) => {
        const confirmed = new ConfirmedChannel(channel);
        channel.on('error', (error) => this.logger.warn(`Channel failed: ${error.message}`));
        channel.on('close', () => {
          if (this.channel === confirmed) this.channel = undefined;
        });
        this.channel = confirmed;
      })
      .catch((error: Error) => this.logger.warn(`Channel not opened: ${error.message}`))
      .finally(() => {
        this.opening = false;
      });
  }

  private logConnectionProblem(error: Error): void {
    this.logger.warn(`RabbitMQ is unavailable, retrying: ${error.message}`);
  }
}

class TimeoutError extends Error {}

async function rejectAfter<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`No answer from RabbitMQ in ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
