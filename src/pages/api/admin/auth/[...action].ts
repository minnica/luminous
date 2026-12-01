import type { APIRoute } from 'astro';
import { adminAuth, adminOriginMatches, privateHeaders } from '../../../../server/admin';

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const { params, request, url } = context;
  const action = params.action?.replace(/\/$/, '');
  if (action !== 'sign-in/email' && action !== 'sign-out') {
    return new Response(null, { status: 404, headers: privateHeaders });
  }
  if (!adminOriginMatches(url) || request.headers.get('origin') !== url.origin) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }

  const auth = adminAuth();
  if (!auth) return new Response(null, { status: 503, headers: privateHeaders });
  const headers = new Headers(request.headers);
  let peer = 'unknown';
  try { peer = context.clientAddress; } catch { /* The fallback shares one rate limit. */ }
  headers.set('x-luminous-peer', peer);
  // Better Auth's route matching expects the endpoint without the trailing slash.
  const endpoint = new URL(url);
  endpoint.pathname = endpoint.pathname.replace(/\/$/, '');
  const response = await auth.handler(new Request(endpoint, {
    method: 'POST', headers, body: await request.text(),
  }));
  for (const [key, value] of Object.entries(privateHeaders)) response.headers.set(key, value);
  return response;
};
