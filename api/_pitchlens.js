// Shared settings for PitchLens, the pitch deck review sold on /pitchlens.
// Files starting with "_" in /api are not deployed as endpoints on Vercel.

export const PITCHLENS = {
  id: 'pitchlens',
  deckEmail: 'ghaz@ghaz.io', // public address, forwards to Gmail
  // Order alerts go straight to Gmail: onboarding@resend.dev only delivers to the Resend account's own address
  notifyEmail: 'ghazanfar.iqbal@gmail.com',
  plans: {
    review: {
      name: 'PitchLens deck review',
      description: 'A scored, slide-by-slide review of your pitch deck by Ghaz, within 48 hours of sending your deck.',
      priceCents: 7900,
    },
    call: {
      name: 'PitchLens deck review and call',
      description: 'A scored, slide-by-slide review of your pitch deck by Ghaz, plus a 30-minute video call.',
      priceCents: 24900,
      monthlyLimit: 5,
    },
  },
};
