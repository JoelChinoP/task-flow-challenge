import { readFileSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const { DATABASE_URL, DATABASE_URL_FILE } = process.env;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Empty is fine for `prisma generate`, which never connects.
    url: DATABASE_URL || (DATABASE_URL_FILE ? readFileSync(DATABASE_URL_FILE, 'utf8').trim() : ''),
  },
});
