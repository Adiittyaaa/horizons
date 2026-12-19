// app/api/stripe/webhook/route.ts
// Handles Stripe webhook events — primarily checkout.session.completed

import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getSettings, saveSettings } from '@/lib/kv';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-06-20',
});

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;

export async function POST(request: Request) {
  if (!webhookSecret) {
    console.error('[Stripe Webhook] STRIPE_WEBHOOK_SECRET not configured');
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 });
  }

  const body = await request.text();
  const signature = request.headers.get('stripe-signature')!;

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err: any) {
    console.error('[Stripe Webhook] Signature verification failed:', err.message);
    return NextResponse.json({ error: `Webhook signature verification failed: ${err.message}` }, { status: 400 });
  }

  // Handle the event
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;

      // Only upgrade if payment was actually completed
      if (session.payment_status !== 'paid') {
        console.log(`[Stripe Webhook] Session ${session.id} payment_status: ${session.payment_status}, skipping upgrade`);
        break;
      }

      const email = session.customer_email || session.metadata?.email;

      if (email) {
        try {
          // Update user settings to mark as Pro
          const current = await getSettings(email);
          const updated = await saveSettings(email, {
            ...current,
            isPro: true,
            stripeCustomerId: session.customer as string,
            stripeSubscriptionId: session.subscription as string | null,
            upgradedAt: new Date().toISOString(),
          });
          console.log(`[Stripe Webhook] Upgraded ${email} to Pro:`, updated);
        } catch (dbErr) {
          console.error('[Stripe Webhook] Failed to update user settings:', dbErr);
          // Don't fail the webhook — Stripe will retry
          return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
        }
      } else {
        console.warn('[Stripe Webhook] No email in session:', session.id);
      }
      break;
    }

    case 'checkout.session.expired': {
      console.log('[Stripe Webhook] Checkout session expired:', event.data.object.id);
      break;
    }

    case 'payment_intent.succeeded': {
      // Backup: if checkout.session.completed missed for some reason
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const email = paymentIntent.receipt_email || paymentIntent.metadata?.email;
      if (email) {
        const current = await getSettings(email);
        if (!current.isPro) {
          await saveSettings(email, { ...current, isPro: true, upgradedAt: new Date().toISOString() });
        }
      }
      break;
    }

    default:
      console.log(`[Stripe Webhook] Unhandled event type: ${event.type}`);
  }

  return NextResponse.json({ received: true });
}