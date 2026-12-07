// ============================================
// VERCEL SERVERLESS FUNCTION: /api/guide-checkout
// Creates a Stripe Checkout Session for the $4.99 PDF guide
// ============================================

import Stripe from 'stripe';
import { GUIDE } from './_guide.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'usd',
          product_data: {
            name: GUIDE.name,
            description: GUIDE.description,
          },
          unit_amount: GUIDE.priceCents,
        },
        quantity: 1,
      }],
      success_url: `${process.env.SITE_URL}/guide?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.SITE_URL}/guide`,
      metadata: { product: GUIDE.id },
      payment_intent_data: { metadata: { product: GUIDE.id }, statement_descriptor_suffix: 'PLAYBOOK' },
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('Guide checkout error:', err);
    return res.status(500).json({ error: 'Failed to create checkout session' });
  }
}
