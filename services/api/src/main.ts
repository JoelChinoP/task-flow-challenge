import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { AppConfig } from './config/app-config.js';
import { configureApp, createHttpAdapter } from './configure-app.js';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, createHttpAdapter(), {
  logger: new ConsoleLogger({ json: true, colors: false }),
});
configureApp(app);
app.enableShutdownHooks();
await app.listen(app.get(AppConfig).port, '0.0.0.0');
