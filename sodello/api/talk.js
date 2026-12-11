// POST /api/talk  { token, skip }
// Someone started talking: send a push alert to every device that turned
// alerts on, except the sender's own. The token proves the caller knows the
// team password (the database checks it); wrong token = nobody gets anything.

import webpush from 'web-push';

const URL = process.env.VITE_SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY;
const rpc = (fn, args) => fetch(`${URL}/rest/v1/rpc/${fn}`, {
  method: 'POST',
  headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(args),
});

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { token, skip } = req.body || {};
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return res.status(400).end();

  const r = await rpc('sodello_push_list', { p_token: token });
  if (!r.ok) return res.status(502).end();
  const subs = (await r.json()).filter((s) => s.endpoint !== skip);
  if (!subs.length) return res.status(200).json({ sent: 0 });

  webpush.setVapidDetails('https://sodello.vercel.app', process.env.SODELLO_VAPID_PUBLIC, process.env.SODELLO_VAPID_PRIVATE);
  const payload = JSON.stringify({ title: 'Sodello', body: 'Someone is talking on the Sec channel', at: Date.now() });

  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 45, urgency: 'high', topic: 'talk' });
      sent++;
    } catch (e) {
      // Gone or expired: forget it.
      if (e?.statusCode === 404 || e?.statusCode === 410) await rpc('sodello_push_remove', { p_token: token, p_endpoint: s.endpoint });
    }
  }));
  return res.status(200).json({ sent });
}
