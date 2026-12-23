// ============================================
// VERCEL SERVERLESS FUNCTION: /api/stripe-webhook
// Handles Stripe payment confirmations
// ============================================

import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { buffer } from 'micro';
import { GUIDE } from './_guide.js';
import { PITCHLENS } from './_pitchlens.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Disable body parsing — Stripe needs the raw body for signature verification
export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let event;

  try {
    // Get raw body for signature verification
    const rawBody = await buffer(req);
    const sig = req.headers['stripe-signature'];

    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  // Handle the event
  try {
    switch (event.type) {
      case 'checkout.session.completed': {
  const session = event.data.object;

  // PDF guide sale: notify Ghaz (and email the buyer if a verified sender is set), then stop
  if (session.metadata?.product === GUIDE.id) {
    await handleGuideSale(session);
    break;
  }

  // PitchLens deck review sale: notify Ghaz, then stop
  if (session.metadata?.product === PITCHLENS.id) {
    await handlePitchLensSale(session);
    break;
  }

  // Update booking to paid
  await supabase
    .from('bookings')
    .update({ payment_status: 'paid' })
    .eq('stripe_session_id', session.id);

  // Fetch booking details for the email
  const { data: booking } = await supabase
    .from('bookings')
    .select('*, mentorship_slots(*)')
    .eq('stripe_session_id', session.id)
    .single();

  if (booking) {
    const slotDate = new Date(booking.mentorship_slots.start_time).toLocaleString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kuala_Lumpur'
    });

    // Email notification to you
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: 'Ghaz.io Bookings <onboarding@resend.dev>',
        to: 'ghazanfar.iqbal@gmail.com',
        subject: `🎯 New Mentorship Booking: ${booking.mentee_name}`,
        html: `
          <h2>New 1:1 Booking Confirmed! 💰</h2>
          <table style="border-collapse:collapse;font-family:sans-serif;">
            <tr><td style="padding:8px;font-weight:bold;">Name:</td><td style="padding:8px;">${booking.mentee_name}</td></tr>
            <tr><td style="padding:8px;font-weight:bold;">Email:</td><td style="padding:8px;"><a href="mailto:${booking.mentee_email}">${booking.mentee_email}</a></td></tr>
            <tr><td style="padding:8px;font-weight:bold;">LinkedIn:</td><td style="padding:8px;">${booking.mentee_linkedin || 'N/A'}</td></tr>
            <tr><td style="padding:8px;font-weight:bold;">Topic:</td><td style="padding:8px;">${booking.topic}</td></tr>
            <tr><td style="padding:8px;font-weight:bold;">Context:</td><td style="padding:8px;">${booking.context || 'None provided'}</td></tr>
            <tr><td style="padding:8px;font-weight:bold;">Time (MYT):</td><td style="padding:8px;">${slotDate}</td></tr>
          </table>
          <hr style="margin:24px 0;">
          <p><strong>Next steps:</strong></p>
          <ol>
            <li>Create a Google Meet / Zoom link</li>
            <li>Reply to ${booking.mentee_email} with the link + calendar invite</li>
          </ol>
        `
      })
    });

    // Confirmation email to mentee
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: 'Ghaz.io Bookings <onboarding@resend.dev>',
        to: booking.mentee_email,
        subject: `Confirmed: 1:1 Mentorship with Ghaz — ${slotDate}`,
        html: `
          <h2>You're booked! 🎉</h2>
          <p>Hi ${booking.mentee_name},</p>
          <p>Your 1:1 mentorship session with Ghaz is confirmed.</p>
          <table style="border-collapse:collapse;font-family:sans-serif;">
            <tr><td style="padding:8px;font-weight:bold;">When:</td><td style="padding:8px;">${slotDate} (Malaysia Time)</td></tr>
            <tr><td style="padding:8px;font-weight:bold;">Duration:</td><td style="padding:8px;">60 minutes</td></tr>
            <tr><td style="padding:8px;font-weight:bold;">Topic:</td><td style="padding:8px;">${booking.topic}</td></tr>
          </table>
          <p style="margin-top:16px;">You'll receive a meeting link (Google Meet) within 24 hours via a separate email.</p>
          <p>Come prepared with your top question — we'll make every minute count.</p>
          <br>
          <p>— Ghaz</p>
          <p style="font-size:12px;color:#8b8fa3;margin-top:24px;">Ghazanfar Iqbal · <a href="https://ghaz.io">ghaz.io</a></p>
        `
      })
    });
  }

  console.log(`✅ Payment confirmed + emails sent: ${session.id}`);
  break;
}
      case 'checkout.session.expired': {
        const session = event.data.object;
        if ([GUIDE.id, PITCHLENS.id].includes(session.metadata?.product)) break; // no slot to release

        // Mark booking as failed
        const { data: booking } = await supabase
          .from('bookings')
          .update({ payment_status: 'failed' })
          .eq('stripe_session_id', session.id)
          .select('slot_id')
          .single();

        // Release the slot back to available
        if (booking?.slot_id) {
          await supabase
            .from('mentorship_slots')
            .update({ status: 'available' })
            .eq('id', booking.slot_id);
        }

        console.log(`⏰ Checkout expired, slot released: ${session.id}`);
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    return res.status(200).json({ received: true });

  } catch (err) {
    console.error('Webhook handler error:', err);
    return res.status(500).json({ error: 'Webhook handler failed' });
  }
}

// ============================================
// PDF GUIDE SALE
// ============================================
async function sendEmail(payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  if (!r.ok) console.error('Resend error:', r.status, await r.text());
}

async function handleGuideSale(session) {
  const buyer = session.customer_details?.email || 'unknown';
  const amount = ((session.amount_total || 0) / 100).toFixed(2);
  const link = `${process.env.SITE_URL}/api/guide-download?session_id=${session.id}`;

  // Sale notification to Ghaz
  await sendEmail({
    from: 'Ghaz.io Sales <onboarding@resend.dev>',
    to: 'ghazanfar.iqbal@gmail.com',
    subject: `📘 Guide sold: $${amount} ${String(session.currency || '').toUpperCase()}`,
    html: `<p>Someone just bought <b>${GUIDE.name}</b>.</p><p>Buyer: ${buyer}<br>Amount: $${amount}<br>Stripe session: ${session.id}</p>`
  });

  // Download email to the buyer. Resend only delivers to other people from a
  // verified domain, so this runs only once RESEND_FROM (e.g. "Ghaz <hello@ghaz.io>") is set.
  if (process.env.RESEND_FROM && session.customer_details?.email) {
    await sendEmail({
      from: process.env.RESEND_FROM,
      to: session.customer_details.email,
      subject: 'Your copy of The Claude Content Playbook',
      html: `
        <h2>Thanks for buying the playbook! 📘</h2>
        <p>Here's your download link. Keep this email: the link works whenever you need it.</p>
        <p><a href="${link}" style="display:inline-block;background:#b8f07a;color:#050b16;padding:12px 22px;border-radius:999px;font-weight:700;text-decoration:none">Download the PDF</a></p>
        <p>If you use it for your next reel, tell me which chapter helped. I read every message.</p>
        <p>Ghaz</p>
        <p style="font-size:12px;color:#8b8fa3;margin-top:24px;">Ghazanfar Iqbal · <a href="https://ghaz.io">ghaz.io</a></p>`
    });
  }

  console.log(`📘 Guide sale recorded: ${session.id}`);
}

// ============================================
// PITCHLENS SALE
// ============================================
async function handlePitchLensSale(session) {
  const plan = PITCHLENS.plans[session.metadata.plan];
  const name = plan?.name || 'PitchLens';
  const buyer = session.customer_details?.email || 'unknown';
  const amount = ((session.amount_total || 0) / 100).toFixed(2);

  await sendEmail({
    from: 'Ghaz.io Sales <onboarding@resend.dev>',
    to: PITCHLENS.deckEmail,
    subject: `PitchLens order: ${name}, $${amount}`,
    html: `<p>New order: <b>${name}</b>.</p><p>Buyer: ${buyer}<br>Amount: $${amount}<br>Stripe session: ${session.id}</p><p>They have been asked to email their deck to you. The 48 hours start when it arrives.</p>`
  });

  // Runs only once a verified sender is set, as for the guide
  if (process.env.RESEND_FROM && session.customer_details?.email) {
    await sendEmail({
      from: process.env.RESEND_FROM,
      to: session.customer_details.email,
      reply_to: PITCHLENS.deckEmail,
      subject: 'Send me your deck',
      html: `<p>Thanks for your order.</p><p>Email your deck as a PDF to <a href="mailto:${PITCHLENS.deckEmail}">${PITCHLENS.deckEmail}</a>, with how much you're raising and who you're sending it to. Your review arrives within 48 hours of the deck reaching me.</p><p>Ghaz</p>`
    });
  }

  console.log(`PitchLens sale recorded: ${session.id}`);
}
