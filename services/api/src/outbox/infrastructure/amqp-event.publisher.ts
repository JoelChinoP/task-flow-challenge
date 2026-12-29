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
  private channel?: Promise<ConfirmedChannel>;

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
  }

  async publish(event: PendingEvent): Promise<void> {
    // Shared by the whole batch. While disconnected it stays unresolved until
    // the reconnection, so retries wait for the same channel.
    this.channel ??= this.openChannel();
    const opening = this.channel;
    // Waiting for the channel has its own limit: giving up here must not leave
    // a publication behind that would run on reconnection.
    const channel = await rejectAfter(TIMEOUT_MS, opening);
    try {
      await rejectAfter(TIMEOUT_MS, channel.publish(event));
    } catch (error) {
      // A channel that does not confirm in time is not trusted again.
      if (error instanceof TimeoutError && this.channel === opening) {
        this.channel = undefined;
        channel.close().catch(() => {});
      }
      throw error;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }

  private openChannel(): Promise<ConfirmedChannel> {
    const opening = this.connection.createConfirmChannel().then((channel) => {
      channel.on('error', (error) => this.logger.warn(`Channel failed: ${error.message}`));
      channel.on('close', () => this.forget(opening));
      return new ConfirmedChannel(channel);
    });
    opening.catch(() => this.forget(opening));
    return opening;
  }

  private forget(channel: Promise<ConfirmedChannel>): void {
    if (this.channel === channel) this.channel = undefined;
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
