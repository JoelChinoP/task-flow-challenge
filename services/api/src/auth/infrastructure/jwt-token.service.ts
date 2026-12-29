import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfig } from '../../config/app-config.js';
import { type AccessToken, TokenService } from '../application/ports.js';

const ISSUER = 'taskflow-api';
const AUDIENCE = 'taskflow-web';
const EXPIRES_IN_SECONDS = 3600;

@Injectable()
export class JwtTokenService extends TokenService {
  private readonly jwt: JwtService;

  constructor(config: AppConfig) {
    super();
    this.jwt = new JwtService({
      secret: config.jwtSecret,
      signOptions: {
        algorithm: 'HS256',
        issuer: ISSUER,
        audience: AUDIENCE,
        expiresIn: EXPIRES_IN_SECONDS,
      },
      verifyOptions: { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE },
    });
  }

  async issue(userId: string): Promise<AccessToken> {
    const value = await this.jwt.signAsync({ sub: userId });
    return { value, expiresInSeconds: EXPIRES_IN_SECONDS };
  }

  async verify(token: string): Promise<string | null> {
    try {
      const { sub } = await this.jwt.verifyAsync<{ sub: string }>(token);
      return sub;
    } catch {
      return null;
    }
  }
}
