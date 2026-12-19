// app/api/stripe/checkout/route.ts
// Creates a Stripe Checkout Session for the Precision Report ($29 one-time)

import { NextResponse } from 'next/server';
import Stripe from 'stripe';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const revalidate = 0;

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-06-20',
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, origin } = body;

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Valid email required' }, { status: 400 });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json({ error: 'Stripe not configured (STRIPE_SECRET_KEY missing)' }, { status: 500 });
    }

    const priceId = process.env.STRIPE_PRICE_ID; // Set this in Vercel env vars (price_... for $29 one-time)
    if (!priceId) {
      return NextResponse.json({ error: 'STRIPE_PRICE_ID not configured. Create a $29 one-time price in Stripe Dashboard and add its ID to Vercel env vars.' }, { status: 500 });
    }

    const baseUrl = origin || (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3001');

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      customer_email: email,
      success_url: `${baseUrl}/checkout?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/checkout?canceled=true`,
      metadata: {
        email,
        product: 'precision_report',
      },
      // Allow promotion codes
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
    });

    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    console.error('[Stripe Checkout] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create checkout session' },
      { status: 500 }
    );
  }
}