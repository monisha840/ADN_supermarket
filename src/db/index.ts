import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

// Production (Vercel + Neon): DATABASE_URL, injected by the Neon integration; SSL is required.
// Local development: the SQL_HOST / SQL_USER / SQL_PASSWORD / SQL_DB_NAME variables.
function poolConfig(): PoolConfig {
  const url = process.env['DATABASE_URL'] || process.env['POSTGRES_URL'];
  const onVercel = Boolean(process.env['VERCEL']);
  // Serverless functions each hold their own pool; keep it small so Neon's connection limit isn't exhausted.
  const max = onVercel ? 3 : 10;
  if (url) {
    const isLocal = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
    return {
      connectionString: url,
      ssl: isLocal ? false : { rejectUnauthorized: true },
      max,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
    };
  }
  return {
    host: process.env['SQL_HOST'],
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    max,
    connectionTimeoutMillis: 15_000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(poolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
