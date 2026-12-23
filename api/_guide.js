// Shared settings for the PDF guide sold on /guide.
// Files starting with "_" in /api are not deployed as endpoints on Vercel.

export const GUIDE = {
  id: 'claude-content-playbook',
  name: 'The AI Content Playbook (PDF)',
  description: 'The playbook behind every Ghazonomics reel. One phone clip in; a finished reel, two covers and captions out. 15-page PDF by Ghaz, written for Claude.',
  priceCents: 499,
  // Private Supabase Storage location of the paid file. Never put it in this public repo.
  bucket: process.env.GUIDE_BUCKET || 'products',
  path: process.env.GUIDE_PATH || 'the-claude-content-playbook.pdf',
  downloadName: 'The-AI-Content-Playbook.pdf',
};
