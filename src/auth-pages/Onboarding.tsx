// Onboarding.tsx — /welcome
// A short, visual tour shown once after a delegate's first sign-in (onboarded = false).
// Five steps, each a big title plus an animated preview of the real feature.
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
    { tag: 'Welcome', title: <>Welcome,<br /><em>{who}.</em></>, body: `This is the SODMUN V platform for ${profile?.committee || 'your committee'}. Here’s everything you’ll use in committee, in under a minute.`, visual: <Hello committee={profile?.committee} who={who} /> },
    { tag: 'Chat', title: <>Talk to the<br /><em>whole room.</em></>, body: 'Your committee chat, direct messages with any delegation, and private groups for your bloc. New messages pop up wherever you are.', visual: <ChatDemo /> },
    { tag: 'E-POI chits', title: <>Ask a point of<br /><em>information.</em></>, body: 'Send a written question to another delegation. Your chair approves the question, then approves their answer.', visual: <PoiDemo /> },
    { tag: docs.Many, title: <>Hand in your<br /><em>{docs.one}.</em></>, body: `Upload your ${docs.one} as a Word file or share a Google Docs link. Your chair has it the moment you send it.`, visual: <DocDemo word={docs.One} /> },
    { tag: 'Soddy AI', title: <>Stuck? Ask<br /><em>Soddy.</em></>, body: 'Your MUN assistant for rules of procedure, research and drafting clauses. You get 50 questions for the conference.', visual: <SoddyDemo /> },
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
      <div className="ob-bg" aria-hidden="true"><i /><i /><i /></div>

      <header className="ob-top">
        <span className="brand"><span className="brand__mark" aria-hidden="true" />SODMUN</span>
        <div className="ob-bars" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1} aria-label="Tour progress">
          {steps.map((_, i) => <span key={i} className={i < step ? 'is-done' : i === step ? 'is-now' : ''}><b /></span>)}
        </div>
        <button className="ob-skip" onClick={finish}>{last ? '' : 'Skip'}</button>
      </header>

      <main className="ob-stage" key={step}>
        <section className="ob-copy">
          <span className="ob-tag">{String(step + 1).padStart(2, '0')} · {s.tag}</span>
          <h1 className="ob-title">{s.title}</h1>
          <p className="ob-body">{s.body}</p>
          <div className="ob-nav">
            {step > 0 && <button className="ob-back" onClick={back} aria-label="Back">←</button>}
            <button className="ob-next" onClick={next} disabled={finishing}>
              {finishing ? 'Opening…' : last ? 'Enter the platform' : step === 0 ? 'Show me' : 'Next'}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
        <section className="ob-visual" aria-hidden="true">{s.visual}</section>
      </main>
    </div>
  );
}

// ── Visuals (pure CSS animation; they restart on every step) ───────────────
function Hello({ committee, who }: { committee?: string; who: string }) {
  return (
    <div className="v-hello">
      <div className="v-orbit"><span /><span /><span /></div>
      <div className="v-badge">
        <span className="v-badge__mark" style={{ WebkitMaskImage: `url(${markUrl})`, maskImage: `url(${markUrl})` }} />
        <strong>{who}</strong>
        <small>{committee || 'SODMUN V'}</small>
      </div>
      <div className="v-chip v-chip--a">11–13 December</div>
      <div className="v-chip v-chip--b">Ambassador International Academy</div>
      <div className="v-chip v-chip--c">Dubai</div>
    </div>
  );
}

function ChatDemo() {
  return (
    <div className="v-window v-chat">
      <div className="v-window__bar"><b>Global Committee</b><small>32 members</small></div>
      <div className="v-chat__wall">
        <div className="v-msg them" style={{ animationDelay: '.3s' }}><i>Chair</i>Moderated caucus begins in five minutes.</div>
        <div className="v-msg them" style={{ animationDelay: '1.1s' }}><i>France</i>Motion for a 10 minute unmoderated caucus.</div>
        <div className="v-msg me" style={{ animationDelay: '1.9s' }}>Seconded. Happy to co-sponsor ✓✓</div>
        <div className="v-msg them" style={{ animationDelay: '2.7s' }}><i>Brazil</i>Bloc meeting after this?</div>
        <div className="v-typing" style={{ animationDelay: '3.4s' }}><span /><span /><span /></div>
      </div>
      <div className="v-toast" style={{ animationDelay: '4.1s' }}><b>India</b>Draft is in your DMs</div>
    </div>
  );
}

function PoiDemo() {
  return (
    <div className="v-poi">
      <div className="v-card v-card--q">
        <small>To · France</small>
        <p>Would the delegate of France clarify how corridors would be verified on the ground?</p>
      </div>
      <div className="v-stamp" style={{ animationDelay: '1.2s' }}>Chair approved</div>
      <div className="v-path" style={{ animationDelay: '1.8s' }} />
      <div className="v-card v-card--a" style={{ animationDelay: '2.3s' }}>
        <small>France answered</small>
        <p>Through UN observers already on the ground, reporting weekly.</p>
      </div>
      <div className="v-stamp v-stamp--2" style={{ animationDelay: '3.2s' }}>Answer approved</div>
    </div>
  );
}

function DocDemo({ word }: { word: string }) {
  return (
    <div className="v-docs">
      <div className="v-file v-file--word"><b>W</b><span>Draft {word.toLowerCase()} 1.1.docx</span></div>
      <div className="v-file v-file--gdoc"><b /> <span>docs.google.com/…</span></div>
      <div className="v-inbox">
        <div className="v-inbox__head">Chair’s inbox</div>
        <div className="v-inbox__row" style={{ animationDelay: '1.6s' }}><b className="w">W</b>Draft {word.toLowerCase()} 1.1<small>Germany · just now</small></div>
        <div className="v-inbox__row" style={{ animationDelay: '2.4s' }}><b className="g" />Bloc draft (Google Docs)<small>India · just now</small></div>
      </div>
    </div>
  );
}

function SoddyDemo() {
  return (
    <div className="v-window v-soddy">
      <div className="v-window__bar"><b>Soddy AI</b><small>47 questions left</small></div>
      <div className="v-chat__wall">
        <div className="v-msg me" style={{ animationDelay: '.3s' }}>When is a motion to suspend debate in order?</div>
        <div className="v-answer" style={{ animationDelay: '1.2s' }}>
          <span className="v-spark" />
          <p><b>A motion to suspend debate</b> is in order when the committee needs a break, like lunch or the end of a session.</p>
          <ul><li style={{ animationDelay: '2.2s' }}>Needs a second</li><li style={{ animationDelay: '2.6s' }}>Voted on without debate</li><li style={{ animationDelay: '3s' }}>Simple majority</li></ul>
        </div>
      </div>
    </div>
  );
}

const CSS = `
  .ob { position:fixed; inset:0; z-index:50; overflow:auto; background:var(--bg); color:var(--text-primary); display:flex; flex-direction:column; }
  .ob-bg { position:fixed; inset:0; pointer-events:none; overflow:hidden; }
  .ob-bg i { position:absolute; border-radius:50%; filter:blur(80px); opacity:.5; animation:ob-float 14s ease-in-out infinite alternate; }
  .ob-bg i:nth-child(1) { width:520px; height:520px; right:-120px; top:-120px; background:rgba(34,164,87,.28); }
  .ob-bg i:nth-child(2) { width:420px; height:420px; left:-140px; bottom:-160px; background:rgba(13,74,40,.55); animation-delay:-5s; }
  .ob-bg i:nth-child(3) { width:260px; height:260px; left:45%; top:40%; background:rgba(143,214,174,.10); animation-delay:-9s; }
  @keyframes ob-float { to { transform:translate(40px, 30px) scale(1.08); } }

  .ob-top { position:relative; display:flex; align-items:center; gap:24px; padding:22px clamp(18px, 4vw, 48px); }
  .ob-bars { flex:1; display:flex; gap:6px; max-width:420px; margin:0 auto; }
  .ob-bars span { flex:1; height:4px; border-radius:99px; background:rgba(var(--tint),.12); overflow:hidden; }
  .ob-bars b { display:block; height:100%; width:0; background:var(--green); border-radius:99px; }
  .ob-bars .is-done b { width:100%; }
  .ob-bars .is-now b { animation:ob-fill .7s var(--ease-out) forwards; }
  @keyframes ob-fill { to { width:100%; } }
  .ob-skip { min-width:44px; background:none; border:0; color:var(--text-muted); font:500 13px var(--sans); cursor:pointer; padding:8px; }
  .ob-skip:hover { color:var(--text-primary); }

  .ob-stage { position:relative; flex:1; display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.1fr); gap:clamp(24px, 5vw, 80px); align-items:center; padding:12px clamp(18px, 6vw, 96px) 48px; max-width:1360px; width:100%; margin:0 auto; }
  .ob-copy > * { animation:ob-up .7s var(--ease-out) both; }
  .ob-copy > :nth-child(2) { animation-delay:.08s; } .ob-copy > :nth-child(3) { animation-delay:.16s; } .ob-copy > :nth-child(4) { animation-delay:.24s; }
  @keyframes ob-up { from { opacity:0; transform:translateY(18px); } to { opacity:1; transform:none; } }
  .ob-tag { display:inline-block; font:500 12px var(--mono); letter-spacing:.14em; text-transform:uppercase; color:var(--green-mint, #8fd6ae); margin-bottom:18px; }
  .ob-title { font-family:var(--display); font-weight:400; font-size:clamp(52px, 7.4vw, 104px); line-height:.98; letter-spacing:-.015em; margin:0 0 22px; }
  .ob-title em { font-style:normal; color:var(--green-2, #3fbf73); }
  .ob-body { font-size:clamp(16px, 1.35vw, 19px); line-height:1.55; color:var(--text-muted); max-width:34ch; margin:0 0 32px; }
  .ob-nav { display:flex; gap:10px; align-items:center; }
  .ob-next { height:54px; padding:0 26px; border:0; border-radius:99px; background:var(--green); color:#fff; font:500 15px var(--sans); cursor:pointer; display:inline-flex; align-items:center; gap:10px; box-shadow:0 10px 30px rgba(34,164,87,.35); transition:transform .2s, box-shadow .2s; }
  .ob-next:hover { transform:translateY(-1px); box-shadow:0 14px 36px rgba(34,164,87,.45); }
  .ob-next span { transition:transform .3s var(--ease-out); }
  .ob-next:hover span { transform:translateX(4px); }
  .ob-back { width:54px; height:54px; border-radius:99px; border:0; background:rgba(var(--tint),.07); color:var(--text-primary); font-size:18px; cursor:pointer; }

  .ob-visual { position:relative; min-height:440px; display:grid; place-items:center; animation:ob-in .9s var(--ease-out) both .1s; }
  @keyframes ob-in { from { opacity:0; transform:translateY(24px) scale(.97); } to { opacity:1; transform:none; } }
  .ob-visual [style*="animation-delay"], .v-msg, .v-typing, .v-toast, .v-stamp, .v-path, .v-card--a, .v-inbox__row, .v-answer, .v-answer li { animation-fill-mode:both; }

  /* shared window */
  .v-window { width:min(440px, 100%); border-radius:22px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border), 0 40px 100px rgba(0,0,0,.45); overflow:hidden; position:relative; }
  .v-chat { overflow:visible; }
  .v-chat .v-window__bar { border-radius:22px 22px 0 0; }
  .v-window__bar { display:flex; justify-content:space-between; align-items:baseline; padding:16px 18px; border-bottom:1px solid var(--border); }
  .v-window__bar b { font-weight:500; } .v-window__bar small { color:var(--text-muted); font-size:12px; }
  .v-chat__wall { padding:18px; display:flex; flex-direction:column; gap:10px; min-height:300px; background-image:radial-gradient(rgba(var(--tint),.05) 1px, transparent 1px); background-size:16px 16px; }
  .v-msg { max-width:80%; padding:9px 12px; border-radius:14px; font-size:14px; line-height:1.4; animation:v-pop .5s var(--ease-out) both; }
  .v-msg i { display:block; font-style:normal; font-size:11.5px; font-weight:600; color:var(--green-2, #3fbf73); margin-bottom:2px; }
  .v-msg.them { background:var(--bg-3); align-self:flex-start; border-top-left-radius:4px; }
  .v-msg.me { background:color-mix(in srgb, var(--green) 32%, var(--bg-2)); align-self:flex-end; border-top-right-radius:4px; }
  @keyframes v-pop { from { opacity:0; transform:translateY(10px) scale(.96); } to { opacity:1; transform:none; } }
  .v-typing { align-self:flex-start; display:flex; gap:4px; padding:12px 14px; background:var(--bg-3); border-radius:14px; animation:v-pop .4s var(--ease-out) both; }
  .v-typing span { width:6px; height:6px; border-radius:50%; background:var(--text-muted); animation:v-dot 1.2s infinite; }
  .v-typing span:nth-child(2) { animation-delay:.15s; } .v-typing span:nth-child(3) { animation-delay:.3s; }
  @keyframes v-dot { 0%, 60%, 100% { opacity:.3; transform:none; } 30% { opacity:1; transform:translateY(-3px); } }
  .v-toast { position:absolute; right:-18px; bottom:-18px; display:flex; flex-direction:column; padding:12px 16px; border-radius:14px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border), 0 20px 50px rgba(0,0,0,.45); font-size:13px; color:var(--text-muted); animation:v-toast .6s var(--ease-out) both; }
  .v-toast b { color:var(--text-primary); font-weight:500; }
  @keyframes v-toast { from { opacity:0; transform:translate(20px, 10px); } to { opacity:1; transform:none; } }

  /* welcome */
  .v-hello { position:relative; width:min(440px, 100%); aspect-ratio:1; display:grid; place-items:center; }
  .v-orbit { position:absolute; inset:0; }
  .v-orbit span { position:absolute; inset:0; border-radius:50%; border:1px solid rgba(var(--tint),.10); animation:v-spin 30s linear infinite; }
  .v-orbit span:nth-child(2) { inset:14%; border-style:dashed; animation-duration:22s; animation-direction:reverse; }
  .v-orbit span:nth-child(3) { inset:28%; border-color:rgba(34,164,87,.35); animation-duration:16s; }
  .v-orbit span::after { content:''; position:absolute; top:-5px; left:50%; width:10px; height:10px; border-radius:50%; background:var(--green); box-shadow:0 0 18px var(--green); }
  @keyframes v-spin { to { transform:rotate(360deg); } }
  .v-badge { position:relative; display:flex; flex-direction:column; align-items:center; gap:6px; padding:28px 34px; border-radius:24px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border), 0 30px 80px rgba(0,0,0,.45); animation:v-pop .8s var(--ease-out) .3s both; }
  .v-badge__mark { width:42px; height:42px; background:var(--text-primary); -webkit-mask-position:center; mask-position:center; -webkit-mask-size:contain; mask-size:contain; -webkit-mask-repeat:no-repeat; mask-repeat:no-repeat; margin-bottom:6px; }
  .v-badge strong { font-family:var(--display); font-weight:400; font-size:34px; line-height:1; }
  .v-badge small { font:500 11px var(--mono); letter-spacing:.14em; text-transform:uppercase; color:var(--green-mint, #8fd6ae); }
  .v-chip { position:absolute; padding:8px 14px; border-radius:99px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border); font-size:12.5px; color:var(--text-secondary); animation:v-pop .6s var(--ease-out) both; white-space:nowrap; }
  .v-chip--a { top:10%; left:0; animation-delay:.8s; } .v-chip--b { bottom:12%; right:-4%; animation-delay:1.1s; } .v-chip--c { top:22%; right:4%; animation-delay:1.4s; }

  /* E-POI */
  .v-poi { position:relative; width:min(440px, 100%); display:flex; flex-direction:column; gap:22px; }
  .v-card { padding:18px 20px; border-radius:18px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border), 0 24px 60px rgba(0,0,0,.4); animation:v-pop .6s var(--ease-out) both; }
  .v-card small { font:500 11px var(--mono); letter-spacing:.12em; text-transform:uppercase; color:var(--text-muted); }
  .v-card p { margin:8px 0 0; font-size:15px; line-height:1.45; }
  .v-card--a { margin-left:44px; border-left:3px solid var(--green); }
  .v-stamp { position:absolute; top:-16px; right:-10px; padding:8px 14px; border:2px solid var(--green); color:var(--green-2, #3fbf73); border-radius:10px; font:700 12px var(--mono); letter-spacing:.12em; text-transform:uppercase; background:rgba(34,164,87,.10); animation:v-stamp .45s cubic-bezier(.2, 1.6, .4, 1) both; }
  .v-stamp--2 { top:auto; bottom:-14px; right:auto; left:52px; }
  @keyframes v-stamp { from { opacity:0; transform:scale(1.8) rotate(-12deg); } to { opacity:1; transform:rotate(-6deg); } }
  .v-path { position:absolute; left:20px; top:118px; width:2px; height:60px; background:linear-gradient(var(--green), transparent); transform-origin:top; animation:v-grow .5s var(--ease-out) both; }
  @keyframes v-grow { from { transform:scaleY(0); } to { transform:scaleY(1); } }

  /* documents */
  .v-docs { position:relative; width:min(440px, 100%); height:400px; }
  .v-file { position:absolute; display:flex; align-items:center; gap:10px; padding:12px 16px 12px 12px; border-radius:14px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border), 0 16px 40px rgba(0,0,0,.4); font-size:13.5px; white-space:nowrap; }
  .v-file b { width:30px; height:36px; border-radius:6px; display:grid; place-items:center; color:#fff; font:700 14px var(--sans); }
  .v-file--word { left:0; top:0; animation:v-fly1 1.6s var(--ease-out) both .2s; }
  .v-file--word b { background:#2B579A; }
  .v-file--gdoc { right:0; top:40px; animation:v-fly2 1.6s var(--ease-out) both 1s; }
  .v-file--gdoc b { background:#4C8BF5; }
  @keyframes v-fly1 { 0% { opacity:0; transform:translate(-20px, -10px); } 30% { opacity:1; transform:none; } 100% { opacity:0; transform:translate(70px, 190px) scale(.6); } }
  @keyframes v-fly2 { 0% { opacity:0; transform:translate(20px, -10px); } 30% { opacity:1; transform:none; } 100% { opacity:0; transform:translate(-70px, 150px) scale(.6); } }
  .v-inbox { position:absolute; left:0; right:0; bottom:0; border-radius:20px; background:var(--bg-2); box-shadow:0 0 0 1px var(--border), 0 30px 80px rgba(0,0,0,.45); overflow:hidden; }
  .v-inbox__head { padding:14px 18px; border-bottom:1px solid var(--border); font:500 11px var(--mono); letter-spacing:.14em; text-transform:uppercase; color:var(--text-muted); }
  .v-inbox__row { display:grid; grid-template-columns:auto 1fr; grid-template-rows:auto auto; column-gap:12px; align-items:center; padding:14px 18px; font-size:14px; animation:v-pop .5s var(--ease-out) both; }
  .v-inbox__row + .v-inbox__row { border-top:1px solid var(--border); }
  .v-inbox__row b { grid-row:span 2; width:28px; height:34px; border-radius:6px; display:grid; place-items:center; color:#fff; font:700 13px var(--sans); }
  .v-inbox__row b.w { background:#2B579A; } .v-inbox__row b.g { background:#4C8BF5; }
  .v-inbox__row small { color:var(--text-muted); font-size:12px; }

  /* Soddy */
  .v-answer { align-self:flex-start; max-width:88%; padding:12px 14px; border-radius:14px; background:var(--bg-3); font-size:14px; line-height:1.45; animation:v-pop .5s var(--ease-out) both; position:relative; }
  .v-answer p { margin:0 0 6px; } .v-answer b { font-weight:600; }
  .v-answer ul { margin:0; padding-left:18px; } .v-answer li { animation:v-pop .4s var(--ease-out) both; }
  .v-spark { position:absolute; left:-10px; top:-10px; width:22px; height:22px; border-radius:50%; background:var(--green); box-shadow:0 0 0 4px var(--bg-2); }

  @media (max-width: 860px) {
    .ob-stage { grid-template-columns:1fr; padding:4px 20px 40px; gap:8px; }
    .ob-visual { order:-1; min-height:auto; transform:scale(.86); transform-origin:top center; margin-bottom:-30px; }
    .ob-title { font-size:clamp(44px, 13vw, 64px); }
    .ob-body { margin-bottom:24px; }
    .ob-nav { position:sticky; bottom:16px; }
    .ob-next { flex:1; justify-content:center; }
    .v-docs { height:340px; }
    .v-toast { right:-6px; }
    .v-chip--b { right:0; }
  }
  @media (prefers-reduced-motion: reduce) { .ob *, .ob *::before, .ob *::after { animation-duration:.001ms !important; animation-delay:0s !important; } }
`;
