import { readFileSync } from 'node:fs';

/** Validated settings. A class so that Nest can use it as an injection token. */
export class AppConfig {
  readonly databaseUrl!: string;
  readonly amqpUrl!: string;
  readonly jwtSecret!: string;
  readonly analyticsGrpcUrl!: string;
  readonly port!: number;
}

const MIN_JWT_SECRET_LENGTH = 32;

/** Error messages name the variable but never its value, which may be a secret. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  return {
    databaseUrl: parseUrl('DATABASE_URL', readSecret(env, 'DATABASE_URL'), [
      'postgresql:',
      'postgres:',
    ]),
    amqpUrl: parseUrl('AMQP_URL', readSecret(env, 'AMQP_URL'), ['amqp:', 'amqps:']),
    jwtSecret: parseJwtSecret(readSecret(env, 'JWT_SECRET')),
    analyticsGrpcUrl: required('ANALYTICS_GRPC_URL', env['ANALYTICS_GRPC_URL']),
    port: parsePort(env['PORT'] ?? '3000'),
  };
}

/** Reads `NAME`, or the file that `NAME_FILE` points to. */
function readSecret(env: NodeJS.ProcessEnv, name: string): string {
  const file = env[`${name}_FILE`];
  if (env[name] || !file) return required(name, env[name]);
  try {
    return required(name, readFileSync(file, 'utf8').trim());
  } catch (cause) {
    throw new Error(`${name}_FILE does not point to a readable, non-empty file`, { cause });
  }
}

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function parseUrl(name: string, value: string, protocols: string[]): string {
  if (!URL.canParse(value) || !protocols.includes(new URL(value).protocol)) {
    throw new Error(`${name} must be a valid URL (${protocols.join(' or ')})`);
  }
  return value;
}

function parseJwtSecret(value: string): string {
  if (value.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must have at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }
  return value;
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  return port;
}
