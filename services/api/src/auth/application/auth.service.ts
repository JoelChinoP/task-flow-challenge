import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InvalidCredentialsError, UnauthenticatedError, type User } from '../domain/user.js';
import { type AccessToken, PasswordHasher, TokenService, UserRepository } from './ports.js';

export interface Credentials {
  email: string;
  password: string;
}

export interface Session {
  user: User;
  accessToken: AccessToken;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register({ email, password }: Credentials): Promise<Session> {
    const user: User = {
      id: randomUUID(),
      email: normalizeEmail(email),
      passwordHash: await this.hasher.hash(password),
      createdAt: new Date(),
    };
    await this.users.insert(user);
    return { user, accessToken: await this.tokens.issue(user.id) };
  }

  async login({ email, password }: Credentials): Promise<Session> {
    const user = await this.users.findByEmail(normalizeEmail(email));
    // Verify even without a user: a faster answer would reveal that the email is unknown.
    const matches = await this.hasher.verify(password, user?.passwordHash ?? null);
    if (!user || !matches) throw new InvalidCredentialsError();
    return { user, accessToken: await this.tokens.issue(user.id) };
  }

  /** Resolves the user behind a token, which may have been deleted since it was issued. */
  async authenticate(token: string): Promise<User> {
    const userId = await this.tokens.verify(token);
    const user = userId && (await this.users.findById(userId));
    if (!user) throw new UnauthenticatedError();
    return user;
  }
}

/** Registration and login must agree on this, or a user could be locked out. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
