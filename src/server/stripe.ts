import { getSecret } from 'astro:env/server';
import { landing, samplePriceInCents } from '../content/landing';

const stripeApi = 'https://api.stripe.com/v1/checkout/sessions';
const flow = 'luminous-truffles-test';
const currency = 'mxn';

type CheckoutSession = {
  livemode?: boolean;
  mode?: string;
  status?: string;
  payment_status?: string;
  currency?: string;
  amount_total?: number;
  metadata?: { flow?: string };
  client_secret?: string;
  url?: string;
};

function testKey(): string | undefined {
  const availableUntil = getSecret('STRIPE_TEST_AVAILABLE_UNTIL')?.trim();
  if (availableUntil && !(Date.now() < Date.parse(availableUntil))) return;

  const key = getSecret('STRIPE_SECRET_KEY')?.trim();
  return key && /^(?:sk|rk|rkcs)_test_[A-Za-z0-9_]+$/.test(key) ? key : undefined;
}

export function isStripeTestConfigured(): boolean {
  return Boolean(testKey());
}

export function stripeTestPublishableKey(): string | undefined {
  const key = getSecret('STRIPE_PUBLISHABLE_KEY')?.trim();
  return key && /^pk_test_[A-Za-z0-9_]+$/.test(key) ? key : undefined;
}

export function trustedCheckoutOrigin(url: URL): string | undefined {
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return url.origin;
  const configuredOrigin = getSecret('STRIPE_CHECKOUT_ORIGIN')?.trim().replace(/\/$/, '');
  if (url.protocol === 'https:' && url.origin === configuredOrigin) return url.origin;
}

async function stripeRequest(key: string, path = '', options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${key}`);
  headers.set('Stripe-Version', '2026-11-18.endive');
  return fetch(stripeApi + path, {
    ...options,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
}

async function createCheckoutSession(origin: string, attempt: string, embedded: boolean): Promise<CheckoutSession | undefined> {
  const key = testKey();
  if (!key) return;

  const sessionData = new URLSearchParams({
    mode: 'payment',
    locale: 'es',
    'allowed_payment_method_types[0]': 'card',
    'adaptive_pricing[enabled]': 'false',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': currency,
    'line_items[0][price_data][unit_amount]': String(samplePriceInCents),
    'line_items[0][price_data][product_data][name]': landing.product.name,
    'metadata[flow]': flow,
  });
  const successUrl = `${origin}/exito/?session_id={CHECKOUT_SESSION_ID}`;
  if (embedded) {
    sessionData.set('ui_mode', 'elements');
    sessionData.set('return_url', successUrl);
  } else {
    sessionData.set('success_url', successUrl);
    sessionData.set('cancel_url', `${origin}/pago/?estado=cancelado`);
  }

  const response = await stripeRequest(key, '', {
    method: 'POST',
    headers: { 'Idempotency-Key': embedded ? `luminous-elements-${attempt}` : `luminous-${attempt}` },
    body: sessionData,
  });
  if (response.status === 401 || response.status === 403) return;
  if (!response.ok) throw new Error(`Stripe Checkout returned HTTP ${response.status}`);

  const session: CheckoutSession = await response.json();
  if (session.livemode !== false) throw new Error('Stripe did not return a test checkout session');
  return session;
}

export async function createStripeCheckout(origin: string, attempt: string): Promise<string | undefined> {
  const session = await createCheckoutSession(origin, attempt, false);
  if (!session) return;
  if (!session.url) throw new Error('Stripe did not return a checkout URL');
  const checkoutUrl = new URL(session.url);
  if (checkoutUrl.origin !== 'https://checkout.stripe.com') throw new Error('Unexpected Stripe Checkout origin');
  return checkoutUrl.href;
}

export async function createStripeElementsCheckout(origin: string, attempt: string): Promise<string | undefined> {
  const session = await createCheckoutSession(origin, attempt, true);
  if (!session) return;
  if (!session.client_secret) throw new Error('Stripe did not return a Checkout client secret');
  return session.client_secret;
}

type PaymentStatus = 'paid' | 'pending' | 'unconfirmed' | 'unavailable';

export async function getStripePaymentStatus(sessionId: string | null): Promise<PaymentStatus> {
  if (!sessionId || !/^cs_test_[A-Za-z0-9]{20,160}$/.test(sessionId)) return 'unconfirmed';
  const key = testKey();
  if (!key) return 'unavailable';

  try {
    const response = await stripeRequest(key, `/${sessionId}`);
    if (response.status === 404) return 'unconfirmed';
    if (!response.ok) {
      console.error(`Stripe Checkout lookup returned HTTP ${response.status}`);
      return 'unavailable';
    }

    const session: CheckoutSession = await response.json();
    if (
      session.livemode !== false ||
      session.mode !== 'payment' ||
      session.metadata?.flow !== flow ||
      session.currency !== currency ||
      session.amount_total !== samplePriceInCents
    ) return 'unconfirmed';

    if (session.status === 'complete' && session.payment_status === 'paid') return 'paid';
    if (session.status === 'open' || session.status === 'complete') return 'pending';
    return 'unconfirmed';
  } catch {
    console.error('Stripe Checkout lookup failed');
    return 'unavailable';
  }
}
