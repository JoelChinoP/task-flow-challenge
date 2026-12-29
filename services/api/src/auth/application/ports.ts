import type { NewUser, User } from '../domain/user.js';

export abstract class UserRepository {
  /** Throws EmailTakenError when another user has the same email. */
  abstract insert(user: NewUser): Promise<User>;
  abstract findByEmail(email: string): Promise<User | null>;
  abstract findById(id: string): Promise<User | null>;
}

export abstract class PasswordHasher {
  abstract hash(password: string): Promise<string>;
  /** A null hash never matches, but takes as long to reject as a real one. */
  abstract verify(password: string, hash: string | null): Promise<boolean>;
}

export interface AccessToken {
  value: string;
  expiresInSeconds: number;
}

export abstract class TokenService {
  abstract issue(userId: string): Promise<AccessToken>;
  /** Returns the user id, or null when the token is invalid or expired. */
  abstract verify(token: string): Promise<string | null>;
}
