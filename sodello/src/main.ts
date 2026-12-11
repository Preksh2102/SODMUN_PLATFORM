// Sodello — the SODMUN Sec channel. One shared push-to-talk room: anyone who
// opens it joins (no password, no names), holds the button, and everyone hears them.
//
// Every device links directly to every other (WebRTC mesh, DTLS-SRTP
// encrypted). Signalling rides a Supabase Realtime broadcast channel.
// Alerts: when someone starts talking, /api/talk sends a Web Push to every
// device that turned alerts on, so you hear about it with the app closed.

import './style.css';
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { channelKey, seal, open, pushToken } from './crypto';

const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const VAPID_PUBLIC = 'BNYQxeVllteJYGgiL0Zt_KPqE6XKFk9Q2DCndzy9CINmdUEob2ubff46BMtpj6Ofp9w-khAFpt4GTE-OyFOSJ6Y';
const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const HELLO_MS = 15000, HEAL_MS = 5000, RETRY_MS = 12000, FORGET_MS = 45000, PUSH_GAP_MS = 30000;

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 40 } },
});

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const app = $('#app');
// Android Chrome plays WebRTC audio as a voice call (top earpiece). There we play
// the channel through Web Audio instead, which is normal media: loudspeaker,
// earbuds when connected, and the volume buttons control it.
const isAndroid = /Android/i.test(navigator.userAgent) || (import.meta.env.DEV && location.search.includes('android'));
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  || (import.meta.env.DEV && location.search.includes('ios'));
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

// Service worker (alerts + installable app)
const swReady: Promise<ServiceWorkerRegistration | null> = 'serviceWorker' in navigator
  ? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).catch(() => null)
  : Promise.resolve(null);

/* ── The channel ───────────────────────────────────────────────────── */
type Kind = 'hello' | 'hi' | 'offer' | 'answer' | 'ice' | 'bye' | 'kick';
type Sig = { sid: string; to?: string; kind: Kind; data?: any };
type Peer = {
  sid: string; pc: RTCPeerConnection | null; dc: RTCDataChannel | null; ice: RTCIceCandidateInit[];
  talking: boolean; lastTry: number; lastSeen: number; audio: HTMLAudioElement; level: () => number;
  sender: RTCRtpSender | null;   // where my mic goes while I hold the button
  node: AudioNode | null;        // Android: their audio, played as media
};

async function join(key: CryptoKey) {
  const me = crypto.randomUUID();
  const token = await pushToken(key);
  const peers = new Map<string, Peer>();
  let channel: RealtimeChannel;
  let talking = false, micOk = false, track: MediaStreamTrack | null = null, lastHello = 0, lastPush = 0, subscribed = false;
  let myEndpoint: string | null = null;

  app.innerHTML = `
    <main class="talk">
      <header class="top">
        <div class="brand brand--sm"><span class="brand__dot"></span>sodello</div>
        <button class="link" id="logout">Leave</button>
      </header>
      <section class="peer">
        <span class="status" id="status"><i></i><b id="statusText">Connecting…</b></span>
        <h1>Sec channel</h1>
        <p id="hint"></p>
      </section>
      <section class="ptt-wrap">
        <div class="rings" id="rings"><span></span><span></span><span></span></div>
        <button class="ptt" id="ptt" aria-label="Hold to talk">
          <svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>
          <span id="pttLabel">Hold to talk</span>
        </button>
        <div class="meter"><i id="meter"></i></div>
      </section>
      <footer class="foot">
        <button class="alerts" id="alerts" type="button"><i></i><span id="alertsText">Alerts</span></button>
        <span class="foot__right"><select id="sink" class="sink" aria-label="Sound output" hidden></select><span id="who"></span></span>
      </footer>
      <p class="tip" id="tip" hidden></p>
      <button class="unmute" id="unmute" hidden>Tap to turn on sound</button>
      <div id="audios" hidden></div>
    </main>`;

  const ptt = $<HTMLButtonElement>('#ptt');
  const audios = $('#audios');

  // The mic is only open while the button is held. While it's closed the phone
  // isn't "in a call", so everyone else plays through the loudspeaker at full
  // media volume instead of the quiet earpiece.
  const audioSession = (navigator as any).audioSession;   // Safari 16.4+
  const setSession = (type: 'playback' | 'play-and-record') => { try { if (audioSession) audioSession.type = type; } catch {} };
  const getMic = async (): Promise<MediaStreamTrack | null> => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      return s.getAudioTracks()[0] || null;
    } catch {
      if (import.meta.env.DEV && location.search.includes('fakemic')) {   // local testing only: a test tone as the mic
        const tac = new AudioContext(), osc = tac.createOscillator(), dst = tac.createMediaStreamDestination();
        osc.frequency.value = 440; osc.connect(dst); osc.start();
        return dst.stream.getAudioTracks()[0];
      }
      return null;
    }
  };
  { const t = await getMic(); micOk = !!t; t?.stop(); }   // ask for permission now, then let go of the mic
  setSession('playback');

  /* sound */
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
  const levelOf = (stream: MediaStream) => {
    try {
      ac ??= new AudioContext();
      const an = ac.createAnalyser(); an.fftSize = 512;
      ac.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      return () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); return m / 128; };
    } catch { return () => 0; }
  };
  let micLevel = () => 0;
  const meter = $('#meter');
  (function loop() {
    let l = 0;
    if (talking) l = micLevel(); else for (const p of peers.values()) if (p.talking) l = Math.max(l, p.level());
    meter.style.transform = `scaleX(${Math.min(1, l * 2.2).toFixed(3)})`;
    requestAnimationFrame(loop);
  })();

  /* staying alive in the background */
  let lock: any = null;
  const wake = async () => { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch {} };
  wake();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Sec channel · live', artist: 'Sodello', artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    navigator.mediaSession.playbackState = 'playing';
  }

  /* signalling */
  const send = async (kind: Kind, data?: any, to?: string) => {
    if (!channel) return;
    const box = await seal(key, { sid: me, to, kind, data } satisfies Sig);
    channel.send({ type: 'broadcast', event: 'sig', payload: box });
  };
  const hello = () => { lastHello = Date.now(); send('hello'); };

  const getPeer = (sid: string) => {
    let p = peers.get(sid);
    if (!p) {
      const audio = document.createElement('audio'); audio.autoplay = true; (audio as any).playsInline = true; audio.volume = 1; audios.append(audio);
      applySink(audio);
      p = { sid, pc: null, dc: null, ice: [], talking: false, lastTry: 0, lastSeen: Date.now(), audio, level: () => 0, sender: null, node: null };
      peers.set(sid, p);
    }
    return p;
  };
  const closePc = (p: Peer) => { try { p.node?.disconnect(); } catch {} p.node = null; try { p.dc?.close(); } catch {} try { p.pc?.close(); } catch {} p.pc = null; p.dc = null; p.ice = []; p.talking = false; };
  const forget = (sid: string) => { const p = peers.get(sid); if (!p) return; closePc(p); p.audio.remove(); peers.delete(sid); render(); };
  const leads = (p: Peer) => me < p.sid;   // in each pair, the same side always makes the offer

  const wireDc = (p: Peer, ch: RTCDataChannel) => {
    p.dc = ch;
    ch.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.t === 'ptt' && p.talking !== !!m.on) {
          p.talking = !!m.on; chirp(p.talking); render();
          if (p.talking) localAlert();
        }
      } catch {}
    };
    ch.onopen = () => { if (talking) ch.send(JSON.stringify({ t: 'ptt', on: true })); render(); };
    ch.onclose = () => { p.talking = false; render(); };
  };

  const newPc = (p: Peer) => {
    closePc(p);
    const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
    p.pc = pc;
    p.sender = null;
    pc.onicecandidate = (e) => { if (e.candidate) send('ice', e.candidate.toJSON(), p.sid); };
    pc.ontrack = (e) => {
      const s = e.streams[0] || new MediaStream([e.track]);
      if (isAndroid) {
        // The element stays (muted) because Chrome only feeds Web Audio a remote
        // stream that's attached to one; the sound itself comes from Web Audio.
        p.audio.muted = true; p.audio.srcObject = s; p.audio.play().catch(() => {});
        try {
          ac ??= new AudioContext({ latencyHint: 'interactive' });
          try { p.node?.disconnect(); } catch {}
          const src = ac.createMediaStreamSource(s), gain = ac.createGain();
          gain.gain.value = 1.4;                 // a little louder, like a radio
          src.connect(gain).connect(ac.destination);
          p.node = gain;
          ac.resume().then(() => { if (ac!.state !== 'running') needsTap(); }).catch(() => needsTap());
        } catch { p.audio.muted = false; }      // Web Audio unavailable: fall back to the element
      } else {
        p.audio.srcObject = s; p.audio.play().catch(needsTap);
      }
      p.level = levelOf(s);
    };
    pc.ondatachannel = (e) => wireDc(p, e.channel);
    pc.onconnectionstatechange = () => {
      if (p.pc !== pc) return;
      if (pc.connectionState === 'failed') p.lastTry = 0;  // the healer retries soon
      render();
    };
    return pc;
  };

  const attach = (p: Peer, tx: RTCRtpTransceiver) => { p.sender = tx.sender; if (talking && track) tx.sender.replaceTrack(track).catch(() => {}); };

  const call = async (p: Peer) => {
    p.lastTry = Date.now();
    const pc = newPc(p);
    attach(p, pc.addTransceiver('audio', { direction: 'sendrecv' }));
    wireDc(p, pc.createDataChannel('ptt', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    send('offer', pc.localDescription, p.sid);
  };

  const onSig = async (box: any) => {
    const m = await open<Sig>(key, box);
    if (!m || m.sid === me) return;                 // wrong key, or my own echo
    if (m.to && m.to !== me) return;                // meant for someone else
    if (m.kind === 'bye') { forget(m.sid); return; }
    const p = getPeer(m.sid);
    p.lastSeen = Date.now();
    switch (m.kind) {
      case 'hello':
        send('hi', null, m.sid);
        if (leads(p) && !live(p)) call(p);
        break;
      case 'hi':
        if (leads(p) && !p.pc) call(p);
        break;
      case 'kick':
        if (leads(p)) call(p);
        break;
      case 'offer': {
        p.lastTry = Date.now();
        const pc = newPc(p);
        await pc.setRemoteDescription(m.data);
        const tx = pc.getTransceivers().find(t => t.receiver.track.kind === 'audio');
        if (tx) { tx.direction = 'sendrecv'; attach(p, tx); }
        for (const c of p.ice.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        await pc.setLocalDescription(await pc.createAnswer());
        send('answer', pc.localDescription, m.sid);
        break;
      }
      case 'answer':
        if (p.pc?.signalingState === 'have-local-offer') {
          await p.pc.setRemoteDescription(m.data);
          for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
        }
        break;
      case 'ice':
        if (p.pc?.remoteDescription) await p.pc.addIceCandidate(m.data).catch(() => {});
        else p.ice.push(m.data);
        break;
    }
    render();
  };

  const live = (p: Peer) => p.pc?.connectionState === 'connected';

  // Heal: re-announce now and then, retry links that dropped, forget people who left.
  const heal = () => {
    const now = Date.now();
    if (now - lastHello > HELLO_MS) hello();
    for (const p of [...peers.values()]) {
      if (live(p)) continue;
      if (now - p.lastSeen > FORGET_MS) { forget(p.sid); continue; }
      if (now - p.lastTry < RETRY_MS) continue;
      p.lastTry = now;
      if (leads(p)) call(p); else send('kick', null, p.sid);
    }
  };
  const healTimer = setInterval(heal, HEAL_MS);

  // Local testing gets its own channel so test tabs never join the real one.
  channel = supabase.channel(import.meta.env.DEV ? 'sodello-sec-dev' : 'sodello-sec', { config: { broadcast: { self: false, ack: false } } });
  channel.on('broadcast', { event: 'sig' }, ({ payload }) => { onSig(payload); });
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') { subscribed = true; hello(); render(); }
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { subscribed = false; render(); }
  });
  addEventListener('pagehide', () => { send('bye'); });

  /* Sound output: speaker, earbuds, AirPods, wired.
     Phones route to whatever is connected on their own (that works now that the
     mic isn't held open). Where the browser lets us choose (laptops, Android
     Chrome), there's also a picker. When something is plugged in or connects,
     we re-route straight away, including the mic if you're mid-talk. */
  const sinkSel = $<HTMLSelectElement>('#sink');
  const canPick = 'setSinkId' in HTMLMediaElement.prototype;
  let sink = '';
  try { sink = localStorage.getItem('sodello_sink') || ''; } catch {}
  function applySink(a: HTMLAudioElement) { if (canPick) (a as any).setSinkId(sink).catch(() => {}); }
  const refreshOutputs = async () => {
    if (!canPick || !navigator.mediaDevices?.enumerateDevices) return;
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput' && d.deviceId !== 'communications');
    if (sink && !outs.some(d => d.deviceId === sink)) sink = '';          // chosen device went away
    sinkSel.innerHTML = `<option value="">This device</option>` + outs.filter(d => d.deviceId !== 'default')
      .map((d, i) => `<option value="${d.deviceId}">${(d.label || `Output ${i + 1}`).replace(/[<>&"]/g, '').slice(0, 40)}</option>`).join('');
    sinkSel.value = sink;
    sinkSel.hidden = outs.filter(d => d.deviceId !== 'default').length < 2;
    peers.forEach(p => applySink(p.audio));
  };
  sinkSel.onchange = () => { sink = sinkSel.value; try { localStorage.setItem('sodello_sink', sink); } catch {} peers.forEach(p => applySink(p.audio)); };
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    await refreshOutputs();
    peers.forEach(p => p.audio.play().catch(() => {}));   // re-route playback to the new device
    if (talking) {                                         // switch to the new mic (e.g. the buds')
      const t = await getMic();
      if (!talking || !t) { t?.stop(); return; }
      const old = track; track = t; micLevel = levelOf(new MediaStream([t]));
      peers.forEach(p => p.sender?.replaceTrack(t).catch(() => {}));
      old?.stop();
    }
  });
  refreshOutputs();

  // Coming back to the app: fix links straight away and clear old alerts.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    wake(); ac?.resume(); peers.forEach(p => p.audio.play().catch(() => {}));
    lastHello = 0; heal();
    const reg = await swReady; reg?.getNotifications({ tag: 'sodello-talk' }).then(ns => ns.forEach(n => n.close())).catch(() => {});
  });

  // Browsers won't play sound until you've tapped the page once.
  const unmute = $<HTMLButtonElement>('#unmute');
  function needsTap(e?: any) { if (!e || e.name === 'NotAllowedError') unmute.hidden = false; }
  unmute.onclick = () => { unmute.hidden = true; ac?.resume(); peers.forEach(p => p.audio.play().catch(() => {})); };

  /* UI */
  const render = () => {
    const n = [...peers.values()].filter(live).length;
    const talkers = [...peers.values()].filter(p => p.talking && live(p)).length;
    const st = $('#status');
    if (!subscribed) { st.className = 'status is-bad'; $('#statusText').textContent = 'No signal'; $('#hint').textContent = 'Check your internet connection'; }
    else if (n) { st.className = 'status is-live'; $('#statusText').textContent = 'Live'; $('#hint').textContent = `${n} other${n === 1 ? '' : 's'} on the channel`; }
    else if (peers.size) { st.className = 'status is-wait'; $('#statusText').textContent = 'Connecting…'; $('#hint').textContent = 'Linking up with the others'; }
    else { st.className = 'status is-off'; $('#statusText').textContent = 'Waiting'; $('#hint').textContent = 'No one else is on the channel yet'; }
    if (!micOk) $('#hint').textContent += ' · your mic is off, so you can listen but not talk';
    ptt.disabled = !micOk || !subscribed;
    ptt.classList.toggle('is-talking', talking);
    $('#rings').classList.toggle('is-on', talkers > 0);
    document.body.classList.toggle('peer-talking', talkers > 0);
    $('#pttLabel').textContent = talking ? 'Talking…' : talkers > 1 ? `${talkers} people talking` : talkers ? 'Someone is talking' : 'Hold to talk';
    $('#who').textContent = `${n + 1} on the channel`;
    if ('mediaSession' in navigator) navigator.mediaSession.metadata!.title = talkers ? 'Someone is talking' : 'Sec channel · live';
  };

  const talk = (on: boolean) => {
    if (on === talking || ptt.disabled) return;
    talking = on;
    ac?.resume(); peers.forEach(p => p.audio.play().catch(() => {}));
    if (on) {
      setSession('play-and-record');
      getMic().then((t) => {
        if (!talking || !t) { t?.stop(); return; }   // let go before the mic was ready
        track = t; micLevel = levelOf(new MediaStream([t]));
        peers.forEach(p => p.sender?.replaceTrack(t).catch(() => {}));
      });
    } else {
      peers.forEach(p => p.sender?.replaceTrack(null).catch(() => {}));
      track?.stop(); track = null; micLevel = () => 0;
      setSession('playback');
    }
    for (const p of peers.values()) if (p.dc?.readyState === 'open') p.dc.send(JSON.stringify({ t: 'ptt', on }));
    chirp(on); navigator.vibrate?.(on ? 18 : 10);
    render();
    if (on && Date.now() - lastPush > PUSH_GAP_MS) {
      lastPush = Date.now();
      fetch('/api/talk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, skip: myEndpoint }), keepalive: true }).catch(() => {});
    }
  };
  ptt.addEventListener('pointerdown', (e) => { e.preventDefault(); ptt.setPointerCapture(e.pointerId); talk(true); });
  ptt.addEventListener('pointerup', () => talk(false));
  ptt.addEventListener('pointercancel', () => talk(false));
  ptt.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && !(e.target as HTMLElement)?.closest('input')) { e.preventDefault(); talk(true); } });
  addEventListener('keyup', (e) => { if (e.code === 'Space') talk(false); });
  addEventListener('blur', () => talk(false));

  /* alerts */
  const alertsBtn = $<HTMLButtonElement>('#alerts');
  const tip = $('#tip');
  const setAlertsUi = (state: 'on' | 'off' | 'blocked' | 'install') => {
    alertsBtn.className = `alerts is-${state}`;
    $('#alertsText').textContent = state === 'on' ? 'Alerts on' : state === 'blocked' ? 'Alerts blocked' : 'Turn on alerts';
    tip.hidden = state !== 'install' && state !== 'blocked';
    tip.textContent = state === 'install'
      ? 'On iPhone, alerts need Sodello on your home screen: tap Share, then “Add to Home Screen”, and open it from there.'
      : state === 'blocked' ? 'Alerts are blocked for this site. Allow notifications in your browser or phone settings.' : '';
  };
  const pushSupported = 'PushManager' in window && 'Notification' in window;
  const syncAlerts = async () => {
    if (isIOS && !standalone) return setAlertsUi('install');
    if (!pushSupported) return setAlertsUi('off');
    if (Notification.permission === 'denied') return setAlertsUi('blocked');
    const reg = await swReady;
    const sub = await reg?.pushManager.getSubscription().catch(() => null);
    if (sub && Notification.permission === 'granted') {
      myEndpoint = sub.endpoint;
      const j = sub.toJSON();
      supabase.rpc('sodello_push_add', { p_token: token, p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
      return setAlertsUi('on');
    }
    setAlertsUi('off');
  };
  alertsBtn.onclick = async () => {
    if (isIOS && !standalone) return setAlertsUi('install');
    if (!pushSupported) { tip.hidden = false; tip.textContent = 'This browser can’t do alerts. Try Chrome, or Safari from the home screen.'; return; }
    const reg = await swReady;
    if (!reg) return;
    const existing = await reg.pushManager.getSubscription();
    if (existing && Notification.permission === 'granted') {           // turning alerts off
      await supabase.rpc('sodello_push_remove', { p_token: token, p_endpoint: existing.endpoint });
      await existing.unsubscribe(); myEndpoint = null; return setAlertsUi('off');
    }
    if ((await Notification.requestPermission()) !== 'granted') return syncAlerts();
    try {
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64url(VAPID_PUBLIC) });
      const j = sub.toJSON();
      const { data, error } = await supabase.rpc('sodello_push_add', { p_token: token, p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
      if (error || data !== true) throw new Error('save');
      myEndpoint = sub.endpoint; setAlertsUi('on');
    } catch { tip.hidden = false; tip.textContent = 'Couldn’t turn on alerts. Try again in a moment.'; }
  };
  syncAlerts();

  // When the app is open in the background and alerts aren't on, still show a banner.
  const localAlert = async () => {
    if (!document.hidden || myEndpoint || !('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await swReady;
    reg?.showNotification('Sodello', { body: 'Someone is talking on the Sec channel', tag: 'sodello-talk', renotify: true, icon: '/icon-192.png' } as NotificationOptions);
  };

  $('#logout').onclick = async () => {
    await send('bye'); clearInterval(healTimer);
    [...peers.keys()].forEach(forget);
    track?.stop(); try { lock?.release(); } catch {}
    supabase.removeChannel(channel);
    location.reload();
  };

  if (import.meta.env.DEV) (window as any).__sodello = { peers, get me() { return me; }, talk };
  render();
}

/* ── "Add to Home Screen" setup popup ───────────────────────────────── */
// Installing is what makes Sodello work like an app: it opens straight into
// the channel, and on iPhone it's the only way alerts work.
let installEvt: any = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; showInstall(); });
addEventListener('appinstalled', () => { installEvt = null; document.querySelector('.inst')?.remove(); });
const SHARE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
const ADD_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
function showInstall() {
  if (standalone || document.querySelector('.inst')) return;
  try { if (Date.now() - Number(localStorage.getItem('sodello_install_later') || 0) < 86400000) return; } catch {}
  if (!isIOS && !installEvt) return;            // this browser can't install; don't show anything
  const el = document.createElement('div');
  el.className = 'inst';
  el.innerHTML = `
    <div class="inst__card" role="dialog" aria-modal="true" aria-labelledby="inst-t">
      <img src="/icon-192.png" alt="" width="56" height="56" class="inst__icon" />
      <h2 id="inst-t">Add Sodello to your home screen</h2>
      <p>It opens straight into the Sec channel, works like an app, and ${isIOS ? 'it’s the only way your iPhone can alert you when someone talks.' : 'can alert you when someone talks, even when it’s closed.'}</p>
      ${isIOS ? `
        <ol class="inst__steps">
          <li><b>1</b><span>Tap the Share button ${SHARE_ICON} in Safari’s toolbar</span></li>
          <li><b>2</b><span>Scroll and tap <strong>Add to Home Screen</strong> ${ADD_ICON}</span></li>
          <li><b>3</b><span>Tap <strong>Add</strong>, then open Sodello from your home screen</span></li>
        </ol>
        <p class="inst__fine">No Add to Home Screen option? Open this page in Safari first.</p>
        <button class="btn inst__ok" data-act="ok">Got it</button>`
      : `<button class="btn inst__ok" data-act="install">Install Sodello</button>`}
      <button class="link inst__later" data-act="later">Later</button>
    </div>`;
  el.addEventListener('click', async (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (!act && e.target !== el) return;
    if (act === 'install' && installEvt) {
      installEvt.prompt();
      const { outcome } = await installEvt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      installEvt = null;
      if (outcome !== 'accepted') { try { localStorage.setItem('sodello_install_later', String(Date.now())); } catch {} }
    } else if (act === 'later' || e.target === el) {
      try { localStorage.setItem('sodello_install_later', String(Date.now())); } catch {}
    }
    el.remove();
  });
  document.body.append(el);
}

/* ── Boot ──────────────────────────────────────────────────────────── */
// One tap first, so the browser allows the mic and audio playback.
app.innerHTML = `<main class="login"><div class="brand"><span class="brand__dot"></span>sodello</div>
  <p class="login__sub">The Sec channel. Hold to talk, everyone hears you.</p>
  <button class="btn btn--big" id="go">Join the channel</button>
  <p class="fine">Encrypted between devices · fastest on the same Wi-Fi</p></main>`;
$('#go').onclick = async () => join(await channelKey());
// Opened from an alert, or as the installed app: go straight in.
if (standalone || new URLSearchParams(location.search).has('join')) channelKey().then(join);
setTimeout(showInstall, 600);   // iPhone: instructions; Chrome/Edge: shown when the browser says it can install
