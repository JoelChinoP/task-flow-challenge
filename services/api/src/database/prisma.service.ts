import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../config/app-config.js';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(config: AppConfig) {
    super({
      // Without a connection timeout, requests would hang while PostgreSQL is unreachable.
      adapter: new PrismaPg({
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: 3_000,
      }),
    });
  }

  // Runs after the HTTP server has closed, so in-flight requests can finish.
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
