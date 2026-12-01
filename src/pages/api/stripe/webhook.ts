import type { APIRoute } from 'astro';
import { storeConfigured } from '../../../server/database';
import { failedPilotAttempt, readStripeEvent, reconcilePilotSession, stripeWebhookSecret } from '../../../server/stripe';
import { recordIssue } from '../../../server/store';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const secret = stripeWebhookSecret();
  const signature = request.headers.get('stripe-signature');
  if (!secret || !storeConfigured()) return new Response(null, { status: 503 });
  if (!signature) return new Response(null, { status: 400 });
  let event;
  try {
    event = readStripeEvent(await request.text(), signature, secret);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.livemode) return new Response(null, { status: 400 });

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.expired': {
        const reconciled = await reconcilePilotSession(event.data.object);
        if (reconciled === false) return new Response(null, { status: 409 });
        break;
      }
      case 'payment_intent.payment_failed': {
        const id = failedPilotAttempt(event.data.object);
        if (id) await recordIssue(id, 'stripe-error');
        break;
      }
    }
    return new Response(null, { status: 204 });
  } catch {
    console.error('Stripe webhook processing failed');
    return new Response(null, { status: 500 });
  }
};
