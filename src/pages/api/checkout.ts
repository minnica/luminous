import type { APIRoute } from 'astro';
import { createStripeCheckout, isStripeTestConfigured, trustedCheckoutOrigin } from '../../server/stripe';

export const prerender = false;

function seeOther(location: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}

export const POST: APIRoute = async ({ request, url }) => {
  const origin = trustedCheckoutOrigin(url);
  const contentType = request.headers.get('content-type')?.split(';', 1)[0];
  if (!origin || request.headers.get('origin') !== origin || contentType !== 'application/x-www-form-urlencoded') {
    return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!isStripeTestConfigured()) return seeOther('/pago/?estado=no-disponible');

  try {
    const form = await request.formData();
    const attempt = form.get('attempt');
    if (typeof attempt !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(attempt)) {
      return seeOther('/pago/?estado=error');
    }
    const checkoutUrl = await createStripeCheckout(origin, attempt);
    return seeOther(checkoutUrl ?? '/pago/?estado=no-disponible');
  } catch {
    console.error('Stripe Checkout creation failed');
    return seeOther('/pago/?estado=error');
  }
};
