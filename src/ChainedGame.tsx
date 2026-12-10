// ChainedGame.tsx — SODMUN V's game. A "Play Chained" button on Home opens
// chainedgame.com/sodmun in a panel: name a country or city, and the next
// answer starts with the last letter of the one before. One leaderboard
// for the whole conference; the top player wins a gold chain.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const GAME_URL = 'https://www.chainedgame.com/sodmun';

const Logo = ({ size }: { size: number }) => <img className="ch-logo" src="/chained-logo.svg" width={size} height={size} alt="" aria-hidden="true" />;

export default function ChainedGame() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <style>{CSS}</style>
      <button className="ch-btn" type="button" onClick={() => setOpen(true)} aria-label="Play Chained, the SODMUN V game">
        <Logo size={24} /><span>Play Chained</span>
      </button>
      {open && createPortal(<Panel onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k);
    document.documentElement.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.documentElement.style.overflow = ''; };
  }, [onClose]);

  return (
    <div className="ch-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ch-panel" role="dialog" aria-modal="true" aria-label="Chained">
        <div className="ch-bar">
          <span className="ch-title"><Logo size={22} /><b>Chained</b><small>One leaderboard for SODMUN V · top player wins a gold chain</small></span>
          <a className="ch-icon" href={GAME_URL} target="_blank" rel="noopener" title="Open in a new tab" aria-label="Open Chained in a new tab">↗</a>
          <button className="ch-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="ch-frame">
          {!loaded && <div className="ch-loading"><Logo size={44} /><span>Loading Chained…</span></div>}
          <iframe src={GAME_URL} title="Chained: the SODMUN V game" allow="clipboard-write; autoplay; fullscreen" onLoad={() => setLoaded(true)} />
        </div>
      </div>
    </div>
  );
}

const CSS = `
.ch-btn { position:absolute; top:clamp(14px, 3vw, 26px); right:clamp(14px, 3vw, 30px); z-index:5; height:38px; padding:0 14px 0 7px; display:inline-flex; align-items:center; gap:7px; border:0; border-radius:99px; background:var(--accent-soft); box-shadow:inset 0 0 0 1px var(--accent-border); color:var(--text-primary); font:500 13px/1 var(--sans); cursor:pointer; transition:background .2s, transform .2s; }
.ch-logo { display:block; flex:none; border-radius:22%; }
.ch-btn .ch-logo { transition:transform .3s var(--ease-out); }
.ch-btn:hover .ch-logo { transform:rotate(-8deg) scale(1.06); }
.ch-btn:hover, .ch-btn:focus-visible { background:var(--accent-mid); transform:translateY(-1px); outline:none; }
.ch-btn:active { transform:none; }
@media (max-width: 420px) { .ch-btn { height:34px; padding:0 12px 0 6px; font-size:12px; } .ch-btn .ch-logo { width:21px; height:21px; } }

.ch-overlay { position:fixed; inset:0; z-index:9999; display:grid; place-items:center; padding:12px; background:rgba(3,4,4,.7); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); animation:ch-fade .2s ease both; }
@keyframes ch-fade { from { opacity:0; } }
.ch-panel { width:min(560px, 100%); height:min(860px, calc(100dvh - 24px)); display:flex; flex-direction:column; background:var(--bg-elevated); border:1px solid var(--border); border-radius:18px; overflow:hidden; box-shadow:0 30px 90px rgba(0,0,0,.45); animation:ch-pop .3s var(--ease-out) both; }
@keyframes ch-pop { from { opacity:0; transform:translateY(12px) scale(.985); } }
.ch-bar { flex:none; display:flex; align-items:center; gap:6px; padding:10px 10px 10px 16px; border-bottom:1px solid var(--border); }
.ch-title { flex:1; min-width:0; display:flex; align-items:center; gap:8px; color:var(--text-primary); }
.ch-title b { font-weight:600; font-size:14px; }
.ch-title small { font-size:12px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ch-icon { flex:none; width:32px; height:32px; display:grid; place-items:center; border:0; border-radius:99px; background:transparent; color:var(--text-muted); font-size:14px; text-decoration:none; cursor:pointer; }
.ch-icon:hover { background:var(--accent-soft); color:var(--text-primary); }
.ch-frame { position:relative; flex:1; min-height:0; background:#fff; }
.ch-frame iframe { display:block; width:100%; height:100%; border:0; }
.ch-loading { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; background:var(--bg-elevated); color:var(--text-muted); font-size:13px; }
.ch-loading .ch-logo { animation:ch-pulse 1.1s ease-in-out infinite; }
@keyframes ch-pulse { 50% { transform:scale(.9); opacity:.6; } }
@media (max-width: 600px) {
  .ch-overlay { padding:0; }
  .ch-panel { width:100%; height:100dvh; border-radius:0; border:0; }
  .ch-title small { display:none; }
}
`;
