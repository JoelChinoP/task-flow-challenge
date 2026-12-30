import type { IncomingMessage } from 'node:http';
import { ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AllExceptionsFilter, validationError } from './http/all-exceptions.filter.js';
import { runWithTraceId, toTraceId, TRACE_HEADER } from './shared/trace.js';

const MAX_BODY_BYTES = 16 * 1024;

export function createHttpAdapter(): FastifyAdapter {
  const adapter = new FastifyAdapter({
    bodyLimit: MAX_BODY_BYTES,
    genReqId: (request: IncomingMessage) => toTraceId(request.headers[TRACE_HEADER]),
    // The router rejects malformed URLs before Nest and its filters see the request.
    frameworkErrors: (error: Error, request: FastifyRequest, reply: FastifyReply) => {
      void reply
        .status(400)
        .header(TRACE_HEADER, request.id)
        .send({ ...validationError([error.message]), traceId: request.id });
    },
  });
  const server = adapter.getInstance();
  server.addHook('onRequest', (request, reply, done) => {
    void reply.header(TRACE_HEADER, request.id);
    done();
  });
  // Once the body is read: reading it would leave the context of an earlier hook behind.
  server.addHook('preHandler', (request, _reply, done) => runWithTraceId(request.id, done));
  return adapter;
}

/** HTTP setup shared by the server and the tests. */
export function configureApp(app: NestFastifyApplication): void {
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const openApi = new DocumentBuilder()
    .setTitle('TaskFlow API')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/v1/docs', app, () => SwaggerModule.createDocument(app, openApi));
}
