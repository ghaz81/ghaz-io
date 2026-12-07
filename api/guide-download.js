// ============================================
// VERCEL SERVERLESS FUNCTION: /api/guide-download?session_id=cs_...
// Checks the Stripe payment, then redirects to a short-lived signed
// link for the PDF in a private Supabase Storage bucket.
// ============================================

import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { GUIDE } from './_guide.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function fail(res, status, message) {
  res.setHeader('Cache-Control', 'no-store');
  return res
    .status(status)
    .send(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="font-family:system-ui,sans-serif;background:#050b16;color:#eaf4fb;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h2 style="margin:0 0 10px">${message}</h2>
<p style="color:#a9c1d6">Bought the guide and still stuck? Email <a style="color:#b8f07a" href="mailto:ghazanfar.iqbal@gmail.com">ghazanfar.iqbal@gmail.com</a> with your receipt and I'll send it over.</p>
<p><a style="color:#b8f07a" href="/guide">Back to the guide</a></p></div></body>`);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sessionId = String(req.query.session_id || '');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    return fail(res, 400, 'That download link isn’t valid.');
  }

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    return fail(res, 404, 'We couldn’t find that purchase.');
  }

  if (session.metadata?.product !== GUIDE.id || session.payment_status !== 'paid') {
    return fail(res, 402, 'This purchase isn’t paid yet.');
  }

  const { data, error } = await supabase.storage
    .from(GUIDE.bucket)
    .createSignedUrl(GUIDE.path, 600, { download: GUIDE.downloadName });

  if (error || !data?.signedUrl) {
    console.error('Guide signed URL error:', error);
    return fail(res, 500, 'The download is temporarily unavailable.');
  }

  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(302, { Location: data.signedUrl });
  return res.end();
}
