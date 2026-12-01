import type { APIRoute } from 'astro';
import { storeConfigured } from '../../server/database';
import { getPilotCheckout, pilotPaymentsConfigured, trustedCheckoutOrigin } from '../../server/stripe';
import {
  attemptCookie, findAttempt, isAttemptId, openAttempt, recordIssue, reserveAttempt, sourceFrom,
  type Shipping,
} from '../../server/store';

export const prerender = false;

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const reply = (body: object, status = 200) => Response.json(body, { status, headers });

function field(form: FormData, name: string, limit: number) {
  const value = form.get(name);
  return typeof value === 'string' && value.length <= limit ? value.trim() : '';
}

export const POST: APIRoute = async ({ request, url, cookies }) => {
  const origin = trustedCheckoutOrigin(url);
  if (!origin || request.headers.get('origin') !== origin ||
      request.headers.get('content-type')?.split(';', 1)[0] !== 'application/x-www-form-urlencoded') {
    return reply({ error: 'invalid' }, 403);
  }
  if (!storeConfigured() || !pilotPaymentsConfigured()) return reply({ error: 'unavailable' }, 503);
  const id = cookies.get(attemptCookie)?.value;
  try {
    const form = await request.formData();
    const action = form.get('action');
    if (action === 'start') {
      const attempt = await openAttempt(id, sourceFrom(field(form, 'source', 30)));
      cookies.set(attemptCookie, attempt.id, {
        path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', maxAge: 24 * 60 * 60,
      });
      return reply({ reference: attempt.reference, resume: attempt.status === 'held' });
    }
    if (!isAttemptId(id)) return reply({ error: 'closed' }, 400);

    if (action === 'payment-error') {
      await recordIssue(id, 'stripe-error');
      return reply({});
    }
    if (action === 'address-error') {
      await recordIssue(id, 'invalid-address');
      return reply({});
    }

    let attempt;
    if (action === 'address') {
      const email = field(form, 'email', 254);
      const phone = field(form, 'phone', 24);
      const shipping: Shipping = {
        name: field(form, 'name', 100),
        street: field(form, 'street', 180),
        neighborhood: field(form, 'neighborhood', 100),
        postal: field(form, 'postal', 5),
        city: field(form, 'city', 100),
        state: field(form, 'state', 100),
      };
      if (!Object.values(shipping).every(Boolean) || !/^\d{5}$/.test(shipping.postal) ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[\d ()-]{10,23}$/.test(phone) ||
          phone.replace(/\D/g, '').length < 10 || phone.replace(/\D/g, '').length > 15) {
        await recordIssue(id, 'invalid-address');
        return reply({ error: 'invalid-address' }, 400);
      }
      const price = field(form, 'price', 8);
      const shippingPrice = field(form, 'shippingPrice', 8);
      if (!/^\d+$/.test(price) || !/^\d+$/.test(shippingPrice)) return reply({ error: 'invalid' }, 400);
      const result = await reserveAttempt(id, shipping, email, phone, {
        price_cents: Number(price), shipping_cents: Number(shippingPrice),
      });
      if (result.state !== 'ready') return reply({ error: result.state }, 409);
      attempt = result.attempt;
    } else if (action === 'resume') {
      attempt = await findAttempt(id);
    } else {
      return reply({ error: 'invalid' }, 400);
    }
    if (attempt?.status !== 'held') return reply({ error: 'closed' }, 409);
    const checkout = await getPilotCheckout(origin, attempt);
    if ('expired' in checkout) return reply({ error: 'closed' }, 409);
    return reply(checkout);
  } catch {
    if (isAttemptId(id)) await recordIssue(id, 'checkout-unavailable').catch(() => {});
    console.error('Pilot checkout request failed');
    return reply({ error: 'unavailable' }, 503);
  }
};
