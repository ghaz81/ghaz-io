// ============================================
// VERCEL SERVERLESS FUNCTION: /api/pitchlens-checkout
// Creates a Stripe Checkout Session for a PitchLens deck review
// ============================================

import Stripe from 'stripe';
import { PITCHLENS } from './_pitchlens.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Start of the current month in Malaysia (UTC+8), as a Unix timestamp
function monthStart() {
  const offset = 8 * 3600 * 1000;
  const kl = new Date(Date.now() + offset);
  return Math.floor((Date.UTC(kl.getUTCFullYear(), kl.getUTCMonth(), 1) - offset) / 1000);
}

async function paidThisMonth(plan) {
  let count = 0;
  for await (const s of stripe.checkout.sessions.list({ created: { gte: monthStart() }, status: 'complete', limit: 100 })) {
    if (s.metadata?.product === PITCHLENS.id && s.metadata?.plan === plan && s.payment_status === 'paid') count++;
  }
  return count;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const planId = req.body?.plan;
  if (typeof planId !== 'string' || !Object.hasOwn(PITCHLENS.plans, planId)) {
    return res.status(400).json({ error: 'Unknown plan' });
  }
  const plan = PITCHLENS.plans[planId];

  try {
    if (plan.monthlyLimit && (await paidThisMonth(planId)) >= plan.monthlyLimit) {
      return res.status(409).json({ error: 'sold_out' });
    }

    const metadata = { product: PITCHLENS.id, plan: planId };
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'usd',
          product_data: { name: plan.name, description: plan.description },
          unit_amount: plan.priceCents,
        },
        quantity: 1,
      }],
      success_url: `${process.env.SITE_URL}/pitchlens?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.SITE_URL}/pitchlens#prices`,
      metadata,
      payment_intent_data: { metadata, statement_descriptor_suffix: 'PITCHLENS' },
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('PitchLens checkout error:', err);
    return res.status(500).json({ error: 'Failed to create checkout session' });
  }
}
