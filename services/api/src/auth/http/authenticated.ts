import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { ErrorResponse } from '../../http/error.response.js';
import { AuthService } from '../application/auth.service.js';
import { UnauthenticatedError } from '../domain/user.js';

type AuthenticatedRequest = FastifyRequest & { userId: string };

@Injectable()
export class BearerAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer +(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthenticatedError();
    request.userId = (await this.auth.authenticate(token)).id;
    return true;
  }
}

/** Requires a valid access token and documents it in OpenAPI. */
export const Authenticated = () =>
  applyDecorators(
    UseGuards(BearerAuthGuard),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ type: ErrorResponse, description: 'UNAUTHENTICATED' }),
  );

/** Id of the user behind the token. Only available on `@Authenticated()` routes. */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().userId,
);
