import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { PasswordHasher } from '../application/ports.js';

@Injectable()
export class Argon2PasswordHasher extends PasswordHasher {
  /** Same parameters as the real hashes, so verifying against it costs the same. */
  private readonly dummyHash = this.hash(randomBytes(32).toString('hex'));

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(password: string, hash: string | null): Promise<boolean> {
    const matches = await argon2.verify(hash ?? (await this.dummyHash), password);
    return hash !== null && matches;
  }
}
