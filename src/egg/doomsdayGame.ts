// @ts-nocheck — pixel game; drawn entirely in code (no image assets).
/* ------------------------------------------------------------------
   DOOMSDAY — a tiny pixel platformer hidden on the platform home screen.
   Four levels. Recover every code in each and reach the shelter before
   the clock runs out. Double jump, dash, springs, crumbling floors,
   lifts, drones, and on the last level a firestorm that chases you.
   256×144 canvas, integer-scaled.
------------------------------------------------------------------- */

export const VIEW = { w: 256, h: 144 };
const W = 256, H = 144, T = 8;
const ROWS = 18, GROUND = 15;

const C = {
  ink: '#eef6f1', mint: '#9ee6be', green: '#3fbf73', bright: '#6dffb0', deep: '#174a2f',
  red: '#e0483e', orange: '#ff8a3d', yellow: '#ffd36b', ember: '#ff5a2a',
  dim: '#5f8f74', hud: '#24302a', smoke: '#2a2f2c',
};

/* ── Themes ───────────────────────────────────────────────────────── */
const THEMES = [
  { sky: ['#060807', '#0b0f0d', '#1a0f0c'], sun: '#2b130f', city: [['#0b100e', '#1b2721'], ['#0f1512', '#2b4237'], ['#131b17', '#3f6352']], fill: '#111714', top: '#5f8f74', plat: '#18211c', platTop: '#9ee6be' },
  { sky: ['#05060c', '#0b0e19', '#1e1020'], sun: '#26142a', city: [['#0a0c16', '#1c2238'], ['#0e1120', '#2c3a5e'], ['#121628', '#4a5d8f']], fill: '#11131c', top: '#6d7fae', plat: '#191c2a', platTop: '#b7c6f0' },
  { sky: ['#0a0504', '#150806', '#3a1208'], sun: '#4a1a0c', city: [['#140806', '#2a1410'], ['#1a0b08', '#4a2216'], ['#200e0a', '#7a3a1e']], fill: '#170d0b', top: '#a0563a', plat: '#22120e', platTop: '#ffb08a' },
  { sky: ['#080406', '#14080c', '#40160a'], sun: '#5a1d0c', city: [['#12080b', '#2a1218'], ['#170a0e', '#45202a'], ['#1d0c10', '#6e3040']], fill: '#150b0e', top: '#9a5a6a', plat: '#20101a', platTop: '#f0b3c4' },
];

/* ── Levels (all coordinates in 8px tiles; ground top is row 15) ──────
   ground  [from, to]            solid floor
   lava    [from, to]            lava in a pit (burns, bounces you out)
   blocks  [x, y, w, h]          solid
   plats   [x, y, w]             one-way ledges
   crumble [x, y, w]             fall shortly after you land on them
   springs [x, y]                launch pads
   movers  [x, y, w, dx, dy, s]  lifts that travel dx/dy tiles over s seconds
   drones  [x, y, range]         patrol; stomp or dash through them
------------------------------------------------------------------- */
const LEVELS = [
  {
    name: 'THE OUTSKIRTS', tag: 'GET TO THE SHELTER', theme: 0, cols: 150, time: 80, meteors: [3, 1.9],
    start: 3, door: 142,
    ground: [[0, 24], [29, 50], [56, 78], [86, 110], [114, 149]],
    lava: [[51, 55], [79, 85]],
    blocks: [[62, 13, 2, 2]],
    plats: [[12, 11, 4], [18, 8, 3], [36, 11, 4], [42, 8, 4], [70, 11, 3], [81, 11, 3], [95, 11, 4], [101, 8, 3], [125, 11, 4]],
    codes: [[19, 7], [43, 7], [71, 10], [102, 7]],
    checks: [88],
    signs: [[3, 9, 'ARROWS MOVE  SPACE JUMPS'], [26, 5, 'PRESS JUMP AGAIN IN MID-AIR'], [79, 6, 'LAVA BURNS'], [116, 7, 'GET EVERY CODE']],
  },
  {
    name: 'THE FALLING CITY', tag: 'NOTHING HERE STAYS UP', theme: 1, cols: 170, time: 95, meteors: [2.3, 1.15],
    start: 3, door: 164,
    ground: [[0, 20], [34, 46], [60, 74], [92, 110], [124, 140], [150, 169]],
    lava: [[75, 91]],
    plats: [[50, 6, 4], [95, 9, 4], [113, 11, 2], [121, 11, 3], [158, 10, 4]],
    crumble: [[23, 13, 3], [28, 12, 3], [77, 11, 2], [82, 10, 2], [87, 11, 2]],
    springs: [[44, 14]],
    drones: [[63, 13, 8], [98, 13, 9], [128, 13, 10], [152, 13, 5]],
    codes: [[29, 11], [51, 5], [97, 8], [122, 10], [159, 9]],
    hearts: [[104, 14]],
    checks: [94],
    signs: [[3, 9, 'SHIFT OR X TO DASH'], [21, 8, "FLOORS WON'T WAIT"], [36, 9, 'SPRING'], [62, 9, 'STOMP DRONES']],
  },
  {
    name: 'THE REACTOR', tag: 'RIDE THE LIFTS', theme: 2, cols: 170, time: 110, meteors: [2.6, 1.5],
    start: 3, door: 164,
    ground: [[0, 16], [40, 48], [80, 90], [120, 130], [156, 169]],
    lava: [[17, 39], [49, 79], [91, 119], [131, 155]],
    plats: [[84, 11, 3]],
    crumble: [[113, 7, 3]],
    movers: [[18, 12, 3, 14, 0, 4.2], [51, 12, 3, 0, -5, 3.2], [58, 7, 3, 14, 0, 4.6], [93, 12, 3, 10, 0, 3.4], [108, 11, 3, 0, -5, 3], [133, 12, 3, 8, 0, 3.2], [146, 12, 3, 0, -5, 3]],
    drones: [[42, 13, 5], [123, 13, 6]],
    codes: [[26, 9], [64, 4], [85, 10], [109, 4], [147, 4]],
    hearts: [[46, 14]],
    checks: [82, 122],
    signs: [[2, 9, 'RIDE THE LIFTS']],
  },
  {
    name: 'GROUND ZERO', tag: "DON'T LOOK BACK", theme: 3, cols: 200, time: 120, meteors: [1.7, 0.65], wall: 29,
    start: 6, door: 194,
    ground: [[0, 18], [23, 40], [46, 58], [72, 86], [100, 118], [126, 140], [156, 170], [178, 199]],
    lava: [[19, 22], [59, 71], [87, 99], [141, 155]],
    blocks: [[52, 13, 2, 2]],
    plats: [[109, 10, 3], [144, 9, 3], [150, 11, 3]],
    crumble: [[61, 12, 3], [66, 11, 3]],
    springs: [[138, 14]],
    movers: [[89, 12, 3, 7, 0, 2.4]],
    drones: [[28, 13, 8], [104, 13, 8], [182, 13, 6]],
    codes: [[67, 9], [110, 9], [145, 7]],
    hearts: [[78, 14]],
    signs: [[8, 9, 'RUN']],
  },
];

function buildGrid(L) {
  const cols = L.cols, g = new Uint8Array(cols * ROWS);
  const set = (x, y, v) => { if (x >= 0 && x < cols && y >= 0 && y < ROWS) g[y * cols + x] = v; };
  for (const [a, b] of L.ground) for (let x = a; x <= b; x++) for (let y = GROUND; y < ROWS; y++) set(x, y, 1);
  for (const [a, b] of L.lava || []) for (let x = a; x <= b; x++) for (let y = GROUND + 1; y < ROWS; y++) set(x, y, 2);
  for (const [x, y, w, h] of L.blocks || []) for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) set(x + i, y + j, 1);
  for (const [x, y, w] of L.plats || []) for (let i = 0; i < w; i++) set(x + i, y, 3);
  for (const [x, y, w] of L.crumble || []) for (let i = 0; i < w; i++) set(x + i, y, 4);
  for (const [x, y] of L.springs || []) set(x, y, 5);
  return g;
}
const BLOCK = (t) => t === 1 || t === 2 || t === 4;
const ONEWAY = (t) => t === 3 || t === 5;

/* ── Helpers ──────────────────────────────────────────────────────── */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} },
};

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
  '<': '001010100010001', '>': '100010001010100', '+': '000010111010000', ',': '000000000010100',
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
  L: '#a7b4ad', l: '#5c6963', B: '#2b3430', E: '#ff3b30', e: '#ffb3a8', m: '#3d4843',
};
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
  dash: ['RRRRKAAAAAK.', 'RRrrKAhAAaK.', '.rrqKAAAAaK.', '...qKsGssK..', '....KaaaaK..'],
};
const LEGS = {
  idle: ['....LL.LL...', '....LL.LL...', '....Ll.Ll...', '...BBB.BBB..'],
  run0: ['....LL..LL..', '...LL....L..', '..Ll.....Ll.', '..BB......BB'],
  run1: ['.....LLL....', '.....LL.....', '....LlL.....', '....BBB.....'],
  run2: ['...LL..LL...', '...L....LL..', '..lL.....Ll.', '.BB.......BB'],
  run3: ['.....LL.....', '....LLL.....', '.....Ll.....', '.....BBB....'],
  jump: ['...LL..LL...', '..LL....LL..', '..Bl....lB..', '............'],
  fall: ['....LL.LL...', '...LL...LL..', '...BB...BB..', '............'],
  dash: ['..LL...LL...', '.LL.....LL..', '.Bl......lB.', '............'],
};
// 9×6 drone, eye looks right
const DRONE = ['.mmmmmmm.', 'mKaaaaaKm', 'KaaaaaEeK', 'KaaaaaEEK', '.KaaaaaK.', '..K...K..'];

function drawRows(ctx, rows, x, y, flip, w = 12, sy = 1, tint = null) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = PAL[row[i]]; if (!c) continue;
      ctx.fillStyle = tint || c;
      ctx.fillRect(flip ? x + w - 1 - i : x + i, Math.round(y + j * sy), 1, Math.ceil(sy));
    }
  });
}

/* ── Tiny synth ───────────────────────────────────────────────────── */
function synth() {
  let ac = null, muted = store.get('doomsday_muted') === '1';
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
  const seq = (notes, gap, dur = 0.16, type = 'square', vol = 0.05) => notes.forEach((f, i) => setTimeout(() => tone(f, f, dur, type, vol), i * gap));
  return {
    get muted() { return muted; },
    toggle() { muted = !muted; store.set('doomsday_muted', muted ? '1' : '0'); return muted; },
    jump: () => tone(280, 640, 0.12),
    air: () => tone(420, 980, 0.12, 'triangle', 0.06),
    dash: () => { noise(0.14, 0.06, 2600); tone(700, 180, 0.14, 'sawtooth', 0.025); },
    spring: () => tone(180, 1000, 0.28, 'triangle', 0.07),
    stomp: () => { tone(520, 110, 0.14, 'square', 0.05); noise(0.1, 0.05, 1200); },
    crumble: () => noise(0.25, 0.05, 380),
    creak: () => tone(140, 110, 0.08, 'sawtooth', 0.02),
    check: () => seq([660, 990], 70, 0.1),
    heart: () => seq([700, 880, 1050], 60, 0.1, 'triangle', 0.06),
    land: () => noise(0.05, 0.03, 500),
    chip: () => { tone(880, 880, 0.06); setTimeout(() => tone(1320, 1320, 0.1), 60); },
    hit: () => { noise(0.18, 0.09); tone(220, 80, 0.22, 'sawtooth', 0.04); },
    boom: () => noise(0.45, 0.07, 600),
    open: () => tone(180, 360, 0.5, 'triangle', 0.05),
    clear: () => seq([523, 659, 784, 1047], 110),
    win: () => seq([523, 659, 784, 1047, 784, 1047, 1319], 120, 0.2),
    lose: () => seq([392, 330, 262], 160, 0.2, 'triangle', 0.06),
  };
}

/* ── Static art (built once per theme) ────────────────────────────── */
function buildArt(th) {
  const [sky, sg] = mk(W, H);
  const grad = sg.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, th.sky[0]); grad.addColorStop(0.7, th.sky[1]); grad.addColorStop(1, th.sky[2]);
  sg.fillStyle = grad; sg.fillRect(0, 0, W, H);

  const [sun, su] = mk(48, 48);
  for (let y = -20; y <= 20; y++) { const w = Math.round(Math.sqrt(400 - y * y)); su.fillStyle = th.sun; su.fillRect(24 - w, 24 + y, w * 2, 1); }

  const city = (seed, h0, h1, w0, w1, base, [fill, lit], density) => {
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
  const far = city(7, 30, 66, 10, 24, 112, th.city[0], 0.06);
  const mid = city(19, 22, 50, 9, 20, 122, th.city[1], 0.08);
  const near = city(29, 14, 36, 8, 18, 130, th.city[2], 0.1);

  const tile = (fn) => { const [c, g] = mk(T, T); fn(g); return c; };
  const fill = tile((g) => { g.fillStyle = th.fill; g.fillRect(0, 0, 8, 8); });
  const top = tile((g) => { g.fillStyle = th.fill; g.fillRect(0, 0, 8, 8); g.fillStyle = th.top; g.fillRect(0, 0, 8, 1); });
  const plat = tile((g) => { g.fillStyle = th.plat; g.fillRect(0, 0, 8, 4); g.fillStyle = th.platTop; g.fillRect(0, 0, 8, 1); });
  const crumble = tile((g) => {
    g.fillStyle = '#2a2420'; g.fillRect(0, 0, 8, 6); g.fillStyle = '#8a7660'; g.fillRect(0, 0, 8, 1);
    g.fillStyle = '#120e0c'; g.fillRect(3, 1, 1, 3); g.fillRect(4, 3, 1, 2); g.fillRect(6, 2, 1, 2); g.fillRect(1, 4, 1, 2);
  });
  return { th, sky, sun, far, mid, near, fill, top, plat, crumble };
}

/* ── Game ─────────────────────────────────────────────────────────── */
export function createGame(canvas, { onState } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  const sfx = synth();
  const arts = [];
  const keys = { left: false, right: false, jump: false, dash: false };
  let unlocked = Math.max(0, Math.min(LEVELS.length - 1, Number(store.get('doomsday_unlocked')) || 0));
  const bests = LEVELS.map((_, i) => Number(store.get(`doomsday_best_${i}`)) || null);
  let sel = unlocked;

  let state, li, L, COLS, grid, art, p, cam, chips, hearts, checks, movers, drones, crumbles, springT, lavaGlow;
  let meteors, parts, rings, ghosts, pops, shake, timeLeft, spawnT, hint, msgT, flashT, doorOpen, fade, levelT, wallX, banner;
  let respawn, lostReason = '', lastTime = 0, newBest = false, run = { fromStart: false, times: [] };
  let elapsed = 0;

  const tileAt = (px, py) => {
    const tx = Math.floor(px / T), ty = Math.floor(py / T);
    if (tx < 0 || tx >= COLS) return 1;
    if (ty < 0 || ty >= ROWS) return 0;
    return grid[ty * COLS + tx];
  };
  const groundYBelow = (px) => { for (let ty = 0; ty < ROWS; ty++) if (tileAt(px, ty * T + 1)) return ty * T; return null; };

  function loadLevel(i) {
    li = i; L = LEVELS[i]; COLS = L.cols; grid = buildGrid(L);
    art = arts[L.theme] ??= buildArt(THEMES[L.theme]);
    const sx = L.start * T, sy = GROUND * T - 15;
    p = { x: sx, y: sy, w: 6, h: 15, vx: 0, vy: 0, face: 1, ground: true, coyote: 0, buffer: 0, inv: 0, hearts: 3, anim: 0, squash: 0,
      safe: { x: sx, y: sy }, cut: false, air: 1, canDash: true, dashT: 0, dashCd: 0, dashDir: 1, dashReq: false, airReq: false, ride: null, ghostT: 0 };
    respawn = { x: sx, y: sy };
    cam = Math.max(0, sx - 104);
    chips = L.codes.map(([x, y]) => ({ x: x * T, y: y * T, got: false, t: Math.random() * 6 }));
    hearts = (L.hearts || []).map(([x, y]) => ({ x: x * T, y: y * T, got: false, t: Math.random() * 6 }));
    checks = (L.checks || []).map((x) => ({ x: x * T, on: false, t: 0 }));
    movers = (L.movers || []).map(([x, y, w, dx, dy, per]) => ({ ax: x * T, ay: y * T, bx: (x + dx) * T, by: (y + dy) * T, w: w * T, per, x: x * T, y: y * T, px: x * T, py: y * T }));
    drones = (L.drones || []).map(([x, y, r]) => ({ x0: x * T, x1: (x + r) * T, x: x * T + Math.random() * r * T, y: y * T, vx: 24, alive: true, t: Math.random() * 6 }));
    lavaGlow = [];
    for (const [a, b] of L.lava || []) for (let x = a * T + 6; x < (b + 1) * T; x += 14) lavaGlow.push(x);
    crumbles = new Map(); springT = new Map();
    meteors = []; parts = []; rings = []; ghosts = []; pops = [];
    shake = 0; timeLeft = L.time; spawnT = L.meteors ? L.meteors[0] + 1.5 : Infinity; hint = ''; msgT = 0; flashT = 0; doorOpen = 0;
    levelT = 0; wallX = L.wall ? -70 : null; banner = 2.4; fade = 1;
  }
  function setState(s) { state = s; onState?.(s); fade = Math.max(fade, 0.6); }
  function begin(i) {
    if (i === 0) run = { fromStart: true, times: [] };
    loadLevel(i); setState('play'); fade = 0.9;
  }
  loadLevel(sel); setState('title');

  function say(s, t = 1.6) { hint = s; msgT = t; }
  function pop(x, y, s, c = C.mint) { pops.push({ x, y, s, c, t: 0 }); }
  function lose(reason) { if (state !== 'play') return; lostReason = reason; setState('lost'); sfx.lose(); }

  function die() {
    if (L.wall) { lose('DOOMED'); return; }
    timeLeft -= 10;
    if (timeLeft <= 0) { timeLeft = 0; lose("TIME'S UP"); return; }
    burst(p.x + 3, p.y + 8, 22, [C.red, C.orange, C.ink], 90, 0.8);
    p.x = respawn.x; p.y = respawn.y; p.vx = p.vy = 0; p.hearts = 3; p.inv = 1.6; p.dashT = 0; p.ride = null;
    fade = 0.7; say('-10 SECONDS', 1.8);
  }
  function hurt(force = false) {
    if ((p.inv > 0 && !force) || state !== 'play') return false;
    p.hearts--; p.inv = 1.3; flashT = 0.14; shake = 0.3; sfx.hit();
    if (p.hearts <= 0) die();
    return true;
  }
  function burst(x, y, n, colors, speed = 60, life = 0.6, g = 300) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, t: life * (0.5 + Math.random()), life, c: colors[i % colors.length], g, size: 1 });
    }
  }
  function dust(x, y, n = 5, c = '#4b5a52') {
    for (let i = 0; i < n; i++) parts.push({ x: x + Math.random() * 6 - 3, y, vx: (Math.random() - 0.5) * 50, vy: -Math.random() * 25, t: 0.3 + Math.random() * 0.2, life: 0.5, c, g: 60, size: 1 });
  }

  function land(t, fx, fy) {
    const idx = Math.floor(fy / T) * COLS + Math.floor(fx / T);
    if (t === 2) { hurt(); p.vy = -250; p.ground = false; burst(p.x + 3, p.y + p.h, 10, [C.orange, C.yellow, C.red], 60); }
    else if (t === 5) {
      p.vy = -400; p.ground = false; p.air = 1; p.canDash = true; p.cut = true; p.squash = -0.35;
      springT.set(idx, 0.25); sfx.spring(); rings.push({ x: p.x + 3, y: p.y + p.h, t: 0, life: 0.35, r: 16, c: C.yellow });
    } else if (t === 4 && !crumbles.has(idx)) { crumbles.set(idx, { t: 0.42, gone: 0 }); sfx.creak(); }
  }

  function move(dx, dy) {
    p.x += dx;
    for (const [ox, oy] of [[0, 1], [p.w - 1, 1], [0, p.h - 1], [p.w - 1, p.h - 1], [0, p.h >> 1], [p.w - 1, p.h >> 1]]) {
      if (BLOCK(tileAt(p.x + ox, p.y + oy))) {
        if (dx > 0) p.x = Math.floor((p.x + ox) / T) * T - p.w; else if (dx < 0) p.x = Math.floor((p.x + ox) / T) * T + T;
        p.vx = 0; break;
      }
    }
    const prevBottom = p.y + p.h;
    p.y += dy; p.ground = false;
    if (dy > 0) {
      for (const ox of [0, p.w - 1]) {
        const fx = p.x + ox, fy = p.y + p.h - 0.01, t = tileAt(fx, fy);
        if (!t) continue;
        const top = Math.floor(fy / T) * T;
        if (BLOCK(t) || (ONEWAY(t) && prevBottom <= top + 0.5)) { p.y = top - p.h; p.ground = true; p.vy = 0; land(t, fx, fy); return; }
      }
    } else if (dy < 0) {
      for (const ox of [0, p.w - 1]) if (BLOCK(tileAt(p.x + ox, p.y))) { p.y = Math.floor(p.y / T) * T + T; p.vy = 0; break; }
    }
  }

  function stepParticles(dt) {
    for (const q of parts) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt; }
    parts = parts.filter(q => q.t > 0);
    for (const r of rings) r.t += dt;
    rings = rings.filter(r => r.t < r.life);
    for (const g of ghosts) g.t -= dt;
    ghosts = ghosts.filter(g => g.t > 0);
    for (const q of pops) q.t += dt;
    pops = pops.filter(q => q.t < 0.9);
  }

  function finishLevel() {
    const t = Math.round((L.time - timeLeft) * 10) / 10;
    lastTime = t; newBest = !bests[li] || t < bests[li];
    if (newBest) { bests[li] = t; store.set(`doomsday_best_${li}`, t); }
    run.times[li] = t;
    if (li + 1 < LEVELS.length && unlocked < li + 1) { unlocked = li + 1; store.set('doomsday_unlocked', unlocked); }
    sel = Math.min(li + 1, LEVELS.length - 1);
    if (li === LEVELS.length - 1) { setState('won'); sfx.win(); } else { setState('clear'); sfx.clear(); }
  }

  function step(dt) {
    elapsed += dt; fade = Math.max(0, fade - dt * 2.5);
    if (state !== 'play') { stepParticles(dt); return; }
    levelT += dt; banner -= dt;

    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; lose("TIME'S UP"); return; }

    // lifts move first and carry whoever stands on them
    for (const m of movers) {
      m.px = m.x; m.py = m.y;
      const k = (1 - Math.cos((levelT * 2 * Math.PI) / m.per)) / 2;
      m.x = m.ax + (m.bx - m.ax) * k; m.y = m.ay + (m.by - m.ay) * k;
    }
    if (p.ride) { p.x += p.ride.x - p.ride.px; p.y += p.ride.y - p.ride.py; }

    // input
    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    p.dashCd -= dt;
    if (p.dashReq && p.canDash && p.dashCd <= 0) {
      p.dashT = 0.16; p.dashCd = 0.4; p.dashDir = dir || p.face; p.face = p.dashDir; p.canDash = false; p.ride = null;
      sfx.dash(); shake = Math.max(shake, 0.08); rings.push({ x: p.x + 3, y: p.y + 8, t: 0, life: 0.25, r: 10, c: C.mint });
    }
    p.dashReq = false;

    if (p.dashT > 0) {
      p.dashT -= dt; p.vx = p.dashDir * 230; p.vy = 0;
      p.ghostT -= dt;
      if (p.ghostT <= 0) { ghosts.push({ x: p.x, y: p.y, flip: p.dashDir < 0, t: 0.22 }); p.ghostT = 0.028; }
    } else {
      if (dir) { p.vx += dir * 640 * dt; p.face = dir; } else { const f = 780 * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
      if (Math.abs(p.vx) > 84) p.vx = Math.sign(p.vx) * Math.max(84, Math.abs(p.vx) - 900 * dt);
      p.coyote = p.ground ? 0.09 : p.coyote - dt;
      p.buffer -= dt;
      if (p.buffer > 0 && p.coyote > 0) {
        p.vy = -262; p.coyote = 0; p.buffer = 0; p.cut = false; p.ride = null; sfx.jump(); p.squash = -0.2; dust(p.x + 3, p.y + p.h, 4);
      } else if (p.airReq && p.coyote <= 0 && p.air > 0) {
        p.air--; p.vy = -235; p.buffer = 0; p.cut = false; sfx.air(); p.squash = -0.25;
        rings.push({ x: p.x + 3, y: p.y + p.h, t: 0, life: 0.3, r: 9, c: C.bright });
        burst(p.x + 3, p.y + p.h, 6, [C.mint, C.bright], 30, 0.35, 0);
      }
      if (!keys.jump && p.vy < -90 && !p.cut) { p.vy *= 0.5; p.cut = true; }
      p.vy = Math.min(290, p.vy + 800 * dt);
    }
    p.airReq = false;

    const wasGround = p.ground, fallV = p.vy, beforeBottom = p.y + p.h;
    move(p.vx * dt, p.vy * dt);

    // landing on lifts
    p.ride = null;
    if (!p.ground && p.vy >= 0) {
      for (const m of movers) {
        if (p.x + p.w > m.x + 1 && p.x < m.x + m.w - 1 && beforeBottom <= m.y + 3 && p.y + p.h >= m.y) {
          p.y = m.y - p.h; p.vy = 0; p.ground = true; p.ride = m; break;
        }
      }
    }
    if (p.ground) { p.air = 1; if (p.dashT <= 0) p.canDash = true; }
    if (!wasGround && p.ground) { p.squash = Math.min(0.35, fallV / 700); if (fallV > 160) { sfx.land(); dust(p.x + 3, p.y + p.h, 5); } }
    p.squash *= Math.pow(0.0005, dt);
    const under = tileAt(p.x + 3, p.y + p.h + 1);
    if (p.ground && !p.ride && (under === 1 || under === 3)) p.safe = { x: p.x, y: p.y };
    p.inv = Math.max(0, p.inv - dt);
    p.anim += Math.abs(p.vx) * dt * 0.11;

    if (p.y > ROWS * T + 30) {
      hurt(true);
      if (state === 'play' && p.y > ROWS * T) { p.x = p.safe.x; p.y = p.safe.y - 2; p.vx = p.vy = 0; p.dashT = 0; }
    }

    // crumbling floors
    for (const [idx, c] of crumbles) {
      if (c.gone > 0) {
        c.gone -= dt;
        if (c.gone <= 0) {
          const tx = idx % COLS, ty = (idx / COLS) | 0;
          if (p.x < tx * T + T && p.x + p.w > tx * T && p.y < ty * T + T && p.y + p.h > ty * T) c.gone = 0.3;
          else { grid[idx] = 4; crumbles.delete(idx); }
        }
        continue;
      }
      c.t -= dt;
      if (c.t <= 0) {
        grid[idx] = 0; c.gone = 4.5; sfx.crumble();
        const tx = (idx % COLS) * T, ty = ((idx / COLS) | 0) * T;
        burst(tx + 4, ty + 3, 8, ['#2a2420', '#8a7660', '#4a3e34'], 40, 0.8, 420);
      }
    }
    for (const [k, v] of springT) { if (v - dt <= 0) springT.delete(k); else springT.set(k, v - dt); }

    // drones
    for (const d of drones) {
      if (!d.alive) continue;
      d.t += dt; d.x += d.vx * dt;
      if (d.x < d.x0) { d.x = d.x0; d.vx = Math.abs(d.vx); }
      if (d.x > d.x1) { d.x = d.x1; d.vx = -Math.abs(d.vx); }
      const dy = d.y + Math.round(Math.sin(d.t * 4) * 1.5);
      if (p.x < d.x + 9 && p.x + p.w > d.x && p.y < dy + 6 && p.y + p.h > dy) {
        const fromAbove = p.vy > 20 && p.y + p.h - p.vy * dt * 2 <= dy + 3;
        if (fromAbove || p.dashT > 0) {
          d.alive = false; sfx.stomp(); shake = Math.max(shake, 0.15);
          burst(d.x + 4, dy + 3, 18, [C.red, '#93a19a', C.yellow, '#3d4843'], 80, 0.7);
          rings.push({ x: d.x + 4, y: dy + 3, t: 0, life: 0.3, r: 14, c: C.orange });
          if (fromAbove) { p.vy = keys.jump ? -290 : -210; p.cut = !keys.jump; p.air = 1; p.canDash = true; }
          pop(d.x + 4, dy - 4, 'POW', C.yellow);
        } else if (hurt()) { p.vx = Math.sign(p.x + 3 - (d.x + 4) || 1) * 120; p.vy = -150; }
      }
    }

    // pickups
    for (const c of chips) if (!c.got && p.x < c.x + 7 && p.x + p.w > c.x && p.y < c.y + 7 && p.y + p.h > c.y) {
      c.got = true; sfx.chip(); burst(c.x + 3, c.y + 3, 16, [C.green, C.mint, C.ink, C.bright], 60, 0.7, 120);
      rings.push({ x: c.x + 3, y: c.y + 3, t: 0, life: 0.35, r: 14, c: C.mint });
      const n = chips.filter(k => k.got).length;
      pop(c.x + 3, c.y - 4, n === chips.length ? 'ALL CODES' : `${n}/${chips.length}`);
      if (n === chips.length) { sfx.open(); say('SHELTER OPEN', 1.4); }
    }
    for (const h of hearts) if (!h.got && p.x < h.x + 7 && p.x + p.w > h.x && p.y < h.y + 7 && p.y + p.h > h.y) {
      h.got = true; p.hearts = Math.min(3, p.hearts + 1); sfx.heart(); burst(h.x + 3, h.y + 3, 12, [C.red, '#ff9a8a', C.ink], 50, 0.6, 100); pop(h.x + 3, h.y - 4, '+1', '#ff9a8a');
    }
    for (const c of checks) if (!c.on && p.x + p.w > c.x + 2 && p.ground) {
      c.on = true; respawn = { x: c.x, y: GROUND * T - 15 }; sfx.check(); say('CHECKPOINT', 1.2);
      burst(c.x + 3, GROUND * T - 14, 14, [C.green, C.bright, C.ink], 50, 0.6, 80);
    }
    for (const c of checks) c.t += dt;

    const got = chips.filter(c => c.got).length;
    if (got === chips.length) doorOpen = Math.min(1, doorOpen + dt * 1.2);
    const dx = L.door * T;
    if (p.x + p.w > dx + 2 && p.x < dx + 14) {
      if (doorOpen >= 1) { finishLevel(); return; }
      else if (msgT <= 0 && got < chips.length) say(`FIND ALL ${chips.length} CODES`);
    }
    msgT -= dt;

    // meteors
    if (L.meteors) {
      spawnT -= dt;
      if (spawnT <= 0) {
        const [s0, s1] = L.meteors, k = Math.min(1, levelT / (L.time * 0.7));
        spawnT = s0 - (s0 - s1) * k + Math.random() * 0.4;
        const x = Math.max(8, Math.min(COLS * T - 8, p.x + (Math.random() * 150 - 40) + p.vx * 0.6));
        const gy = groundYBelow(x);
        if (gy !== null) meteors.push({ x, gy, y: -14, vy: 0, warn: 0.85, phase: 'warn', drift: (Math.random() - 0.5) * 30 });
      }
    }
    for (const m of meteors) {
      if (m.phase === 'warn') { m.warn -= dt; if (m.warn <= 0) { m.phase = 'fall'; m.vy = 170; m.x -= m.drift * 0.5; } continue; }
      m.vy += 280 * dt; m.y += m.vy * dt; m.x += m.drift * dt * 0.5;
      parts.push({ x: m.x + (Math.random() * 3 - 1.5), y: m.y - 3, vx: (Math.random() - 0.5) * 8, vy: -12, t: 0.35, life: 0.35, c: Math.random() < 0.4 ? C.yellow : Math.random() < 0.6 ? C.orange : C.red, g: 0, size: 1, ember: true });
      if (m.y >= m.gy - 2) {
        m.phase = 'done'; shake = Math.max(shake, 0.22); sfx.boom();
        burst(m.x, m.gy - 1, 18, [C.yellow, C.orange, C.red, '#4b6255'], 80, 0.6);
        burst(m.x, m.gy - 1, 6, ['#5d6b63', '#3a4640'], 55, 0.9, 380);
        rings.push({ x: m.x, y: m.gy - 1, t: 0, life: 0.4, r: 22, c: C.orange, flash: true });
        if (Math.abs(p.x + 3 - m.x) < 13 && Math.abs(p.y + p.h - m.gy) < 20) { if (hurt()) { p.vy = -180; p.vx = Math.sign(p.x + 3 - m.x || 1) * 100; } }
      }
    }
    meteors = meteors.filter(m => m.phase !== 'done');

    // the firestorm (last level)
    if (wallX !== null) {
      if (levelT > 1.5) wallX += (L.wall + levelT * 0.1) * dt;
      if (Math.random() < 0.5) parts.push({ x: wallX + Math.random() * 4, y: Math.random() * H, vx: 20 + Math.random() * 30, vy: -10 - Math.random() * 20, t: 0.6, life: 0.6, c: Math.random() < 0.5 ? C.orange : C.yellow, g: 0, size: 1, ember: true });
      if (p.x < wallX + 2) { burst(p.x + 3, p.y + 8, 30, [C.red, C.orange, C.yellow], 100, 0.9); lose('CONSUMED'); }
    }

    stepParticles(dt);
    shake = Math.max(0, shake - dt); flashT = Math.max(0, flashT - dt);
    for (const c of chips) c.t += dt;
    for (const h of hearts) h.t += dt;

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
    const dashing = p.dashT > 0;
    const run = Math.abs(p.vx) > 8 && p.ground;
    const legs = dashing ? LEGS.dash : !p.ground ? (p.vy < 0 ? LEGS.jump : LEGS.fall) : run ? LEGS[`run${Math.floor(p.anim) % 4}`] : LEGS.idle;
    const body = dashing ? BODY.dash : !p.ground ? BODY.air : run ? BODY[`run${Math.floor(p.anim) % 2}`] : BODY.idle;
    const sq = p.squash, sy = 1 - sq * 0.6;
    const breathe = !run && p.ground && !dashing ? Math.round((Math.sin(elapsed * 3) + 1) / 2) : 0;
    const top = y + (15 - 15 * sy) + breathe;
    glow(x + (flip ? 5 : 7), top + 4, 6, C.green, 0.3);
    drawRows(ctx, [...HEAD, ...body], x, top, flip, 12, sy);
    drawRows(ctx, legs, x, y + 11 * sy + (15 - 15 * sy), flip, 12, sy);
  }
  const panel = (x, y, w, h) => { ctx.fillStyle = 'rgba(5,7,6,.72)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = C.hud; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h); };
  const heart = (hx, hy, on) => {
    ctx.fillStyle = on ? C.red : '#2a1a18'; ctx.fillRect(hx, hy + 1, 7, 2); ctx.fillRect(hx + 1, hy, 2, 1); ctx.fillRect(hx + 4, hy, 2, 1); ctx.fillRect(hx + 1, hy + 3, 5, 1); ctx.fillRect(hx + 2, hy + 4, 3, 1); ctx.fillRect(hx + 3, hy + 5, 1, 1);
    if (on) { ctx.fillStyle = '#ff9a8a'; ctx.fillRect(hx + 1, hy + 1, 1, 1); }
  };

  function drawWorld() {
    const th = art.th, ox = Math.round(cam);
    ctx.translate(-ox, 0);
    const t0 = Math.max(0, Math.floor(ox / T) - 1), t1 = Math.min(COLS, t0 + W / T + 3);

    // lift tracks (behind everything)
    ctx.fillStyle = hexA(th.platTop, 0.18);
    for (const m of movers) {
      const n = Math.max(Math.abs(m.bx - m.ax), Math.abs(m.by - m.ay)) / 4;
      for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(m.ax + (m.bx - m.ax) * (i / n) + m.w / 2), Math.round(m.ay + (m.by - m.ay) * (i / n) + 2), 1, 1);
    }

    for (let ty = 0; ty < ROWS; ty++) for (let tx = t0; tx < t1; tx++) {
      const idx = ty * COLS + tx, v = grid[idx]; if (!v) continue;
      const x = tx * T, y = ty * T, exposed = ty === 0 || !grid[idx - COLS];
      if (v === 1) ctx.drawImage(exposed ? art.top : art.fill, x, y);
      else if (v === 3) ctx.drawImage(art.plat, x, y);
      else if (v === 4) { const c = crumbles.get(idx); const j = c && c.t > 0 ? Math.round((Math.random() - 0.5) * 2) : 0; ctx.drawImage(art.crumble, x + j, y + (c && c.t < 0.2 ? 1 : 0)); }
      else if (v === 2) {
        ctx.fillStyle = exposed ? '#4a1208' : '#2a0906'; ctx.fillRect(x, y, 8, 8);
        if (exposed) for (let i = 0; i < 8; i++) {
          const k = Math.sin(elapsed * 5 + (x + i) * 0.7) * 0.5 + 0.5;
          ctx.fillStyle = k > 0.75 ? C.yellow : k > 0.35 ? C.orange : C.red; ctx.fillRect(x + i, y + (k > 0.6 ? 0 : 1), 1, 1);
          if ((x + i) % 3 === 0) { ctx.fillStyle = '#7a1e10'; ctx.fillRect(x + i, y + 3, 1, 1); }
        }
      } else if (v === 5) {
        const c = springT.has(idx), top = y + (c ? 5 : 2);
        ctx.fillStyle = '#2a3630'; ctx.fillRect(x, y + 7, 8, 1);
        ctx.fillStyle = '#c49a2a'; for (let yy = top + 2; yy < y + 7; yy += 2) ctx.fillRect(x + 2, yy, 4, 1);
        ctx.fillStyle = C.yellow; ctx.fillRect(x, top, 8, 1); ctx.fillStyle = C.orange; ctx.fillRect(x, top + 1, 8, 1);
        glow(x + 4, top, 6, C.yellow, 0.3 + Math.sin(elapsed * 6) * 0.1);
      }
    }
    for (const gx of lavaGlow) if (gx > ox - 20 && gx < ox + W + 20) glow(gx, (GROUND + 1) * T + 1, 11 + Math.round(Math.sin(elapsed * 3 + gx) * 2), C.ember, 0.45, 1.8);

    // signs
    for (const [x, y, s] of L.signs || []) if (x * T < ox + W && x * T + s.length * 4 > ox) text(ctx, s, x * T, y * T, hexA(th.platTop, 0.55));

    // checkpoints
    for (const c of checks) {
      const x = c.x + 2, y = GROUND * T;
      ctx.fillStyle = '#7a8c82'; ctx.fillRect(x, y - 18, 1, 18);
      const col = c.on ? C.bright : C.red, wave = Math.round(Math.sin(elapsed * 6 + c.x) * 1);
      ctx.fillStyle = col; ctx.fillRect(x + 1, y - 18, 5, 2); ctx.fillRect(x + 1, y - 16 + wave * 0, 4 + wave, 2);
      glow(x + 3, y - 16, 7, col, c.on ? 0.5 : 0.3);
    }

    // shelter door
    const dx = L.door * T, dy = GROUND * T - 32, open = doorOpen;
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

    // lifts
    for (const m of movers) {
      const mx = Math.round(m.x), my = Math.round(m.y);
      ctx.fillStyle = th.plat; ctx.fillRect(mx, my, m.w, 4);
      ctx.fillStyle = th.platTop; ctx.fillRect(mx, my, m.w, 1);
      ctx.fillStyle = '#05070a'; ctx.fillRect(mx + 2, my + 4, m.w - 4, 1);
      const on = Math.floor(elapsed * 3) % 2 === 0;
      ctx.fillStyle = on ? C.yellow : '#7a5a1a'; ctx.fillRect(mx + 1, my + 2, 1, 1); ctx.fillRect(mx + m.w - 2, my + 2, 1, 1);
      glow(mx + m.w / 2, my + 5, 9, C.yellow, 0.18);
    }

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
    for (const h of hearts) if (!h.got) {
      const y = h.y + Math.round(Math.sin(h.t * 3) * 1.5);
      glow(h.x + 3, y + 3, 9, C.red, 0.4); heart(h.x, y, true);
    }

    // drones
    for (const d of drones) if (d.alive) {
      const x = Math.round(d.x), y = d.y + Math.round(Math.sin(d.t * 4) * 1.5), look = p.x + 3 < x + 4;
      glow(x + (look ? 2 : 6), y + 3, 7, C.red, 0.35);
      drawRows(ctx, DRONE, x, y, look, 9);
      ctx.fillStyle = '#93a19a';
      const r = Math.floor(d.t * 20) % 2;
      ctx.fillRect(x + (r ? 0 : 2), y - 1, r ? 3 : 1, 1); ctx.fillRect(x + (r ? 6 : 6), y - 1, r ? 3 : 1, 1);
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

    for (const r of rings) {
      const k = r.t / r.life, rad = Math.round(4 + r.r * k);
      if (r.flash && k < 0.4) glow(r.x, r.y, 30, C.yellow, 0.6 * (1 - k / 0.4), 2);
      ctx.fillStyle = r.c;
      for (let a = 0; a < 40; a++) { const an = (a / 40) * Math.PI * 2; if (bayer(a, 1) < 1 - k) ctx.fillRect(Math.round(r.x + Math.cos(an) * rad), Math.round(r.y + Math.sin(an) * rad * 0.55), 1, 1); }
    }
    for (const q of parts) { const k = q.t / q.life; ctx.fillStyle = q.ember && k < 0.4 ? C.red : q.c; ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size); }

    // dash afterimages
    for (const g of ghosts) {
      ctx.globalAlpha = (g.t / 0.22) * 0.5;
      drawRows(ctx, [...HEAD, ...BODY.dash, ...LEGS.dash], Math.round(g.x) - 3, Math.round(g.y), g.flip, 12, 1, C.bright);
    }
    ctx.globalAlpha = 1;

    if (state !== 'title' && !(p.inv > 0 && Math.floor(p.inv * 14) % 2)) drawHero(Math.round(p.x) - 3, Math.round(p.y), p.face < 0);

    for (const q of pops) { const k = q.t / 0.9; if (k < 0.75 || Math.floor(q.t * 20) % 2) text(ctx, q.s, Math.round(q.x), Math.round(q.y - k * 12), q.c, 1, 'center', '#05070a'); }

    // the firestorm
    if (wallX !== null && wallX > ox - 30) {
      for (let y = 0; y < H; y += 2) {
        const e = Math.round(wallX + Math.sin(y * 0.25 + elapsed * 7) * 3 + Math.sin(y * 0.11 - elapsed * 4) * 4);
        ctx.fillStyle = '#140405'; ctx.fillRect(ox - 2, y, e - ox + 2, 2);
        ctx.fillStyle = '#5a0f0a'; ctx.fillRect(e - 4, y, 3, 2);
        ctx.fillStyle = C.red; ctx.fillRect(e - 1, y, 1, 2);
        ctx.fillStyle = (y + Math.floor(elapsed * 20)) % 6 < 3 ? C.orange : C.yellow; ctx.fillRect(e, y, 1, 2);
      }
      for (let y = 8; y < H; y += 18) glow(wallX, y, 16, C.ember, 0.4, 1.6);
    }
    ctx.translate(ox, 0);
  }

  function draw() {
    const sx = shake > 0 ? Math.round((Math.random() - 0.5) * 5) : 0, sy = shake > 0 ? Math.round((Math.random() - 0.5) * 4) : 0;
    ctx.drawImage(art.sky, 0, 0);
    ctx.drawImage(art.sun, Math.round(170 - cam * 0.03), 70);
    ctx.save(); ctx.translate(sx, sy);
    layer(art.far, 0.12); layer(art.mid, 0.25); layer(art.near, 0.45);
    drawWorld();
    ctx.restore();
    if (flashT > 0) { ctx.fillStyle = `rgba(224,72,62,${(flashT / 0.14) * 0.22})`; ctx.fillRect(0, 0, W, H); }

    // HUD
    if (state === 'play') {
      const got = chips.filter(c => c.got).length;
      panel(6, 6, 84, 22);
      text(ctx, `L${li + 1}`, 11, 10, C.dim);
      ctx.fillStyle = C.green; ctx.fillRect(22, 10, 5, 5); ctx.fillStyle = C.bright; ctx.fillRect(24, 12, 1, 1);
      text(ctx, `${got}/${chips.length}`, 31, 10, got === chips.length ? C.bright : C.mint);
      for (let i = 0; i < 3; i++) heart(11 + i * 9, 18, i < p.hearts);
      // dash pip
      const ready = p.canDash && p.dashCd <= 0;
      ctx.fillStyle = ready ? C.mint : '#24302a'; ctx.fillRect(44, 19, 2, 4); ctx.fillRect(47, 19, 2, 4); ctx.fillRect(50, 20, 2, 2);
      text(ctx, 'DASH', 55, 19, ready ? C.dim : '#24302a');

      const s = Math.ceil(timeLeft), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const low = timeLeft < 20;
      panel(W - 72, 6, 66, 24);
      if (!low || Math.floor(elapsed * 4) % 2 === 0) text(ctx, clock, W - 12, 10, low ? C.red : C.ink, 2, 'right', '#05070a');
      text(ctx, 'DOOMSDAY CLOCK', W - 12, 22, low ? C.red : C.dim, 1, 'right');
      if (msgT > 0) { const w = hint.length * 4 + 12; panel(W / 2 - w / 2, 38, w, 13); text(ctx, hint, W / 2, 42, C.orange, 1, 'center'); }
      if (wallX !== null) {
        const gap = p.x - wallX;
        if (gap < 140) { const a = (1 - gap / 140) * (0.5 + Math.sin(elapsed * 10) * 0.2); ctx.fillStyle = hexA(C.red, a); ctx.fillRect(0, 0, 3, H); ctx.fillStyle = hexA(C.red, a * 0.4); ctx.fillRect(3, 0, 3, H); }
      }
      if (banner > 0) {
        ctx.globalAlpha = Math.min(1, banner / 0.5);
        text(ctx, `LEVEL ${li + 1}`, W / 2, 56, C.dim, 1, 'center', '#05070a');
        text(ctx, L.name, W / 2, 64, C.ink, 2, 'center', '#05070a');
        text(ctx, L.tag, W / 2, 78, C.mint, 1, 'center', '#05070a');
        ctx.globalAlpha = 1;
      }
    }

    const blink = Math.floor(elapsed * 2) % 2 === 0;
    const shade = () => { ctx.fillStyle = 'rgba(4,6,5,.76)'; ctx.fillRect(0, 0, W, H); };
    if (state === 'title') {
      shade();
      text(ctx, 'DOOMSDAY', W / 2, 16, C.ink, 5, 'center');
      ctx.fillStyle = C.green; ctx.fillRect(W / 2 - 40, 46, 80, 1);
      const S = LEVELS[sel];
      text(ctx, `LEVEL ${sel + 1} OF ${LEVELS.length}`, W / 2, 54, C.dim, 1, 'center');
      text(ctx, S.name, W / 2, 63, C.ink, 2, 'center');
      if (sel > 0) text(ctx, '<', W / 2 - 92, 66, blink ? C.mint : C.dim, 1, 'center');
      if (sel < unlocked) text(ctx, '>', W / 2 + 92, 66, blink ? C.mint : C.dim, 1, 'center');
      text(ctx, bests[sel] ? `BEST ${bests[sel]}S` : S.tag, W / 2, 77, C.mint, 1, 'center');
      text(ctx, 'ARROWS MOVE  SPACE JUMP X2  SHIFT DASH', W / 2, 92, C.dim, 1, 'center');
      if (blink) text(ctx, 'PRESS SPACE TO START', W / 2, 106, C.bright, 1, 'center');
      if (unlocked > 0) text(ctx, '< > PICK A LEVEL', W / 2, 116, C.dim, 1, 'center');
      p.vx = 60; p.ground = true; p.anim = elapsed * 9; p.squash = 0; p.dashT = 0;
      drawHero(W / 2 - 6, 125, false);
      p.vx = 0;
    } else if (state === 'clear') {
      shade();
      text(ctx, `LEVEL ${li + 1}`, W / 2, 26, C.dim, 1, 'center');
      text(ctx, 'CLEARED', W / 2, 36, C.bright, 4, 'center');
      text(ctx, `SAFE IN ${lastTime}S`, W / 2, 66, C.ink, 1, 'center');
      text(ctx, newBest ? (blink ? 'NEW BEST' : '') : `BEST ${bests[li]}S`, W / 2, 76, newBest ? C.yellow : C.dim, 1, 'center');
      text(ctx, `NEXT: ${LEVELS[li + 1].name}`, W / 2, 94, C.mint, 1, 'center');
      if (blink) text(ctx, 'SPACE TO CONTINUE', W / 2, 112, C.bright, 1, 'center');
    } else if (state === 'won') {
      shade();
      text(ctx, 'AVERTED', W / 2, 24, C.bright, 5, 'center');
      text(ctx, 'ALL FOUR LEVELS CLEARED', W / 2, 62, C.ink, 1, 'center');
      const all = run.fromStart && LEVELS.every((_, i) => run.times[i]);
      if (all) text(ctx, `TOTAL ${Math.round(run.times.reduce((a, b) => a + b, 0) * 10) / 10}S`, W / 2, 74, C.yellow, 1, 'center');
      text(ctx, `FINAL LEVEL ${lastTime}S${newBest ? '  NEW BEST' : ''}`, W / 2, all ? 84 : 74, C.dim, 1, 'center');
      if (blink) text(ctx, 'SPACE FOR TITLE', W / 2, 112, C.mint, 1, 'center');
    } else if (state === 'lost') {
      shade();
      text(ctx, lostReason, W / 2, 34, C.red, 5, 'center');
      text(ctx, `LEVEL ${li + 1}  ${L.name}`, W / 2, 72, C.dim, 1, 'center');
      text(ctx, `CODES ${chips.filter(c => c.got).length}/${chips.length}`, W / 2, 82, C.ink, 1, 'center');
      if (blink) text(ctx, 'SPACE TO TRY AGAIN', W / 2, 108, C.mint, 1, 'center');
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
    const edge = down && !keys[action];
    keys[action] = down;
    if (!edge) return;
    if (state === 'title' && (action === 'left' || action === 'right')) {
      const n = Math.max(0, Math.min(unlocked, sel + (action === 'right' ? 1 : -1)));
      if (n !== sel) { sel = n; loadLevel(sel); fade = 0.5; sfx.creak(); }
      return;
    }
    if (action !== 'jump' && action !== 'dash') return;
    if (state === 'title') { if (action === 'jump') begin(sel); return; }
    if (state === 'clear') { if (action === 'jump') begin(li + 1); return; }
    if (state === 'won') { if (action === 'jump') { loadLevel(sel); setState('title'); } return; }
    if (state === 'lost') { if (action === 'jump') begin(li); return; }
    if (action === 'jump') { p.buffer = 0.12; p.airReq = true; } else p.dashReq = true;
  }

  return {
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); keys.left = keys.right = keys.jump = keys.dash = false; },
    press,
    toggleMute: () => sfx.toggle(),
    get muted() { return sfx.muted; },
    // for local testing only
    debug: { begin, get p() { return p; }, get movers() { return movers; }, get wallX() { return wallX; }, get state() { return state; }, tp: (x, y = 0) => { p.x = x * T; p.y = y * T; p.vx = p.vy = 0; }, codes: () => chips.forEach(c => (c.got = true)) },
  };
}
