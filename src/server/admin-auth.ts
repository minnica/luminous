import { betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins';
import { PostgresDialect } from 'kysely';
import type { Pool } from 'pg';

export const adminAuthPath = '/api/admin/auth';

export function adminAuthOptions(pool: Pool, baseURL: string, secret: string) {
  return {
    appName: 'Luminous',
    baseURL,
    basePath: adminAuthPath,
    secret,
    database: {
      dialect: new PostgresDialect({ pool }),
      type: 'postgres' as const,
      schemaName: 'luminous_admin',
    },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    plugins: [admin()] as [ReturnType<typeof admin>],
    rateLimit: { enabled: true, storage: 'database' as const },
    session: { expiresIn: 8 * 60 * 60, updateAge: 60 * 60 },
    advanced: {
      cookiePrefix: 'luminous-admin',
      ipAddress: { ipAddressHeaders: ['x-luminous-peer'] },
    },
  };
}

export function makeAdminAuth(pool: Pool, baseURL: string, secret: string) {
  return betterAuth(adminAuthOptions(pool, baseURL, secret));
}
