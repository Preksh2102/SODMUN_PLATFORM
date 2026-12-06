// DoomsdayEgg.tsx — the Easter egg: a tiny pixel helmet in the top-right of the
// home screen. Clicking it opens DOOMSDAY, a small pixel platformer. The game
// code (doomsdayGame.ts) only loads on click.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// 12×12 helmet: dome, cheek guards and a glowing visor slit (original design)
const HELMET = [
  '...XXXXXX...', '..XXXXXXXX..', '.XXXXXXXXXX.', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', 'XXVVVVVVVVXX',
  'XX.XXXXXX.XX', 'XXX.XXXX.XXX', 'XXXX....XXXX', '.XXX.XX.XXX.', '.XXX....XXX.', '..XX....XX..',
];

const Helmet = () => (
  <svg viewBox="0 0 12 12" width="26" height="26" shapeRendering="crispEdges" aria-hidden="true" fill="currentColor">
    {HELMET.flatMap((row, y) => [...row].map((ch, x) =>
      ch === 'X' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />
        : ch === 'V' ? <rect key={`${x}-${y}`} className="egg-visor" x={x} y={y} width="1" height="1" /> : null))}
  </svg>
);

export default function DoomsdayEgg() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <style>{CSS}</style>
      <button className="egg-btn" type="button" title="?" aria-label="A hidden game" onClick={() => setOpen(true)}><Helmet /></button>
      {open && createPortal(<Game onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Game({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<any>(null);
  const [muted, setMuted] = useState(false);
  const [scale, setScale] = useState(3);
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(hover:none) and (pointer:coarse)').matches;

  useEffect(() => {
    let alive = true;
    const fit = () => setScale(Math.max(1, Math.min((innerWidth - 32) / 256, (innerHeight - (touch ? 140 : 90)) / 144)));
    fit(); addEventListener('resize', fit);

    const map: Record<string, string> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', Enter: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash', KeyX: 'dash', KeyK: 'dash' };
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (e.code === 'Escape') { onClose(); return; }
      if (e.code === 'KeyM' && down && gameRef.current) { gameRef.current.toggleMute(); setMuted(gameRef.current.muted); return; }
      const a = map[e.code]; if (!a || !gameRef.current) return;
      e.preventDefault(); e.stopPropagation(); gameRef.current.press(a, down);
    };
    const kd = onKey(true), ku = onKey(false);
    addEventListener('keydown', kd, true); addEventListener('keyup', ku, true);
    document.documentElement.style.overflow = 'hidden';

    import('./doomsdayGame').then(({ createGame }) => {
      if (!alive || !canvasRef.current) return;
      gameRef.current = createGame(canvasRef.current);
      if (import.meta.env.DEV) (window as any).__doomsday = gameRef.current;
      setMuted(gameRef.current.muted);
      gameRef.current.start();
    });

    return () => {
      alive = false; gameRef.current?.stop();
      removeEventListener('resize', fit); removeEventListener('keydown', kd, true); removeEventListener('keyup', ku, true);
      document.documentElement.style.overflow = '';
    };
  }, []);

  const pad = (a: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); gameRef.current?.press(a, true); },
    onPointerUp: (e: React.PointerEvent) => { e.preventDefault(); gameRef.current?.press(a, false); },
    onPointerCancel: () => gameRef.current?.press(a, false),
    onPointerLeave: () => gameRef.current?.press(a, false),
  });

  return (
    <div className="egg" role="dialog" aria-label="Doomsday, a small game" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="egg__frame">
        <div className="egg__bar">
          <span>Doomsday</span>
          <div>
            <button onClick={() => { gameRef.current?.toggleMute(); setMuted(!!gameRef.current?.muted); }}>{muted ? 'Sound off' : 'Sound on'}</button>
            <button onClick={onClose} aria-label="Close">Esc ✕</button>
          </div>
        </div>
        <div className="egg__screen" style={{ ['--px' as any]: `${scale}px` }}>
          <canvas ref={canvasRef} style={{ width: 256 * scale, height: 144 * scale }}
            onPointerDown={() => { if (touch) return; gameRef.current?.press('jump', true); setTimeout(() => gameRef.current?.press('jump', false), 120); }} />
        </div>
        {touch && (
          <div className="egg__pad">
            <div><button aria-label="Left" {...pad('left')}>◀</button><button aria-label="Right" {...pad('right')}>▶</button></div>
            <div><button aria-label="Dash" {...pad('dash')}>»</button><button aria-label="Jump" {...pad('jump')}>▲</button></div>
          </div>
        )}
      </div>
    </div>
  );
}

const CSS = `
.egg-btn { position:absolute; top:clamp(14px, 3vw, 26px); right:clamp(14px, 3vw, 30px); z-index:5; width:42px; height:42px; display:grid; place-items:center; border:0; border-radius:12px; background:rgba(var(--tint),0.05); box-shadow:inset 0 0 0 1px var(--border); color:var(--text-secondary); cursor:pointer; opacity:.9; transition:opacity .3s, color .3s, transform .3s, background .3s; }
.egg-btn svg { filter:drop-shadow(0 0 4px rgba(63,191,115,.45)); }
.egg-btn:hover, .egg-btn:focus-visible { opacity:1; color:var(--text-primary); background:rgba(var(--tint),0.09); transform:translateY(-2px) rotate(-6deg); outline:none; }
.egg-btn .egg-visor { fill:#3fbf73; animation:egg-glow 2.4s ease-in-out infinite; }
@keyframes egg-glow { 50% { fill:#6dffb0; } }
.egg { position:fixed; inset:0; z-index:9999; display:grid; place-items:center; background:rgba(3,4,4,.88); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); animation:egg-in .3s ease both; }
@keyframes egg-in { from { opacity:0; } }
.egg__frame { display:flex; flex-direction:column; gap:10px; align-items:center; }
.egg__bar { width:100%; display:flex; justify-content:space-between; align-items:center; font:500 11px var(--mono, monospace); letter-spacing:.16em; text-transform:uppercase; color:#5f7a6c; }
.egg__bar div { display:flex; gap:6px; }
.egg__bar button { height:28px; min-width:28px; padding:0 10px; border:1px solid #24302a; border-radius:8px; background:transparent; color:#8fd6ae; font:inherit; letter-spacing:.1em; cursor:pointer; }
.egg__bar button:hover { border-color:#3fbf73; color:#e9f3ec; }
.egg__screen { position:relative; border-radius:6px; overflow:hidden; }
.egg canvas { display:block; image-rendering:pixelated; image-rendering:crisp-edges; border-radius:6px; box-shadow:0 0 0 1px #1a231e, 0 30px 90px rgba(0,0,0,.6); background:#060807; touch-action:none; }
.egg__pad { width:100%; display:flex; justify-content:space-between; gap:12px; user-select:none; -webkit-user-select:none; }
.egg__pad div { display:flex; gap:10px; }
.egg__pad button { width:64px; height:56px; border:1px solid #24302a; border-radius:12px; background:#0c110e; color:#8fd6ae; font:600 18px system-ui; touch-action:none; }
.egg__pad button:active { background:#173322; border-color:#3fbf73; }
`;
