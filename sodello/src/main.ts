// Sodello — push-to-talk for the SODMUN tech team.
// Two people, one WebRTC audio link (DTLS-SRTP encrypted). Signalling goes over
// a Supabase Realtime broadcast channel, sealed with the team key, so only
// someone with the password can set up a call. On the same Wi-Fi the audio
// flows directly between the two devices.

import './style.css';
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { unlock, exportKey, importKey, seal, open, safetyCode } from './crypto';

const USERS: Record<string, string> = { aaravriyer193: 'Aarav', prekshgala: 'Preksh' };
const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const STORE = 'sodello_session';

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 40 } },
});

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const app = $('#app');

/* ── Login ─────────────────────────────────────────────────────────── */
function showLogin(error = '') {
  app.innerHTML = `
    <main class="login">
      <div class="brand"><span class="brand__dot"></span>sodello</div>
      <p class="login__sub">Push-to-talk for the tech team.</p>
      <form class="card" autocomplete="on">
        <label><span>Username</span><input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
        <label><span>Password</span><input name="password" type="password" autocomplete="current-password" required /></label>
        <p class="err" role="alert">${error}</p>
        <button type="submit" class="btn">Sign in</button>
      </form>
      <p class="fine">End-to-end encrypted · works best on the same Wi-Fi</p>
    </main>`;
  const form = $<HTMLFormElement>('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const username = String(fd.get('username') || '').trim().toLowerCase();
    const password = String(fd.get('password') || '');
    const btn = $<HTMLButtonElement>('.btn'); btn.disabled = true; btn.textContent = 'Checking…';
    const key = USERS[username] ? await unlock(password) : null;
    if (!key) { showLogin('Wrong username or password.'); return; }
    try { localStorage.setItem(STORE, JSON.stringify({ username, key: await exportKey(key) })); } catch {}
    start(username, key);
  };
}

/* ── Talk screen ───────────────────────────────────────────────────── */
type Sig = { from: string; sid: string; to?: string; kind: 'hello' | 'hi' | 'offer' | 'answer' | 'ice' | 'bye' | 'kick'; data?: any };

async function start(me: string, key: CryptoKey) {
  const other = Object.keys(USERS).find(u => u !== me)!;
  const sid = crypto.randomUUID();
  let peerSid: string | null = null;
  let pc: RTCPeerConnection | null = null;
  let dc: RTCDataChannel | null = null;
  let pendingIce: RTCIceCandidateInit[] = [];
  let talking = false, peerTalking = false, mic: MediaStream | null = null;
  let channel: RealtimeChannel;
  let lastTry = 0;   // when we last started setting up a call

  app.innerHTML = `
    <main class="talk">
      <header class="top">
        <div class="brand brand--sm"><span class="brand__dot"></span>sodello</div>
        <button class="link" id="logout">Sign out</button>
      </header>
      <section class="peer">
        <span class="status" id="status"><i></i><b id="statusText">Connecting…</b></span>
        <h1 id="peerName">${USERS[other]}</h1>
        <p id="hint">Waiting for ${USERS[other]} to open Sodello</p>
      </section>
      <section class="ptt-wrap">
        <div class="rings" id="rings"><span></span><span></span><span></span></div>
        <button class="ptt" id="ptt" aria-label="Hold to talk" disabled>
          <svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>
          <span id="pttLabel">Hold to talk</span>
        </button>
        <div class="meter"><i id="meter"></i></div>
      </section>
      <footer class="foot">
        <span>Signed in as <b>${USERS[me]}</b></span>
        <span id="safety" title="Both phones should show the same code">Encrypted</span>
      </footer>
      <audio id="remote" autoplay playsinline></audio>
    </main>`;

  const remote = $<HTMLAudioElement>('#remote');
  const ptt = $<HTMLButtonElement>('#ptt');
  const setStatus = (text: string, cls: string, hint = '') => {
    $('#status').className = `status ${cls}`; $('#statusText').textContent = text;
    $('#hint').textContent = hint + (!mic && cls !== 'is-bad' ? ' · Your mic is blocked, so you can listen but not talk' : '');
    ptt.disabled = cls !== 'is-live';
  };

  // Mic (asked once; stays muted unless the button is held)
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    mic.getAudioTracks().forEach(t => (t.enabled = false));
  } catch {
    setStatus('No microphone', 'is-bad', 'Allow microphone access in your browser settings, then reload.');
  }

  // Short radio chirps
  let ac: AudioContext | null = null;
  const chirp = (up: boolean) => {
    try {
      ac ??= new AudioContext();
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = 'sine'; o.frequency.setValueAtTime(up ? 880 : 1320, t); o.frequency.exponentialRampToValueAtTime(up ? 1320 : 660, t + 0.09);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.13);
    } catch {}
  };

  // Level meter (mine while talking, theirs while they talk)
  const meter = $('#meter');
  const levelOf = (stream: MediaStream) => {
    try {
      ac ??= new AudioContext();
      const an = ac.createAnalyser(); an.fftSize = 512;
      ac.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      return () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); return m / 128; };
    } catch { return () => 0; }
  };
  const micLevel = mic ? levelOf(mic) : () => 0;
  let remoteLevel = () => 0;
  (function loop() {
    const l = talking ? micLevel() : peerTalking ? remoteLevel() : 0;
    meter.style.transform = `scaleX(${Math.min(1, l * 2.2).toFixed(3)})`;
    requestAnimationFrame(loop);
  })();

  // Keep the screen awake while the app is open
  let lock: any = null;
  const wake = async () => { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch {} };
  wake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

  /* signalling */
  const send = async (kind: Sig['kind'], data?: any, to?: string) => {
    const box = await seal(key, { from: me, sid, to, kind, data } satisfies Sig);
    channel?.send({ type: 'broadcast', event: 'sig', payload: box });
  };

  const closePc = () => {
    try { dc?.close(); } catch {} try { pc?.close(); } catch {}
    pc = null; dc = null; pendingIce = []; peerTalking = false; setTalkingUi();
  };

  const wireDc = (ch: RTCDataChannel) => {
    dc = ch;
    ch.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'ptt') { peerTalking = !!m.on; chirp(peerTalking); setTalkingUi(); }
    };
    ch.onopen = () => { if (talking) ch.send(JSON.stringify({ t: 'ptt', on: true })); };
  };

  const newPc = () => {
    closePc();
    const p = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
    pc = p;
    mic?.getAudioTracks().forEach(t => p.addTrack(t, mic!));
    p.onicecandidate = (e) => { if (e.candidate && peerSid) send('ice', e.candidate.toJSON(), peerSid); };
    p.ontrack = (e) => {
      const s = e.streams[0] || new MediaStream([e.track]);
      remote.srcObject = s; remote.play().catch(() => {});
      remoteLevel = levelOf(s);
    };
    p.ondatachannel = (e) => wireDc(e.channel);
    p.onconnectionstatechange = async () => {
      const st = p.connectionState;
      if (p !== pc) return;
      if (st === 'connected') {
        setStatus('Live', 'is-live', `You and ${USERS[other]} are connected`);
        try { $('#safety').textContent = `Safety code ${await safetyCode(p.localDescription!.sdp, p.remoteDescription!.sdp)}`; } catch {}
      } else if (st === 'connecting' || st === 'new') setStatus('Connecting…', 'is-wait', `Linking up with ${USERS[other]}`);
      else if (st === 'disconnected') setStatus('Reconnecting…', 'is-wait', 'Signal dropped, trying again');
      else if (st === 'failed') { setStatus('Reconnecting…', 'is-wait', 'Signal dropped, trying again'); reconnect(); }
    };
    return p;
  };

  if (import.meta.env.DEV) (window as any).__sodello = { get pc() { return pc; }, get peerSid() { return peerSid; }, get dc() { return dc; } };

  const leader = me < other;   // the same person always makes the offer
  const call = async () => {
    lastTry = Date.now();
    const p = newPc();
    wireDc(p.createDataChannel('ptt', { ordered: true }));
    const offer = await p.createOffer();
    await p.setLocalDescription(offer);
    send('offer', p.localDescription, peerSid!);
  };
  const reconnect = () => { if (!peerSid) return; if (leader) call(); else send('kick', null, peerSid); };

  const meet = (theirSid: string) => {
    if (peerSid === theirSid && pc) return;
    peerSid = theirSid;
    setStatus('Connecting…', 'is-wait', `Linking up with ${USERS[other]}`);
    if (leader) call(); else closePc();
  };

  const onSig = async (box: any) => {
    const m = await open<Sig>(key, box);
    if (!m || m.from !== other) return;                     // wrong key, or not the teammate
    if (m.to && m.to !== sid) return;                       // meant for an older session of mine
    switch (m.kind) {
      case 'hello': meet(m.sid); send('hi', null, m.sid); break;
      case 'hi': meet(m.sid); break;
      case 'kick': if (leader) { peerSid = m.sid; call(); } break;
      case 'offer': {
        peerSid = m.sid; lastTry = Date.now();
        const p = newPc();
        await p.setRemoteDescription(m.data);
        for (const c of pendingIce.splice(0)) await p.addIceCandidate(c).catch(() => {});
        await p.setLocalDescription(await p.createAnswer());
        send('answer', p.localDescription, m.sid);
        break;
      }
      case 'answer':
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(m.data);
          for (const c of pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        }
        break;
      case 'ice':
        if (pc?.remoteDescription) await pc.addIceCandidate(m.data).catch(() => {});
        else pendingIce.push(m.data);
        break;
      case 'bye':
        if (m.sid === peerSid) { peerSid = null; closePc(); setStatus('Offline', 'is-off', `${USERS[other]} closed Sodello`); }
        break;
    }
  };

  channel = supabase.channel('sodello-tech', { config: { broadcast: { self: false, ack: false } } });
  channel.on('broadcast', { event: 'sig' }, ({ payload }) => { onSig(payload); });
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') { setStatus('Waiting', 'is-off', `Waiting for ${USERS[other]} to open Sodello`); send('hello'); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setStatus('No signal', 'is-bad', 'Check your internet connection');
  });
  // Self-heal: if we aren't connected (a message got lost, a phone slept), try again.
  const helloTimer = setInterval(() => {
    const st = pc?.connectionState;
    if (st === 'connected') return;
    if (pc && Date.now() - lastTry < 15000) return;   // give a call in progress time to finish
    if (!peerSid) send('hello');
    else if (leader) call();
    else send('kick', null, peerSid);
  }, 8000);
  addEventListener('pagehide', () => { send('bye'); });

  /* push to talk */
  const setTalkingUi = () => {
    ptt.classList.toggle('is-talking', talking);
    $('#rings').classList.toggle('is-on', peerTalking);
    $('#pttLabel').textContent = talking ? 'Talking…' : peerTalking ? `${USERS[other]} is talking` : 'Hold to talk';
    document.body.classList.toggle('peer-talking', peerTalking);
  };
  const talk = (on: boolean) => {
    if (on === talking || ptt.disabled) return;
    talking = on;
    remote.play().catch(() => {}); ac?.resume();
    mic?.getAudioTracks().forEach(t => (t.enabled = on));
    if (dc?.readyState === 'open') dc.send(JSON.stringify({ t: 'ptt', on }));
    chirp(on); navigator.vibrate?.(on ? 18 : 10);
    setTalkingUi();
  };
  ptt.addEventListener('pointerdown', (e) => { e.preventDefault(); ptt.setPointerCapture(e.pointerId); talk(true); });
  ptt.addEventListener('pointerup', () => talk(false));
  ptt.addEventListener('pointercancel', () => talk(false));
  ptt.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); talk(true); } });
  addEventListener('keyup', (e) => { if (e.code === 'Space') talk(false); });
  addEventListener('blur', () => talk(false));

  $('#logout').onclick = async () => {
    await send('bye'); clearInterval(helloTimer); closePc();
    mic?.getTracks().forEach(t => t.stop()); try { lock?.release(); } catch {}
    supabase.removeChannel(channel);
    try { localStorage.removeItem(STORE); } catch {}
    location.reload();
  };
}

/* ── Boot ──────────────────────────────────────────────────────────── */
(async () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && USERS[saved.username]) {
      // Needs one tap first so the browser allows the mic and audio playback.
      app.innerHTML = `<main class="login"><div class="brand"><span class="brand__dot"></span>sodello</div>
        <button class="btn btn--big" id="go">Open radio</button><button class="link" id="other">Not ${USERS[saved.username]}? Sign out</button></main>`;
      $('#go').onclick = async () => start(saved.username, await importKey(saved.key));
      $('#other').onclick = () => { localStorage.removeItem(STORE); showLogin(); };
      return;
    }
  } catch {}
  showLogin();
})();
