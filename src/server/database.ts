import { getSecret } from 'astro:env/server';
import { Pool } from 'pg';

let pool: Pool | undefined;

export function storeConfigured() {
  return Boolean(getSecret('DATABASE_URL')?.trim());
}

export function database() {
  const connectionString = getSecret('DATABASE_URL')?.trim();
  if (!connectionString) throw new Error('Missing DATABASE_URL');
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
    });
    pool.on('error', () => console.error('Idle connection to the store database failed'));
  }
  return pool;
}
