import { Module } from '@nestjs/common';
import { AuthService } from './application/auth.service.js';
import { PasswordHasher, TokenService, UserRepository } from './application/ports.js';
import { AuthController } from './http/auth.controller.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import { JwtTokenService } from './infrastructure/jwt-token.service.js';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    { provide: UserRepository, useClass: PrismaUserRepository },
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
    { provide: TokenService, useClass: JwtTokenService },
  ],
  exports: [AuthService],
})
export class AuthModule {}
