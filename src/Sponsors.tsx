// Sponsors.tsx — a thin "Sponsored by" strip across the top of the platform.
// It rotates through the SODMUN V sponsors; clicking opens a card with the
// details. Fulminare's offer differs for delegates, chairs and admins.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type Audience = 'delegate' | 'chair' | 'admin';
export const STRIP_H = 32;

type Copy = {
  title: string;
  body: string[];
  perks: string[];
  code?: string;
  cta: { label: string; href: string };
  alt?: { label: string; href: string };
};
// does: a few plain words shown in the strip next to the logo (can differ by audience).
type Sponsor = { id: string; name: string; tier: string; does: string | ((a: Audience) => string); logo?: string; copy: (a: Audience) => Copy };
const doesFor = (s: Sponsor, a: Audience) => (typeof s.does === 'function' ? s.does(a) : s.does);

// Fulminare's plans in AED (their USD prices at the fixed 3.6725 rate):
// Lumen $8 = AED 29/mo · Vivace $28 = AED 103/mo · Maximus $48 = AED 176/mo.

const WHATSAPP = 'https://wa.me/16696006924?text=Hi%20Fulminare';

const SPONSORS: Sponsor[] = [
  {
    id: 'fulminare', name: 'Fulminare', tier: 'Official AI partner', logo: '/sponsors/fulminare.png',
    does: (a) => (a === 'chair' ? 'AED 88 of free AI for chairs · tap to claim' : 'AED 29 of free AI, on us · tap to claim'),
    copy: (a) => {
      const alt = { label: 'Text “Hi Fulminare” on WhatsApp', href: WHATSAPP };
      if (a === 'chair') return {
        title: 'AED 88 of free AI, on us.',
        body: [
          'You have a lot to do this weekend, so here’s some help. Fulminare doesn’t just answer questions, it does the job. Each chat gets its own cloud computer, so it can put together background guides, score sheets, crisis updates and slides, look things up, and keep your calendar in order.',
          'You can also text it on WhatsApp mid-session.',
        ],
        perks: ['Three free months of Lumen for every chair, worth AED 88', 'Chair award winners get Maximus, the top plan, worth AED 176 a month'],
        code: 'SODEB26',
        cta: { label: 'Claim your AED 88 free', href: 'https://fulmina.re/app/billing?code=SODEB26' }, alt,
      };
      if (a === 'admin') return {
        title: 'AED 29 of free AI, on us.',
        body: [
          'It does the work instead of talking about it. Every chat runs on its own cloud computer, so Fulminare can draft emails, sort spreadsheets, make docs and decks, or manage your calendar, which really helps when you’re juggling a hundred things over conference weekend.',
          'You can even run it from WhatsApp between sessions.',
        ],
        perks: ['A free month of Lumen, worth AED 29, for the first 320 across delegates and admins', 'Admin award winners get Vivace, worth AED 103 a month'],
        code: 'SOD',
        cta: { label: 'Claim your AED 29 free', href: 'https://fulmina.re/app/billing?code=SOD' }, alt,
      };
      return {
        title: 'AED 29 of free AI, on us.',
        body: [
          'It isn’t another chatbot. ChatGPT and Gemini tell you how to do something; Fulminare actually does it. Every chat gets its own computer in the cloud, so it can research your country’s stance, write your position paper, make your slides, or build you a Minecraft skin while you’re at it.',
          'There’s a Study mode that turns your notes into podcasts, quizzes and flashcards. And you can just text it on WhatsApp.',
        ],
        perks: ['A free month of Lumen, worth AED 29, for the first 320 delegates', 'Award winners get Vivace, worth AED 103 a month'],
        code: 'SOD',
        cta: { label: 'Claim your AED 29 free', href: 'https://fulmina.re/app/billing?code=SOD' }, alt,
      };
    },
  },
  {
    id: 'lever', name: 'Lever Tutoring', tier: 'Education sponsor', does: 'University admissions and SAT prep',
    copy: (a) => ({
      title: 'Aiming for a university abroad? Start here.',
      body: [
        'Lever Tutoring helps school students apply to leading universities abroad, especially in the US.',
        'SAT preparation with tutors who are at those universities now, admissions-focused summer and winter schools, and US internships and research projects that make an application stand out.',
      ],
      perks: [a === 'delegate' ? 'Tutoring for every Delegate award winner' : 'Tutoring for every Delegate award winner at SODMUN V'],
      cta: { label: 'Visit Lever Tutoring', href: 'https://levertutoring.com' },
    }),
  },
  {
    id: 'uforce', name: 'UFORCE', tier: 'Technology sponsor', does: 'Robotics', logo: '/sponsors/uforce.png',
    copy: (a) => ({
      title: 'Robots, built in Dubai, competing worldwide.',
      body: [
        'UFORCE by Unique World Robotics is a Dubai FIRST Tech Challenge team founded in 2019. It has competed internationally, from Kazakhstan to Australia.',
        'Off the field, it brings STEM to its community through more than 100 outreach events.',
      ],
      perks: [a === 'delegate' ? 'Vouchers for every Delegate award winner' : 'Vouchers for every Delegate award winner at SODMUN V'],
      cta: { label: 'Visit UFORCE', href: 'https://uforce23400.com' },
    }),
  },
];

const ROTATE_MS = 5000;

export default function SponsorStrip({ audience }: { audience: Audience }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState<Sponsor | null>(null);
  const paused = useRef(false);

  useEffect(() => {
    const t = setInterval(() => { if (!paused.current && !document.hidden) setI(n => (n + 1) % SPONSORS.length); }, ROTATE_MS);
    return () => clearInterval(t);
  }, []);

  const s = SPONSORS[i];
  return (
    <>
      <style>{CSS}</style>
      <button className="sp-strip" type="button" onClick={() => setOpen(s)}
        onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}
        aria-label={`Sponsored by ${s.name}: ${doesFor(s, audience)}. Open details.`}>
        <span className="sp-label">Sponsored by</span>
        <span className="sp-slot" aria-live="polite">
          <span className="sp-item" key={s.id}>
            <span className="sp-chip">{s.logo ? <img className={`sp-logo sp-logo--${s.id}`} src={s.logo} alt={s.name} /> : <b>{s.name}</b>}</span>
            <span className="sp-sep" aria-hidden="true">·</span>
            <span className="sp-line">{doesFor(s, audience)}</span>
            <span className="sp-arrow" aria-hidden="true">→</span>
          </span>
        </span>
        <span className="sp-dots" aria-hidden="true">{SPONSORS.map((x, n) => <i key={x.id} className={n === i ? 'on' : ''} />)}</span>
      </button>
      {open && createPortal(<SponsorCard sponsor={open} audience={audience} onClose={() => setOpen(null)} />, document.body)}
    </>
  );
}

function SponsorCard({ sponsor, audience, onClose }: { sponsor: Sponsor; audience: Audience; onClose: () => void }) {
  const c = sponsor.copy(audience);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [onClose]);
  const copy = async () => { try { await navigator.clipboard.writeText(c.code!); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch {} };

  return (
    <div className="sp-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sp-card" role="dialog" aria-modal="true" aria-labelledby="sp-title">
        <button className="sp-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="sp-brand">
          {sponsor.logo ? <img src={sponsor.logo} alt={sponsor.name} /> : <span className="sp-word">{sponsor.name}</span>}
        </div>
        <span className="sp-tier">{sponsor.tier} · SODMUN V</span>
        <h2 id="sp-title">{c.title}</h2>
        {c.body.map((p, n) => <p key={n}>{p}</p>)}
        <ul className="sp-perks">{c.perks.map(p => <li key={p}>{p}</li>)}</ul>
        {c.code && (
          <div className="sp-code">
            <span>Your code</span>
            <code>{c.code}</code>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
        )}
        <div className="sp-actions">
          <a className="sp-btn" href={c.cta.href} target="_blank" rel="noopener">{c.cta.label}</a>
          {c.alt && <a className="sp-btn sp-btn--ghost" href={c.alt.href} target="_blank" rel="noopener">{c.alt.label}</a>}
        </div>
      </div>
    </div>
  );
}

const CSS = `
.sp-strip { flex:none; height:${STRIP_H}px; width:100%; display:flex; align-items:center; justify-content:center; gap:12px; padding:0 14px; border:0; background:linear-gradient(90deg, #08241500 0%, #0c3a1f 50%, #08241500 100%), #082415; box-shadow:inset 0 -1px 0 rgba(0,0,0,.3); color:#b8cfc0; font:500 12.5px/1 var(--sans); cursor:pointer; overflow:hidden; position:relative; z-index:20; transition:filter .2s; }
.sp-strip:hover { filter:brightness(1.12); }
.sp-strip:focus-visible { outline:2px solid #fff; outline-offset:-3px; }
.sp-label { flex:none; font:500 9.5px/1 var(--mono); letter-spacing:.16em; text-transform:uppercase; color:rgba(185,245,208,.5); }
.sp-slot { min-width:0; display:flex; overflow:hidden; height:100%; align-items:center; }
.sp-item { display:flex; align-items:center; gap:8px; min-width:0; white-space:nowrap; animation:sp-in .45s var(--ease-out) both; }
.sp-chip { flex:none; height:22px; display:flex; align-items:center; padding:0 8px; border-radius:7px; background:rgba(3,20,10,.45); }
.sp-item b { font-weight:600; font-size:12px; color:#b8cfc0; letter-spacing:.01em; }
.sp-logo { display:block; height:16px; width:auto; opacity:.85; }
.sp-logo--uforce { height:20px; filter:brightness(1.35); }
.sp-line { overflow:hidden; text-overflow:ellipsis; font-weight:500; color:#b8cfc0; }
.sp-sep { display:none; }
.sp-arrow { color:rgba(230,244,234,.55); transition:transform .2s; }
.sp-strip:hover .sp-arrow { transform:translateX(3px); }
.sp-dots { flex:none; display:flex; gap:4px; }
.sp-dots i { width:5px; height:5px; border-radius:99px; background:rgba(255,255,255,.25); transition:background .3s, width .3s; }
.sp-dots i.on { width:12px; background:rgba(255,255,255,.6); }
@keyframes sp-in { from { opacity:0; transform:translateY(8px); } }
@media (max-width: 520px) { .sp-strip { justify-content:flex-start; gap:8px; } .sp-dots { margin-left:auto; } }
@media (max-width: 380px) { .sp-label { display:none; } }
@media (prefers-reduced-motion: reduce) { .sp-item { animation:none; } }

.sp-overlay { position:fixed; inset:0; z-index:9000; display:grid; place-items:center; padding:16px; background:rgba(4,6,5,.55); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); animation:sp-fade .2s ease both; }
@keyframes sp-fade { from { opacity:0; } }
.sp-card { position:relative; width:min(440px, 100%); max-height:calc(100dvh - 32px); overflow:auto; background:var(--bg-elevated); color:var(--text-primary); border:1px solid var(--border); border-radius:18px; padding:22px 22px 20px; box-shadow:0 30px 80px rgba(0,0,0,.35); animation:sp-pop .3s var(--ease-out) both; font-family:var(--sans); }
@keyframes sp-pop { from { opacity:0; transform:translateY(10px) scale(.98); } }
.sp-close { position:absolute; top:12px; right:12px; width:30px; height:30px; border-radius:99px; border:0; background:transparent; color:var(--text-muted); cursor:pointer; font-size:13px; }
.sp-close:hover { background:var(--accent-soft); color:var(--text-primary); }
.sp-brand { height:78px; border-radius:12px; background:#0b0f0d; display:grid; place-items:center; margin-bottom:16px; }
.sp-brand img { max-height:46px; max-width:70%; object-fit:contain; }
.sp-word { font:600 22px/1 var(--sans); color:#e9f3ec; letter-spacing:-.01em; }
.sp-tier { font:500 10px/1 var(--mono); letter-spacing:.14em; text-transform:uppercase; color:var(--accent); }
.sp-card h2 { margin:8px 0 10px; font-size:20px; font-weight:600; line-height:1.25; letter-spacing:-.01em; }
.sp-card p { margin:0 0 10px; font-size:14px; line-height:1.55; color:var(--text-secondary); }
.sp-perks { list-style:none; margin:14px 0; padding:0; display:grid; gap:8px; }
.sp-perks li { position:relative; padding-left:24px; font-size:13.5px; line-height:1.45; color:var(--text-primary); }
.sp-perks li::before { content:''; position:absolute; left:0; top:2px; width:16px; height:16px; border-radius:99px; background:var(--accent-soft); box-shadow:inset 0 0 0 1px var(--accent-border); }
.sp-perks li::after { content:''; position:absolute; left:5px; top:6px; width:6px; height:3px; border:solid var(--accent); border-width:0 0 1.6px 1.6px; transform:rotate(-45deg); }
.sp-code { display:flex; align-items:center; gap:10px; padding:10px 12px; border-radius:12px; border:1px dashed var(--accent-border); background:var(--accent-soft); margin:4px 0 16px; }
.sp-code span { font-size:12px; color:var(--text-muted); }
.sp-code code { font:600 15px/1 var(--mono); letter-spacing:.08em; color:var(--text-primary); }
.sp-code button { margin-left:auto; height:28px; padding:0 12px; border-radius:8px; border:1px solid var(--border); background:var(--bg-elevated); color:var(--text-primary); font:500 12px var(--sans); cursor:pointer; }
.sp-actions { display:flex; flex-direction:column; gap:8px; }
.sp-btn { display:flex; align-items:center; justify-content:center; height:42px; border-radius:12px; background:var(--accent); color:#fff; font-weight:600; font-size:14px; text-decoration:none; transition:filter .2s, transform .2s; }
.sp-btn:hover { filter:brightness(1.08); transform:translateY(-1px); }
.sp-btn--ghost { background:transparent; color:var(--text-primary); border:1px solid var(--border); font-weight:500; }
.sp-btn--ghost:hover { background:var(--accent-soft); filter:none; }
`;
