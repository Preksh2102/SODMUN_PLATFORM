// Onboarding.tsx — /welcome
// A minimal visual tour shown once after a delegate's first sign-in (onboarded = false).
// Five steps: one small animated preview, a short title and one line each.
// Next / Back / arrow keys / Skip. Finishing sets onboarded = true and opens the dashboard.

import { useEffect, useState } from 'react';
import { supabase } from '../api';
import { useAuth } from '../AuthContext';
import { useDocTerms } from '../committees';
import markUrl from '../assets/mark.png';

type Profile = { role: string; committee: string; delegation: string | null; full_name: string | null };

export default function Onboarding() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [step, setStep] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const docs = useDocTerms(profile?.committee);

  useEffect(() => {
    if (!user) return;
    supabase.from('users').select('role, committee, delegation, full_name').eq('id', user.id).single()
      .then(({ data }) => setProfile(data as Profile));
  }, [user?.id]);

  const who = profile?.role === 'Delegate' ? (profile.delegation || 'Delegate') : (profile?.full_name?.split(' ')[0] || 'there');

  const steps = [
    { title: `Welcome, ${who}`, line: profile?.committee ? `${profile.committee} · SODMUN V` : 'SODMUN V', visual: <Hello who={profile?.committee || 'SODMUN V'} /> },
    { title: 'Chat', line: 'Your committee, DMs and bloc groups.', visual: <Chat /> },
    { title: 'E-POI chits', line: 'Your chair approves every question and answer.', visual: <Poi /> },
    { title: docs.Many, line: 'Hand in a .docx or a Google Docs link.', visual: <Doc word={docs.one} /> },
    { title: 'Soddy AI', line: 'Procedure, research and drafting help.', visual: <Soddy /> },
  ];
  const last = step === steps.length - 1;
  const s = steps[step];

  const finish = async () => {
    if (finishing) return;
    setFinishing(true);
    if (user) await supabase.from('users').update({ onboarded: true }).eq('id', user.id);
    window.location.href = '/';
  };
  const next = () => (last ? finish() : setStep(i => i + 1));
  const back = () => setStep(i => Math.max(0, i - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="ob">
      <style>{CSS}</style>
      <header className="ob-top">
        <span className="ob-dots" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((_, i) => <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />)}
        </span>
        {!last && <button className="ob-skip" onClick={finish}>Skip</button>}
      </header>

      <main className="ob-main" key={step}>
        <div className="ob-visual" aria-hidden="true">{s.visual}</div>
        <h1 className="ob-title">{s.title}</h1>
        <p className="ob-line">{s.line}</p>
      </main>

      <footer className="ob-foot">
        <button className="ob-back" onClick={back} disabled={step === 0} aria-label="Back">←</button>
        <button className="ob-next" onClick={next} disabled={finishing}>
          {finishing ? '…' : last ? 'Start' : 'Next'}
        </button>
      </footer>
    </div>
  );
}

// ── Visuals ────────────────────────────────────────────────────────────────
const Hello = ({ who }: { who: string }) => (
  <div className="v-hello">
    <span className="v-ring" />
    <span className="v-mark" style={{ WebkitMaskImage: `url(${markUrl})`, maskImage: `url(${markUrl})` }} />
    <span className="v-name">{who}</span>
  </div>
);

const Chat = () => (
  <div className="v-col">
    <span className="v-b them" style={{ animationDelay: '.2s' }}>Motion for a moderated caucus.</span>
    <span className="v-b them" style={{ animationDelay: '.8s' }}>Seconded.</span>
    <span className="v-b me" style={{ animationDelay: '1.4s' }}>Germany agrees.</span>
  </div>
);

const Poi = () => (
  <div className="v-col v-poi">
    <span className="v-card" style={{ animationDelay: '.2s' }}>To France · How would corridors be verified?</span>
    <span className="v-ok" style={{ animationDelay: '1s' }}>✓ Approved</span>
    <span className="v-card v-card--a" style={{ animationDelay: '1.6s' }}>UN observers, reporting weekly.</span>
  </div>
);

const Doc = ({ word }: { word: string }) => (
  <div className="v-doc">
    <span className="v-file" style={{ animationDelay: '.2s' }}><b>W</b>{word}.docx</span>
    <span className="v-or" style={{ animationDelay: '.7s' }}>or</span>
    <span className="v-file v-file--g" style={{ animationDelay: '1.1s' }}><b /> Google Docs link</span>
    <span className="v-arrow" style={{ animationDelay: '1.7s' }}>↓ your chair</span>
  </div>
);

const Soddy = () => (
  <div className="v-col">
    <span className="v-b me" style={{ animationDelay: '.2s' }}>Can I suspend debate now?</span>
    <span className="v-b them v-ai" style={{ animationDelay: '1s' }}><i />Yes, with a second and a simple majority.</span>
  </div>
);

const CSS = `
  .ob { position:fixed; inset:0; z-index:50; background:var(--bg); color:var(--text-primary); display:flex; flex-direction:column; }
  .ob-top { display:flex; align-items:center; justify-content:center; position:relative; height:72px; flex:none; }
  .ob-dots { display:flex; gap:8px; }
  .ob-dots i { width:6px; height:6px; border-radius:99px; background:rgba(var(--tint),.18); transition:width .4s var(--ease-out), background .4s; }
  .ob-dots i.done { background:rgba(var(--tint),.45); }
  .ob-dots i.on { width:22px; background:var(--green); }
  .ob-skip { position:absolute; right:clamp(16px, 4vw, 40px); background:none; border:0; color:var(--text-muted); font:500 13px var(--sans); cursor:pointer; padding:8px; }
  .ob-skip:hover { color:var(--text-primary); }

  .ob-main { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:0 24px; }
  .ob-visual { height:240px; width:min(340px, 100%); display:grid; place-items:center; margin-bottom:40px; animation:ob-in .6s var(--ease-out) both; }
  .ob-title { font-family:var(--display); font-weight:400; font-size:clamp(40px, 6vw, 64px); line-height:1; letter-spacing:-.01em; margin:0 0 12px; animation:ob-in .6s var(--ease-out) .08s both; }
  .ob-line { font-size:15px; color:var(--text-muted); margin:0; animation:ob-in .6s var(--ease-out) .14s both; }
  @keyframes ob-in { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:none; } }

  .ob-foot { flex:none; display:flex; justify-content:center; align-items:center; gap:12px; padding:24px 24px max(32px, env(safe-area-inset-bottom)); }
  .ob-back { width:48px; height:48px; border-radius:99px; border:1px solid var(--border-strong); background:transparent; color:var(--text-primary); font-size:16px; cursor:pointer; transition:opacity .2s; }
  .ob-back:disabled { opacity:0; pointer-events:none; }
  .ob-next { height:48px; min-width:140px; padding:0 28px; border:0; border-radius:99px; background:var(--text-primary); color:var(--bg); font:500 14px var(--sans); cursor:pointer; transition:transform .2s; }
  .ob-next:hover { transform:translateY(-1px); }

  /* visuals: thin lines, one accent */
  .v-col { display:flex; flex-direction:column; gap:10px; width:100%; }
  .v-b, .v-card, .v-ok, .v-file, .v-or, .v-arrow { animation:v-in .5s var(--ease-out) both; }
  @keyframes v-in { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:none; } }
  .v-b { max-width:78%; padding:10px 14px; border-radius:16px; font-size:14px; line-height:1.35; text-align:left; }
  .v-b.them { align-self:flex-start; border:1px solid var(--border); border-bottom-left-radius:4px; }
  .v-b.me { align-self:flex-end; background:var(--green); color:#fff; border-bottom-right-radius:4px; }
  .v-ai { display:flex; gap:10px; align-items:flex-start; }
  .v-ai i { flex:none; width:8px; height:8px; margin-top:6px; border-radius:99px; background:var(--green); }

  .v-hello { position:relative; width:200px; height:200px; display:grid; place-items:center; }
  .v-ring { position:absolute; inset:0; border-radius:50%; border:1px solid var(--border-strong); }
  .v-ring::after { content:''; position:absolute; inset:-1px; border-radius:50%; border:1px solid transparent; border-top-color:var(--green); animation:v-spin 2.4s linear infinite; }
  @keyframes v-spin { to { transform:rotate(360deg); } }
  .v-mark { width:56px; height:56px; background:var(--text-primary); -webkit-mask-size:contain; mask-size:contain; -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; -webkit-mask-position:center; mask-position:center; margin-top:-20px; }
  .v-name { position:absolute; bottom:46px; font:500 11px var(--mono); letter-spacing:.16em; text-transform:uppercase; color:var(--text-muted); }

  .v-poi { align-items:center; }
  .v-card { width:100%; padding:14px 16px; border-radius:14px; border:1px solid var(--border); font-size:14px; text-align:left; }
  .v-card--a { border-color:var(--green); }
  .v-ok { font:500 12px var(--mono); letter-spacing:.08em; color:var(--green-2, #3fbf73); }

  .v-doc { display:flex; flex-direction:column; align-items:center; gap:12px; }
  .v-file { display:flex; align-items:center; gap:10px; padding:10px 16px 10px 10px; border-radius:12px; border:1px solid var(--border); font-size:14px; }
  .v-file b { width:22px; height:28px; border-radius:4px; display:grid; place-items:center; background:#2B579A; color:#fff; font:700 11px var(--sans); }
  .v-file--g b { background:#4C8BF5; }
  .v-or { font-size:12px; color:var(--text-muted); }
  .v-arrow { margin-top:6px; font:500 12px var(--mono); letter-spacing:.08em; color:var(--green-2, #3fbf73); }

  @media (prefers-reduced-motion: reduce) { .ob *, .ob *::before, .ob *::after { animation-duration:.001ms !important; animation-delay:0s !important; } }
`;
