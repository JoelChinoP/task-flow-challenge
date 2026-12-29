import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorResponse } from '../../http/error.response.js';
import { AuthService } from '../application/auth.service.js';
import { CredentialsRequest, SessionResponse } from './auth.dto.js';

@ApiTags('auth')
@ApiBadRequestResponse({ type: ErrorResponse })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiCreatedResponse({ type: SessionResponse })
  @ApiConflictResponse({ type: ErrorResponse, description: 'EMAIL_TAKEN' })
  async register(@Body() credentials: CredentialsRequest): Promise<SessionResponse> {
    return SessionResponse.from(await this.auth.register(credentials));
  }

  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ type: SessionResponse })
  @ApiUnauthorizedResponse({ type: ErrorResponse, description: 'INVALID_CREDENTIALS' })
  async login(@Body() credentials: CredentialsRequest): Promise<SessionResponse> {
    return SessionResponse.from(await this.auth.login(credentials));
  }
}
