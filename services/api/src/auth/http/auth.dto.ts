import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';
import { normalizeEmail, type Session } from '../application/auth.service.js';

export class CredentialsRequest {
  // Normalized before validation: surrounding spaces are accepted, and lowercasing
  // can change the length that is checked.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail()
  @ApiProperty({ example: 'ana@example.com', maxLength: 254 })
  email!: string;

  @IsString()
  @Length(8, 128)
  @ApiProperty({ example: 'correct horse battery', minLength: 8, maxLength: 128 })
  password!: string;
}

class SessionUser {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ana@example.com' })
  email!: string;
}

export class SessionResponse {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType!: 'Bearer';

  @ApiProperty({ example: 3600, description: 'Seconds' })
  expiresIn!: number;

  @ApiProperty()
  user!: SessionUser;

  static from({ accessToken, user }: Session): SessionResponse {
    return {
      accessToken: accessToken.value,
      tokenType: 'Bearer',
      expiresIn: accessToken.expiresInSeconds,
      user: { id: user.id, email: user.email },
    };
  }
}
