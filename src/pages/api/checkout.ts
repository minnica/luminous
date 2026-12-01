import type { APIRoute } from 'astro';
import { storeConfigured } from '../../server/database';
import {
  createStripeCheckout,
  createStripeElementsCheckout,
  isStripeTestConfigured,
  stripeTestPublishableKey,
  trustedCheckoutOrigin,
} from '../../server/stripe';

export const prerender = false;

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

function seeOther(location: string) {
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: location },
  });
}

export const POST: APIRoute = async ({ request, url }) => {
  const origin = trustedCheckoutOrigin(url);
  const contentType = request.headers.get('content-type')?.split(';', 1)[0];
  const embedded = request.headers.get('accept') === 'application/json';
  const unavailable = () => embedded
    ? Response.json({ error: 'no-disponible' }, { status: 503, headers })
    : seeOther('/pago/?estado=no-disponible');
  const failed = (status: number) => embedded
    ? Response.json({ error: 'error' }, { status, headers })
    : seeOther('/pago/?estado=error');

  if (!origin || request.headers.get('origin') !== origin || contentType !== 'application/x-www-form-urlencoded') {
    return new Response(null, { status: 403, headers });
  }
  if (storeConfigured()) return unavailable();
  if (!isStripeTestConfigured() || (embedded && !stripeTestPublishableKey())) return unavailable();

  try {
    const form = await request.formData();
    const attempt = form.get('attempt');
    if (typeof attempt !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(attempt)) {
      return failed(400);
    }
    if (embedded) {
      const clientSecret = await createStripeElementsCheckout(origin, attempt);
      return clientSecret ? Response.json({ clientSecret }, { headers }) : unavailable();
    }
    const checkoutUrl = await createStripeCheckout(origin, attempt);
    return checkoutUrl ? seeOther(checkoutUrl) : unavailable();
  } catch {
    console.error('Stripe Checkout creation failed');
    return failed(502);
  }
};
