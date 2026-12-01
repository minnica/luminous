import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { getMigrations } from 'better-auth/db/migration';
import { adminAuthOptions, makeAdminAuth } from '../src/server/admin-auth.ts';

const bootstrap = process.argv.includes('--admin');
const { DATABASE_URL, ADMIN_ORIGIN, BETTER_AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_ORIGIN || !BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32) {
  throw new Error('Configura DATABASE_URL, ADMIN_ORIGIN y BETTER_AUTH_SECRET (mínimo 32 caracteres).');
}
if (bootstrap && (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12)) {
  throw new Error('Para crear una cuenta configura ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 12 caracteres).');
}

const pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
try {
  await pool.query(await readFile(new URL('../db/store.sql', import.meta.url), 'utf8'));
  const migrations = await getMigrations(adminAuthOptions(pool, ADMIN_ORIGIN, BETTER_AUTH_SECRET));
  await migrations.runMigrations();
  await pool.query('revoke all on schema luminous_admin from public');
  if (bootstrap) {
    const auth = makeAdminAuth(pool, ADMIN_ORIGIN, BETTER_AUTH_SECRET);
    await auth.api.createUser({
      body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, name: 'Administración Luminous', role: 'admin' },
    });
    console.log('Cuenta administrativa creada.');
  }
  console.log('Base de datos de Luminous preparada.');
} finally {
  await pool.end();
}
