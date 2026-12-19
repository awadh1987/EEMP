import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL (local PostgreSQL) must be set.');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: { url },
  verbose: true,
});
