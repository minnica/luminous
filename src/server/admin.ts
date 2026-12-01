import { getSecret } from 'astro:env/server';
import { makeAdminAuth } from './admin-auth';
import { database, storeConfigured } from './database';

let auth: ReturnType<typeof makeAdminAuth> | undefined;

export const privateHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex',
};

export function adminAuth() {
  const baseURL = getSecret('ADMIN_ORIGIN')?.trim();
  const secret = getSecret('BETTER_AUTH_SECRET')?.trim();
  if (!baseURL || !secret || secret.length < 32 || !storeConfigured()) return;
  return auth ??= makeAdminAuth(database(), baseURL, secret);
}

export async function getAdmin(headers: Headers) {
  const user = (await adminAuth()?.api.getSession({ headers }))?.user;
  return user && 'role' in user && user.role === 'admin' && !('banned' in user && user.banned) ? user : undefined;
}

export function adminOriginMatches(url: URL) {
  return getSecret('ADMIN_ORIGIN')?.trim().replace(/\/$/, '') === url.origin;
}
