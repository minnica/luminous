import { getSecret } from 'astro:env/server';
import Stripe from 'stripe';
import { landing, samplePriceInCents } from '../content/landing';
import { storeConfigured } from './database';
import { bindSession, closeUncreatedCheckout, findAttempt, isAttemptId, reconcilePayment, type Attempt } from './store';

const stripeApi = 'https://api.stripe.com/v1/checkout/sessions';
const flow = 'luminous-truffles-test';
const pilotFlow = 'luminous-truffles-pilot';
const currency = 'mxn';

type CheckoutSession = {
  id: string;
  livemode?: boolean;
  mode?: string;
  status?: string | null;
  payment_status?: string;
  currency?: string | null;
  amount_total?: number | null;
  metadata?: { flow?: string; attempt_id?: string } | null;
  client_secret?: string | null;
  url?: string | null;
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

async function createCheckoutSession(
  origin: string,
  attempt: string,
  embedded: boolean,
  reservation?: Attempt,
): Promise<CheckoutSession | undefined> {
  const key = testKey();
  if (!key) return;

  const sessionData = new URLSearchParams({
    mode: 'payment',
    locale: 'es',
    'allowed_payment_method_types[0]': 'card',
    'adaptive_pricing[enabled]': 'false',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': currency,
    'line_items[0][price_data][unit_amount]': String(reservation?.price_cents ?? samplePriceInCents),
    'line_items[0][price_data][product_data][name]': landing.product.name,
    'metadata[flow]': flow,
  });
  if (reservation) {
    if (!reservation.reserved_at || !reservation.email) throw new Error('Invalid checkout reservation');
    const expiresAt = Math.floor(reservation.reserved_at.getTime() / 1000) + 45 * 60;
    if (Date.now() >= expiresAt * 1000) throw new Error('Reservation has reached its expiry');
    sessionData.set('expires_at', String(expiresAt));
    sessionData.set('customer_email', reservation.email);
    sessionData.set('metadata[flow]', pilotFlow);
    sessionData.set('metadata[attempt_id]', reservation.id);
    sessionData.set('payment_intent_data[metadata][flow]', pilotFlow);
    sessionData.set('payment_intent_data[metadata][attempt_id]', reservation.id);
    sessionData.set('payment_method_options[card][installments][enabled]', 'false');
    if (reservation.shipping_cents) {
      sessionData.set('line_items[1][quantity]', '1');
      sessionData.set('line_items[1][price_data][currency]', currency);
      sessionData.set('line_items[1][price_data][unit_amount]', String(reservation.shipping_cents));
      sessionData.set('line_items[1][price_data][product_data][name]', 'Envío en México');
    }
  }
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
    headers: { 'Idempotency-Key': reservation ? `luminous-pilot-${attempt}` :
      embedded ? `luminous-elements-${attempt}` : `luminous-${attempt}` },
    body: sessionData,
  });
  if (response.status === 401 || response.status === 403) return;
  if (reservation && response.status === 400) {
    const { error } = await response.json().catch(() => ({}));
    if (error?.type === 'invalid_request_error' && error?.code !== 'idempotency_key_in_use') {
      await closeUncreatedCheckout(reservation.id);
    }
  }
  if (!response.ok) throw new Error(`Stripe Checkout returned HTTP ${response.status}`);

  const session: CheckoutSession = await response.json();
  if (session.livemode !== false) throw new Error('Stripe did not return a test checkout session');
  return session;
}

export function stripeWebhookSecret() {
  const secret = getSecret('STRIPE_WEBHOOK_SECRET')?.trim();
  return secret?.startsWith('whsec_') ? secret : undefined;
}

export function pilotPaymentsConfigured() {
  return isStripeTestConfigured() && Boolean(stripeTestPublishableKey() && stripeWebhookSecret());
}

function isTestSessionId(id: string | null): id is string {
  return Boolean(id && /^cs_test_[A-Za-z0-9]{20,160}$/.test(id));
}

async function lookupSession(key: string, id: string): Promise<CheckoutSession | undefined> {
  if (!isTestSessionId(id)) return;
  const response = await stripeRequest(key, `/${id}`);
  if (response.status === 404) return;
  if (!response.ok) throw new Error(`Stripe Checkout lookup returned HTTP ${response.status}`);
  return response.json();
}

export async function getPilotCheckout(origin: string, attempt: Attempt) {
  const key = testKey();
  if (!key || attempt.status !== 'held') throw new Error('Pilot payments unavailable');
  const session = attempt.stripe_session_id
    ? await lookupSession(key, attempt.stripe_session_id)
    : await createCheckoutSession(origin, attempt.id, true, attempt);
  if (!session || session.livemode !== false || session.metadata?.attempt_id !== attempt.id) {
    throw new Error('Missing or unmatched pilot checkout');
  }
  if (!attempt.stripe_session_id) await bindSession(attempt.id, session.id);
  if (session.status === 'complete') return { statusUrl: `/exito/?session_id=${session.id}` };
  if (session.status === 'expired') {
    await reconcilePilotSession(session);
    return { expired: true };
  }
  if (!session.client_secret) throw new Error('Stripe did not return a Checkout client secret');
  return { clientSecret: session.client_secret };
}

export function readStripeEvent(body: string, signature: string, secret: string) {
  return Stripe.webhooks.constructEvent(body, signature, secret);
}

export async function reconcilePilotSession(session: CheckoutSession) {
  const attemptId = session.metadata?.attempt_id;
  if (
    session.livemode !== false || session.mode !== 'payment' ||
    session.metadata?.flow !== pilotFlow || session.currency !== currency ||
    !isAttemptId(attemptId) || !isTestSessionId(session.id) || typeof session.amount_total !== 'number'
  ) return;
  const amount = session.amount_total;
  if (session.status === 'complete' && session.payment_status === 'paid') {
    return reconcilePayment({ attemptId, sessionId: session.id, amount, status: 'paid' });
  }
  if (session.status === 'expired') {
    return reconcilePayment({ attemptId, sessionId: session.id, amount, status: 'expired' });
  }
}

export function failedPilotAttempt(intent: Stripe.PaymentIntent) {
  const id = intent.metadata?.attempt_id;
  if (!intent.livemode && intent.metadata?.flow === pilotFlow && isAttemptId(id)) return id;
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
type PaymentResult = { status: PaymentStatus; amount?: number; reference?: string };

export async function getStripePaymentStatus(sessionId: string | null): Promise<PaymentResult> {
  if (!isTestSessionId(sessionId)) return { status: 'unconfirmed' };
  const key = testKey();
  if (!key) return { status: 'unavailable' };

  try {
    const session = await lookupSession(key, sessionId);
    if (!session || session.livemode !== false || session.mode !== 'payment' || session.currency !== currency) {
      return { status: 'unconfirmed' };
    }

    const attemptId = session.metadata?.attempt_id;
    if (session.metadata?.flow === pilotFlow && isAttemptId(attemptId) && storeConfigured()) {
      await reconcilePilotSession(session);
      const attempt = await findAttempt(attemptId);
      if (!attempt || attempt.stripe_session_id !== session.id) return { status: 'unconfirmed' };
      if (attempt.status === 'paid' && session.payment_status === 'paid') {
        return { status: 'paid', reference: attempt.reference, amount: session.amount_total ?? undefined };
      }
    } else if (session.metadata?.flow === flow && session.amount_total === samplePriceInCents) {
      if (session.status === 'complete' && session.payment_status === 'paid') return { status: 'paid' };
    } else {
      return { status: 'unconfirmed' };
    }

    if (session.status === 'open' || session.status === 'complete') return { status: 'pending' };
    return { status: 'unconfirmed' };
  } catch {
    console.error('Stripe Checkout lookup failed');
    return { status: 'unavailable' };
  }
}
