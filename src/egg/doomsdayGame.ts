// @ts-nocheck — pixel game; drawn entirely in code (no image assets).
/* ------------------------------------------------------------------
   DOOMSDAY — a tiny pixel platformer hidden on the platform home screen.
   Recover 5 codes and reach the shelter before the clock runs out.
   320×180 canvas, integer-scaled. Dithered lighting keeps it pixel-true.
------------------------------------------------------------------- */

export const VIEW = { w: 256, h: 144 };
const W = 256, H = 144, T = 8;
const COLS = 182, ROWS = 18, GROUND = 15;
const TIME = 90;

const C = {
  ink: '#eef6f1', mint: '#9ee6be', green: '#3fbf73', bright: '#6dffb0', deep: '#174a2f',
  red: '#e0483e', orange: '#ff8a3d', yellow: '#ffd36b', ember: '#ff5a2a',
  dim: '#5f8f74', hud: '#24302a', smoke: '#2a2f2c',
};

/* ── Level ────────────────────────────────────────────────────────── */
const SEGMENTS = [[0, 22], [26, 48], [52, 70], [75, 96], [100, 118], [123, 140], [145, 181]];
const PLATFORMS = [[13, 11, 4], [32, 11, 4], [38, 8, 3], [57, 11, 5], [79, 11, 3], [84, 8, 3], [89, 11, 3], [104, 11, 4], [127, 11, 4], [133, 8, 3], [150, 11, 4]];
const CRACKS = [[44, 3], [64, 2], [111, 3], [157, 2]];
const CHIPS = [[15, 10], [39, 7], [85, 7], [134, 7], [165, 14]];
const DOOR_X = 175;

function buildGrid() {
  const g = new Uint8Array(COLS * ROWS);
  const set = (x, y, v) => { if (x >= 0 && x < COLS && y >= 0 && y < ROWS) g[y * COLS + x] = v; };
  for (const [a, b] of SEGMENTS) for (let x = a; x <= b; x++) for (let y = GROUND; y < ROWS; y++) set(x, y, 1);
  for (const [x, y, w] of PLATFORMS) for (let i = 0; i < w; i++) set(x + i, y, 3);
  for (const [x, w] of CRACKS) for (let i = 0; i < w; i++) set(x + i, GROUND, 2);
  return g;
}

/* ── Helpers ──────────────────────────────────────────────────────── */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Dithered glow sprites (cached): pixel-true soft light.
const glowCache = new Map();
function glowSprite(r, color, power = 1.6) {
  const key = `${r}|${color}|${power}`;
  if (glowCache.has(key)) return glowCache.get(key);
  const [c, g] = mk(r * 2 + 1, r * 2 + 1);
  const grad = g.createRadialGradient(r + 0.5, r + 0.5, 0, r + 0.5, r + 0.5, r);
  for (let i = 0; i <= 8; i++) { const k = i / 8; grad.addColorStop(k, hexA(color, Math.pow(1 - k, power))); }
  g.fillStyle = grad; g.fillRect(0, 0, r * 2 + 1, r * 2 + 1);
  glowCache.set(key, c); return c;
}

/* ── Pixel font (3×5) ─────────────────────────────────────────────── */
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '010101010101010',
  9: '010101011001110', ':': '000010000010000', '.': '000000000000010', '!': '010010010000010', '/': '001001010100100',
  '-': '000000111000000', "'": '010010000000000', '?': '110001010000010', ' ': '000000000000000',
};
function text(ctx, s, x, y, color, scale = 1, align = 'left', shadow = null) {
  s = String(s).toUpperCase();
  const w = s.length * 4 * scale - scale;
  const x0 = align === 'center' ? Math.round(x - w / 2) : align === 'right' ? x - w : x;
  const draw = (ox, oy, col) => {
    let cx = x0 + ox; ctx.fillStyle = col;
    for (const ch of s) {
      const g = FONT[ch] || FONT['?'];
      for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect(cx + (i % 3) * scale, y + oy + Math.floor(i / 3) * scale, scale, scale);
      cx += 4 * scale;
    }
  };
  if (shadow) draw(scale, scale, shadow);
  draw(0, 0, color);
}

/* ── Sprites ──────────────────────────────────────────────────────── */
const PAL = {
  K: '#05070a', H: '#ffffff', h: '#d6e0da', d: '#98a69f', V: '#b9ffd8', v: C.bright, g: '#2ea866',
  A: '#cfdad4', a: '#93a19a', s: '#5f6d66', G: '#f2c14e', R: '#ff5a4a', r: '#b8352b', q: '#7c211b',
  L: '#a7b4ad', l: '#5c6963', B: '#2b3430',
};
// 12 wide, 15 tall, facing right
const HEAD = [
  '...KKKKK....',
  '..KHHHHHK...',
  '.KHHHHHhhK..',
  '.KHhVVVVvK..',
  '.KHhvvvvgK..',
  '..KhhhddK...',
];
const BODY = {
  idle: ['..RKAAAAAK..', '.RrKAhAAaK..', '.RrKAAAAaK..', '.rqKsGssK...', '..qKaaaaK...'],
  run0: ['RRRKAAAAAK..', 'RrrKAhAAaK..', '.RrKAAAAaK..', '..rKsGssK...', '...KaaaaK...'],
  run1: ['.RRKAAAAAK..', 'RRrKAhAAaK..', 'RrqKAAAAaK..', '.qqKsGssK...', '...KaaaaK...'],
  air:  ['RRRKAAAAAK..', 'RRrKAhAAaK..', '.rrKAAAAaK..', '..qKsGssK...', '...KaaaaK...'],
};
const LEGS = {
  idle: ['....LL.LL...', '....LL.LL...', '....Ll.Ll...', '...BBB.BBB..'],
  run0: ['....LL..LL..', '...LL....L..', '..Ll.....Ll.', '..BB......BB'],
  run1: ['.....LLL....', '.....LL.....', '....LlL.....', '....BBB.....'],
  run2: ['...LL..LL...', '...L....LL..', '..lL.....Ll.', '.BB.......BB'],
  run3: ['.....LL.....', '....LLL.....', '.....Ll.....', '.....BBB....'],
  jump: ['...LL..LL...', '..LL....LL..', '..Bl....lB..', '............'],
  fall: ['....LL.LL...', '...LL...LL..', '...BB...BB..', '............'],
};
function drawRows(ctx, rows, x, y, flip, w = 12, sy = 1) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = PAL[row[i]]; if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(flip ? x + w - 1 - i : x + i, Math.round(y + j * sy), 1, Math.ceil(sy));
    }
  });
}

/* ── Tiny synth ───────────────────────────────────────────────────── */
function synth() {
  let ac = null, muted = false;
  try { muted = localStorage.getItem('doomsday_muted') === '1'; } catch {}
  const ctx = () => (ac ??= new (window.AudioContext || window.webkitAudioContext)());
  const tone = (f1, f2, dur, type = 'square', vol = 0.05) => {
    if (muted) return;
    try {
      const a = ctx(), o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.setValueAtTime(f1, a.currentTime); o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
      g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
      o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
    } catch {}
  };
  const noise = (dur, vol = 0.08, freq = 900) => {
    if (muted) return;
    try {
      const a = ctx(), b = a.createBuffer(1, a.sampleRate * dur, a.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
      s.buffer = b; s.connect(f).connect(g).connect(a.destination); s.start();
    } catch {}
  };
  return {
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem('doomsday_muted', muted ? '1' : '0'); } catch {} return muted; },
    jump: () => tone(280, 640, 0.12),
    land: () => noise(0.05, 0.03, 500),
    chip: () => { tone(880, 880, 0.06); setTimeout(() => tone(1320, 1320, 0.1), 60); },
    hit: () => { noise(0.18, 0.09); tone(220, 80, 0.22, 'sawtooth', 0.04); },
    boom: () => noise(0.45, 0.07, 600),
    open: () => tone(180, 360, 0.5, 'triangle', 0.05),
    win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.16), i * 110)),
    lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, f * 0.98, 0.2, 'triangle', 0.06), i * 160)),
  };
}

/* ── Static art (built once) ──────────────────────────────────────── */
function buildArt() {
  // sky: a quiet two-tone gradient
  const [sky, sg] = mk(W, H);
  const grad = sg.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#060807'); grad.addColorStop(0.7, '#0b0f0d'); grad.addColorStop(1, '#1a0f0c');
  sg.fillStyle = grad; sg.fillRect(0, 0, W, H);

  // a flat, dim sun
  const [sun, su] = mk(48, 48);
  for (let y = -20; y <= 20; y++) { const w = Math.round(Math.sqrt(400 - y * y)); su.fillStyle = '#2b130f'; su.fillRect(24 - w, 24 + y, w * 2, 1); }

  // one faint skyline
  const city = (seed, h0, h1, w0, w1, base, fill, lit, density) => {
    const rr = rng(seed), [c, g] = mk(512, H); let x = 0;
    while (x < 512) {
      const w = Math.round(w0 + rr() * (w1 - w0)), h = Math.round(h0 + rr() * (h1 - h0)), y = base - h;
      g.fillStyle = fill; g.fillRect(x, y, w, h + 40);
      if (rr() < 0.25) g.fillRect(x + (w >> 1), y - 5, 1, 5);
      for (let wy = y + 3; wy < base - 2; wy += 3) for (let wx = x + 2; wx < x + w - 2; wx += 2) if (rr() < density) { g.fillStyle = lit; g.fillRect(wx, wy, 1, 1); }
      x += w + Math.round(rr() * 2);
    }
    return c;
  };
  const far = city(7, 30, 66, 10, 24, 112, '#0b100e', '#1b2721', 0.06);
  const mid = city(19, 22, 50, 9, 20, 122, '#0f1512', '#2b4237', 0.08);
  const near = city(29, 14, 36, 8, 18, 130, '#131b17', '#3f6352', 0.1);

  // tiles: flat blocks with one clean edge
  const tile = (fn) => { const [c, g] = mk(T, T); fn(g); return c; };
  const fill = tile((g) => { g.fillStyle = '#111714'; g.fillRect(0, 0, 8, 8); });
  const top = tile((g) => { g.fillStyle = '#111714'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#5f8f74'; g.fillRect(0, 0, 8, 1); });
  const plat = tile((g) => { g.fillStyle = '#18211c'; g.fillRect(0, 0, 8, 4); g.fillStyle = '#9ee6be'; g.fillRect(0, 0, 8, 1); });
  const crack = tile((g) => { g.fillStyle = '#111714'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#3a1410'; g.fillRect(0, 0, 8, 2); });
  return { sky, sun, far, mid, near, fills: [fill, fill, fill], tops: [top, top], plat, crack };
}

/* ── Game ─────────────────────────────────────────────────────────── */
export function createGame(canvas, { onState } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  const sfx = synth();
  const grid = buildGrid();
  const art = buildArt();
  const ash = Array.from({ length: 18 }, (_, i) => ({ x: (i * 53) % W, y: (i * 29) % H, s: 0.3 + ((i * 7) % 10) / 14, big: false }));
  const keys = { left: false, right: false, jump: false };
  let best = null; try { best = Number(localStorage.getItem('doomsday_best')) || null; } catch {}

  let state, p, cam, chips, meteors, parts, rings, shake, timeLeft, spawnT, hint, msgT, flashT, elapsed, doorOpen, bgMeteor, fade;

  const tileAt = (px, py) => {
    const tx = Math.floor(px / T), ty = Math.floor(py / T);
    if (tx < 0 || tx >= COLS) return 1;
    if (ty < 0 || ty >= ROWS) return 0;
    return grid[ty * COLS + tx];
  };
  const groundYBelow = (px) => { for (let ty = 0; ty < ROWS; ty++) if (tileAt(px, ty * T + 1)) return ty * T; return null; };

  function reset() {
    p = { x: 3 * T, y: GROUND * T - 15, w: 6, h: 15, vx: 0, vy: 0, face: 1, ground: true, coyote: 0, buffer: 0, inv: 0, hearts: 3, anim: 0, squash: 0, safe: { x: 3 * T, y: GROUND * T - 15 }, cut: false };
    cam = 0; chips = CHIPS.map(([x, y]) => ({ x: x * T, y: y * T, got: false, t: Math.random() * 6 })); meteors = []; parts = []; rings = [];
    shake = 0; timeLeft = TIME; spawnT = 2.4; hint = ''; msgT = 0; flashT = 0; doorOpen = 0; fade = 1;
  }
  elapsed = 0; bgMeteor = null;
  function setState(s) { state = s; onState?.(s); fade = Math.max(fade, 0.6); }
  reset(); setState('title');

  function hurt() {
    if (p.inv > 0 || state !== 'play') return;
    p.hearts--; p.inv = 1.3; flashT = 0.14; shake = 0.3; sfx.hit();
    if (p.hearts <= 0) { setState('lost'); sfx.lose(); }
  }
  function burst(x, y, n, colors, speed = 60, life = 0.6, g = 300) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, t: life * (0.5 + Math.random()), life, c: colors[i % colors.length], g, size: 1 });
    }
  }
  function smokePuff(x, y, n = 4) {
    for (let i = 0; i < n; i++) parts.push({ x: x + (Math.random() * 10 - 5), y: y - Math.random() * 4, vx: Math.random() * 16 - 8, vy: -10 - Math.random() * 14, t: 0.9 + Math.random() * 0.6, life: 1.4, c: C.smoke, g: -6, size: 2 + Math.floor(Math.random() * 3), smoke: true });
  }

  function move(dx, dy) {
    p.x += dx;
    for (const [ox, oy] of [[0, 1], [p.w - 1, 1], [0, p.h - 1], [p.w - 1, p.h - 1], [0, p.h >> 1], [p.w - 1, p.h >> 1]]) {
      if (tileAt(p.x + ox, p.y + oy)) {
        if (dx > 0) p.x = Math.floor((p.x + ox) / T) * T - p.w; else if (dx < 0) p.x = Math.floor((p.x + ox) / T) * T + T;
        p.vx = 0; break;
      }
    }
    p.y += dy; p.ground = false;
    for (const [ox, oy] of [[0, 0], [p.w - 1, 0], [0, p.h - 1], [p.w - 1, p.h - 1]]) {
      const t = tileAt(p.x + ox, p.y + oy);
      if (t) {
        if (dy > 0) { p.y = Math.floor((p.y + oy) / T) * T - p.h; p.ground = true; if (t === 2) { hurt(); p.vy = -210; burst(p.x + 3, p.y + p.h, 8, [C.orange, C.yellow, C.red], 50); return; } }
        else if (dy < 0) p.y = Math.floor((p.y + oy) / T) * T + T;
        p.vy = 0; break;
      }
    }
  }

  function stepParticles(dt) {
    for (const q of parts) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt; if (q.smoke) { q.vx *= 0.98; } }
    parts = parts.filter(q => q.t > 0);
    for (const r of rings) r.t += dt;
    rings = rings.filter(r => r.t < r.life);
  }

  function step(dt) {
    elapsed += dt; fade = Math.max(0, fade - dt * 2.5);
    if (state !== 'play') { stepParticles(dt); return; }

    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; setState('lost'); sfx.lose(); return; }

    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir) { p.vx += dir * 640 * dt; p.face = dir; } else { const f = 780 * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
    p.vx = Math.max(-84, Math.min(84, p.vx));
    p.coyote = p.ground ? 0.09 : p.coyote - dt;
    p.buffer -= dt;
    if (p.buffer > 0 && p.coyote > 0) { p.vy = -262; p.coyote = 0; p.buffer = 0; p.cut = false; sfx.jump(); p.squash = -0.2; }
    if (!keys.jump && p.vy < -90 && !p.cut) { p.vy *= 0.5; p.cut = true; }
    p.vy = Math.min(290, p.vy + 800 * dt);
    const wasGround = p.ground, fallV = p.vy;
    move(p.vx * dt, p.vy * dt);
    if (!wasGround && p.ground) { p.squash = Math.min(0.35, fallV / 700); if (fallV > 160) sfx.land(); }
    p.squash *= Math.pow(0.0005, dt);
    if (p.ground && tileAt(p.x + 3, p.y + p.h + 1) && tileAt(p.x + 3, p.y + p.h + 1) !== 2) p.safe = { x: p.x, y: p.y };
    p.inv = Math.max(0, p.inv - dt);
    p.anim += Math.abs(p.vx) * dt * 0.11;

    if (p.y > ROWS * T + 30) { hurt(); if (state === 'play') { p.x = p.safe.x; p.y = p.safe.y - 2; p.vx = p.vy = 0; } }

    for (const c of chips) if (!c.got && p.x < c.x + 7 && p.x + p.w > c.x && p.y < c.y + 7 && p.y + p.h > c.y) {
      c.got = true; sfx.chip(); burst(c.x + 3, c.y + 3, 16, [C.green, C.mint, C.ink, C.bright], 60, 0.7, 120);
      rings.push({ x: c.x + 3, y: c.y + 3, t: 0, life: 0.35, r: 14, c: C.mint });
      if (chips.every(k => k.got)) sfx.open();
    }
    const got = chips.filter(c => c.got).length;
    if (got === CHIPS.length) doorOpen = Math.min(1, doorOpen + dt * 1.2);

    if (p.x + p.w > DOOR_X * T + 2 && p.x < DOOR_X * T + 14) {
      if (doorOpen >= 1) {
        setState('won'); sfx.win();
        const t = Math.round((TIME - timeLeft) * 10) / 10;
        if (!best || t < best) { best = t; try { localStorage.setItem('doomsday_best', String(t)); } catch {} }
      } else if (msgT <= 0 && got < CHIPS.length) { hint = `FIND ALL ${CHIPS.length} CODES`; msgT = 1.6; }
    }
    msgT -= dt;

    spawnT -= dt;
    if (spawnT <= 0) {
      const prog = 1 - timeLeft / TIME;
      spawnT = 1.55 - prog * 0.9 + Math.random() * 0.4;
      const x = Math.max(8, Math.min(COLS * T - 8, p.x + (Math.random() * 150 - 40) + p.vx * 0.6));
      const gy = groundYBelow(x);
      if (gy !== null) meteors.push({ x, gy, y: -14, vy: 0, warn: 0.85, phase: 'warn', drift: (Math.random() - 0.5) * 30 });
    }
    for (const m of meteors) {
      if (m.phase === 'warn') { m.warn -= dt; if (m.warn <= 0) { m.phase = 'fall'; m.vy = 170; m.x -= m.drift * 0.5; } continue; }
      m.vy += 280 * dt; m.y += m.vy * dt; m.x += m.drift * dt * 0.5;
      for (let k = 0; k < 1; k++) parts.push({ x: m.x + (Math.random() * 3 - 1.5), y: m.y - 3, vx: (Math.random() - 0.5) * 8, vy: -12, t: 0.35, life: 0.35, c: Math.random() < 0.4 ? C.yellow : Math.random() < 0.6 ? C.orange : C.red, g: 0, size: 1, ember: true });
      if (m.y >= m.gy - 2) {
        m.phase = 'done'; shake = Math.max(shake, 0.22); sfx.boom();
        burst(m.x, m.gy - 1, 18, [C.yellow, C.orange, C.red, '#4b6255'], 80, 0.6);
        burst(m.x, m.gy - 1, 6, ['#5d6b63', '#3a4640'], 55, 0.9, 380);
        rings.push({ x: m.x, y: m.gy - 1, t: 0, life: 0.4, r: 22, c: C.orange, flash: true });
        if (Math.abs(p.x + 3 - m.x) < 13 && Math.abs(p.y + p.h - m.gy) < 20) { hurt(); p.vy = -180; p.vx = Math.sign(p.x + 3 - m.x || 1) * 100; }
      }
    }
    meteors = meteors.filter(m => m.phase !== 'done');
    stepParticles(dt);
    shake = Math.max(0, shake - dt); flashT = Math.max(0, flashT - dt);
    for (const c of chips) c.t += dt;

    const target = Math.max(0, Math.min(COLS * T - W, p.x - 104 + p.face * 16));
    cam += (target - cam) * Math.min(1, dt * 5);
  }

  /* ── Drawing ── */
  const glow = (x, y, r, color, alpha = 0.5, power = 1.6) => {
    ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glowSprite(r, color, power), Math.round(x - r), Math.round(y - r));
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  };
  const layer = (img, par, y = 0) => {
    const off = -Math.round((cam * par) % img.width);
    ctx.drawImage(img, off, y); ctx.drawImage(img, off + img.width, y);
  };

  function drawHero(x, y, flip) {
    const run = Math.abs(p.vx) > 8 && p.ground;
    const legs = !p.ground ? (p.vy < 0 ? LEGS.jump : LEGS.fall) : run ? LEGS[`run${Math.floor(p.anim) % 4}`] : LEGS.idle;
    const body = !p.ground ? BODY.air : run ? BODY[`run${Math.floor(p.anim) % 2}`] : BODY.idle;
    const sq = p.squash, sy = 1 - sq * 0.6;
    const breathe = !run && p.ground ? Math.round((Math.sin(elapsed * 3) + 1) / 2) : 0;
    const top = y + (15 - 15 * sy) + breathe;
    glow(x + (flip ? 5 : 7), top + 4, 6, C.green, 0.3);
    drawRows(ctx, [...HEAD, ...body], x, top, flip, 12, sy);
    drawRows(ctx, legs, x, y + 11 * sy + (15 - 15 * sy), flip, 12, sy);
  }

  function draw() {
    const sx = shake > 0 ? Math.round((Math.random() - 0.5) * 5) : 0, sy = shake > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    ctx.drawImage(art.sky, 0, 0);
    ctx.drawImage(art.sun, Math.round(170 - cam * 0.03), 70);
    ctx.save(); ctx.translate(sx, sy);
    layer(art.far, 0.12); layer(art.mid, 0.25); layer(art.near, 0.45);

    const ox = Math.round(cam);
    ctx.translate(-ox, 0);
    const t0 = Math.max(0, Math.floor(ox / T) - 1), t1 = Math.min(COLS, t0 + W / T + 3);
    for (let ty = 0; ty < ROWS; ty++) for (let tx = t0; tx < t1; tx++) {
      const v = grid[ty * COLS + tx]; if (!v) continue;
      const x = tx * T, y = ty * T, top = ty === 0 || !grid[(ty - 1) * COLS + tx];
      if (v === 3) { ctx.drawImage(art.plat, x, y); continue; }
      if (v === 2) { ctx.drawImage(art.crack, x, y); continue; }
      ctx.drawImage(top ? art.tops[(tx * 3) % 2] : art.fills[(tx * 7 + ty * 3) % 3], x, y);

    }
    // lava cracks: animated veins and light
    for (const [cx, w] of CRACKS) {
      const x0 = cx * T, y0 = GROUND * T;
      if (x0 + w * T < ox - 10 || x0 > ox + W + 10) continue;
      for (let i = 0; i < w * T; i++) {
        const k = Math.sin(elapsed * 5 + i * 0.7) * 0.5 + 0.5;
        ctx.fillStyle = k > 0.75 ? C.yellow : k > 0.35 ? C.orange : C.red;
        if ((i * 7) % 5 !== 0) ctx.fillRect(x0 + i, y0 + 1 + ((i * 3) % 2), 1, 1);
      }
      glow(x0 + (w * T) / 2, y0 + 1, w * 6 + Math.round(Math.sin(elapsed * 4 + cx) * 2), C.ember, 0.55, 1.8);
    }
    // the shelter (a bunker door)
    const dx = DOOR_X * T, dy = GROUND * T - 32, open = doorOpen;
    ctx.fillStyle = '#26332c'; ctx.fillRect(dx - 4, dy - 4, 24, 36);
    ctx.fillStyle = '#7a9c88'; ctx.fillRect(dx - 4, dy - 4, 24, 1);
    ctx.fillStyle = '#05070a'; ctx.fillRect(dx, dy, 16, 32);
    if (open > 0) glow(dx + 8, dy + 20, 16, C.green, 0.3 * open, 1.2);
    const doorH = Math.round(32 * (1 - open));
    ctx.fillStyle = '#3a4a41'; ctx.fillRect(dx, dy, 16, doorH);
    ctx.fillStyle = '#2a3630'; for (let yy = dy + 3; yy < dy + doorH; yy += 4) ctx.fillRect(dx + 1, yy, 14, 1);
    ctx.fillStyle = '#c49a2a'; for (let xx = dx; xx < dx + 16; xx += 4) if (doorH > 2) ctx.fillRect(xx, dy + doorH - 2, 2, 2);
    const lamp = chips.every(c => c.got) ? C.bright : C.red;
    ctx.fillStyle = lamp; ctx.fillRect(dx + 7, dy - 3, 2, 1); glow(dx + 8, dy - 3, 7, lamp, 0.5);
    text(ctx, 'SHELTER', dx + 8, dy - 13, open > 0 ? C.mint : C.dim, 1, 'center', '#05070a');
    // codes
    for (const c of chips) if (!c.got) {
      const bob = Math.round(Math.sin(c.t * 3) * 1.5), x = c.x, y = c.y + bob;
      glow(x + 3, y + 3, 10, C.green, 0.45);
      ctx.fillStyle = '#0d2a1b'; ctx.fillRect(x, y, 7, 7);
      ctx.fillStyle = C.green; ctx.fillRect(x + 1, y + 1, 5, 5);
      ctx.fillStyle = C.deep; ctx.fillRect(x + 2, y + 2, 3, 3);
      ctx.fillStyle = C.bright; ctx.fillRect(x + 3, y + 3, 1, 1);
      ctx.fillStyle = '#2b7a4e'; ctx.fillRect(x - 1, y + 2, 1, 1); ctx.fillRect(x - 1, y + 4, 1, 1); ctx.fillRect(x + 7, y + 2, 1, 1); ctx.fillRect(x + 7, y + 4, 1, 1);
      const sh = Math.floor(c.t * 6) % 12; if (sh < 5) { ctx.fillStyle = C.ink; ctx.fillRect(x + 1 + sh, y + 1, 1, 1); }
    }
    // meteor warnings and meteors
    for (const m of meteors) {
      if (m.phase === 'warn') {
        const on = Math.floor(m.warn * 12) % 2 === 0, x = Math.round(m.x);
        if (on) { ctx.fillStyle = C.red; ctx.fillRect(x - 4, m.gy - 2, 9, 1); ctx.fillRect(x - 2, m.gy - 4, 5, 1); ctx.fillRect(x, m.gy - 8, 1, 3); glow(x, m.gy - 2, 8, C.red, 0.35); }
      } else {
        const x = Math.round(m.x), y = Math.round(m.y);
        glow(x, y, 16, C.orange, 0.7, 2);
        ctx.fillStyle = '#5a1a12'; ctx.fillRect(x - 3, y - 2, 7, 6); ctx.fillRect(x - 2, y - 3, 5, 8);
        ctx.fillStyle = C.red; ctx.fillRect(x - 2, y - 2, 5, 5);
        ctx.fillStyle = C.orange; ctx.fillRect(x - 1, y - 1, 3, 3);
        ctx.fillStyle = C.yellow; ctx.fillRect(x, y, 1, 1);
      }
    }
    // rings and particles
    for (const r of rings) {
      const k = r.t / r.life, rad = Math.round(4 + r.r * k);
      if (r.flash && k < 0.4) glow(r.x, r.y, 30, C.yellow, 0.6 * (1 - k / 0.4), 2);
      ctx.fillStyle = r.c;
      for (let a = 0; a < 40; a++) { const an = (a / 40) * Math.PI * 2; if (bayer(a, 1) < 1 - k) ctx.fillRect(Math.round(r.x + Math.cos(an) * rad), Math.round(r.y + Math.sin(an) * rad * 0.55), 1, 1); }
    }
    for (const q of parts) {
      const k = q.t / q.life;
      if (q.smoke) { if (bayer(Math.round(q.x), Math.round(q.y)) < k * 0.9) { ctx.fillStyle = q.c; ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size + Math.round((1 - k) * 3), q.size + Math.round((1 - k) * 3)); } continue; }
      ctx.fillStyle = q.ember && k < 0.4 ? C.red : q.c; ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size);
    }
    // hero
    if (state !== 'title' && !(p.inv > 0 && Math.floor(p.inv * 14) % 2)) drawHero(Math.round(p.x) - 3, Math.round(p.y), p.face < 0);
    ctx.restore();
    if (flashT > 0) { ctx.fillStyle = `rgba(224,72,62,${(flashT / 0.14) * 0.22})`; ctx.fillRect(0, 0, W, H); }

    // HUD
    if (state !== 'title') {
      const got = chips.filter(c => c.got).length;
      const panel = (x, y, w, h) => { ctx.fillStyle = 'rgba(5,7,6,.72)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = C.hud; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h); };
      panel(6, 6, 74, 22);
      ctx.fillStyle = C.green; ctx.fillRect(11, 10, 5, 5); ctx.fillStyle = C.bright; ctx.fillRect(13, 12, 1, 1);
      text(ctx, `CODES ${got}/${CHIPS.length}`, 20, 10, got === CHIPS.length ? C.bright : C.mint);
      for (let i = 0; i < 3; i++) {
        const hx = 11 + i * 9, hy = 18, on = i < p.hearts;
        ctx.fillStyle = on ? C.red : '#2a1a18'; ctx.fillRect(hx, hy + 1, 7, 2); ctx.fillRect(hx + 1, hy, 2, 1); ctx.fillRect(hx + 4, hy, 2, 1); ctx.fillRect(hx + 1, hy + 3, 5, 1); ctx.fillRect(hx + 2, hy + 4, 3, 1); ctx.fillRect(hx + 3, hy + 5, 1, 1);
        if (on) { ctx.fillStyle = '#ff9a8a'; ctx.fillRect(hx + 1, hy + 1, 1, 1); }
      }
      const s = Math.ceil(timeLeft), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const low = timeLeft < 20;
      panel(W - 72, 6, 66, 24);
      if (!low || Math.floor(elapsed * 4) % 2 === 0) text(ctx, clock, W - 12, 10, low ? C.red : C.ink, 2, 'right', '#05070a');
      text(ctx, 'DOOMSDAY CLOCK', W - 12, 22, low ? C.red : C.dim, 1, 'right');
      if (msgT > 0 && state === 'play') { panel(W / 2 - 46, 38, 92, 13); text(ctx, hint, W / 2, 42, C.orange, 1, 'center'); }
    }

    const blink = Math.floor(elapsed * 2) % 2 === 0;
    const shade = () => { ctx.fillStyle = 'rgba(4,6,5,.74)'; ctx.fillRect(0, 0, W, H); };
    if (state === 'title') {
      shade();
      text(ctx, 'DOOMSDAY', W / 2, 26, C.ink, 5, 'center');
      ctx.fillStyle = C.green; ctx.fillRect(W / 2 - 40, 56, 80, 1);
      text(ctx, 'RECOVER 5 CODES. REACH THE SHELTER.', W / 2, 66, C.mint, 1, 'center');
      text(ctx, 'ARROWS MOVE   SPACE JUMP', W / 2, 80, C.dim, 1, 'center');
      if (blink) text(ctx, 'PRESS SPACE TO START', W / 2, 100, C.bright, 1, 'center');
      if (best) text(ctx, `BEST ${best}S`, W / 2, 112, C.dim, 1, 'center');
      p.vx = 60; p.ground = true; p.anim = elapsed * 9; p.squash = 0;
      drawHero(W / 2 - 6, 122, false);
      p.vx = 0;
    } else if (state === 'won') {
      shade();
      text(ctx, 'AVERTED', W / 2, 40, C.bright, 5, 'center');
      text(ctx, `SAFE IN ${Math.round((TIME - timeLeft) * 10) / 10}S`, W / 2, 82, C.ink, 1, 'center');
      if (best) text(ctx, `BEST ${best}S`, W / 2, 92, C.dim, 1, 'center');
      if (blink) text(ctx, 'SPACE TO PLAY AGAIN', W / 2, 120, C.mint, 1, 'center');
    } else if (state === 'lost') {
      shade();
      text(ctx, timeLeft <= 0 ? "TIME'S UP" : 'DOOMED', W / 2, 40, C.red, 5, 'center');
      text(ctx, `CODES ${chips.filter(c => c.got).length}/${CHIPS.length}`, W / 2, 82, C.ink, 1, 'center');
      if (blink) text(ctx, 'SPACE TO TRY AGAIN', W / 2, 112, C.mint, 1, 'center');
    }
    if (fade > 0) { ctx.fillStyle = `rgba(4,6,5,${Math.min(1, fade)})`; ctx.fillRect(0, 0, W, H); }
  }

  let raf = 0, last = 0, acc = 0, running = false;
  function frame(t) {
    if (!running) return;
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; acc += dt;
    while (acc >= 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    draw(); raf = requestAnimationFrame(frame);
  }

  function press(action, down) {
    if (action === 'jump') {
      if (down && !keys.jump) {
        if (state !== 'play') { reset(); setState('play'); fade = 0.8; return; }
        p.buffer = 0.12;
      }
      keys.jump = down;
    } else keys[action] = down;
  }

  return {
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); keys.left = keys.right = keys.jump = false; },
    press,
    toggleMute: () => sfx.toggle(),
    get muted() { return sfx.muted; },
  };
}
