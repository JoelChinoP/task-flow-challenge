import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from './app-config.js';

const env = {
  DATABASE_URL: 'postgresql://user:db-password@localhost/tasks',
  AMQP_URL: 'amqp://localhost',
  JWT_SECRET: 's'.repeat(32),
  ANALYTICS_GRPC_URL: 'worker:50051',
};

describe('loadConfig', () => {
  it('reads the variables and defaults the port', () => {
    expect(loadConfig(env)).toEqual({
      databaseUrl: env.DATABASE_URL,
      amqpUrl: env.AMQP_URL,
      jwtSecret: env.JWT_SECRET,
      analyticsGrpcUrl: env.ANALYTICS_GRPC_URL,
      port: 3000,
    });
  });

  it('reads a secret from the file in NAME_FILE', () => {
    const directory = mkdtempSync(join(tmpdir(), 'taskflow-'));
    try {
      const file = join(directory, 'jwt_secret');
      writeFileSync(file, `${'f'.repeat(32)}\n`);
      const config = loadConfig({ ...env, JWT_SECRET: undefined, JWT_SECRET_FILE: file });
      expect(config.jwtSecret).toBe('f'.repeat(32));
    } finally {
      rmSync(directory, { recursive: true });
    }
  });

  it.each([
    ['DATABASE_URL', undefined],
    ['DATABASE_URL', 'mysql://user:db-password@localhost/tasks'],
    ['AMQP_URL', 'not a url'],
    ['JWT_SECRET', 'too-short'],
    ['ANALYTICS_GRPC_URL', ''],
    ['PORT', '70000'],
  ])('rejects %s = %j without revealing the value', (name, value) => {
    const load = () => loadConfig({ ...env, [name]: value });
    expect(load).toThrow(name);
    if (value) expect(load).not.toThrow(value);
  });

  it('rejects an unreadable secret file', () => {
    expect(() => loadConfig({ ...env, JWT_SECRET: undefined, JWT_SECRET_FILE: '/nope' })).toThrow(
      'JWT_SECRET_FILE',
    );
  });
});
