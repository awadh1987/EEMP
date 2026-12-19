import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  // eslint-disable-next-line no-var
  var _postgresPool: Pool | undefined;
}

// Strictly local PostgreSQL (eemp_db control plane / eemp_tenant_<slug>) via DATABASE_URL.
// No Cloud SQL / remote SQL_HOST wiring remains.
export const isPostgresConfigured = (): boolean => Boolean(process.env['DATABASE_URL']);

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      connectionString: process.env['DATABASE_URL'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
