import { JwtService } from '@nestjs/jwt';
import type { AppConfig } from '../../config/app-config.js';
import { Argon2PasswordHasher } from './argon2-password-hasher.js';
import { JwtTokenService } from './jwt-token.service.js';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('hashes with Argon2id and verifies', async () => {
    const hash = await hasher.hash('correct horse');
    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(hasher.verify('correct horse', hash)).resolves.toBe(true);
    await expect(hasher.verify('wrong', hash)).resolves.toBe(false);
  });

  it('never matches a missing hash', async () => {
    await expect(hasher.verify('anything', null)).resolves.toBe(false);
  });
});

describe('JwtTokenService', () => {
  const secret = 's'.repeat(32);
  const tokens = new JwtTokenService({ jwtSecret: secret } as AppConfig);
  const valid = { issuer: 'taskflow-api', audience: 'taskflow-web', expiresIn: 60 };
  const sign = (options: object) =>
    new JwtService({ secret }).sign({ sub: 'user' }, { ...valid, ...options });

  it('verifies the tokens it issues', async () => {
    const { value, expiresInSeconds } = await tokens.issue('user');
    expect(expiresInSeconds).toBe(3600);
    await expect(tokens.verify(value)).resolves.toBe('user');
  });

  it.each([
    ['an expired token', { expiresIn: -1 }],
    ['another issuer', { issuer: 'other' }],
    ['another audience', { audience: 'other' }],
    ['another algorithm', { algorithm: 'HS512' }],
    ['another secret', { secret: 'x'.repeat(32) }],
  ])('rejects %s', async (_case, options) => {
    await expect(tokens.verify(sign({}))).resolves.toBe('user');
    await expect(tokens.verify(sign(options))).resolves.toBeNull();
  });
});
