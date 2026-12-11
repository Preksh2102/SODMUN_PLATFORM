// crypto.ts — the channel key (AES-GCM) that seals every signalling message,
// and the token the push-alert server checks. There is no password: anyone who
// opens Sodello joins the Sec channel. The audio itself is always encrypted by
// WebRTC (DTLS-SRTP) between devices.

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** The Sec channel's key. Same on every device, so everyone can join. */
export async function channelKey(): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('sodello/sec-channel/v1'));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function seal(key: CryptoKey, data: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(data))));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function open<T>(key: CryptoKey, box: { iv: string; ct: string }): Promise<T | null> {
  try {
    const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
    return JSON.parse(dec.decode(out)) as T;
  } catch { return null; }
}

/** Token for the push-alert server, derived from the team key (the database only knows its hash). */
export async function pushToken(key: CryptoKey) {
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  const tag = enc.encode('sodello/push/v1');
  const both = new Uint8Array(raw.length + tag.length); both.set(raw); both.set(tag, raw.length);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', both));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** A short code from both DTLS fingerprints. Same on both phones = nobody in the middle. */
export async function safetyCode(localSdp: string, remoteSdp: string) {
  const fp = (sdp: string) => (sdp.match(/a=fingerprint:\S+ (\S+)/) || [])[1] || '';
  const both = [fp(localSdp), fp(remoteSdp)].sort().join('|');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(both)));
  return [...h.slice(0, 3)].map(b => b.toString(16).padStart(2, '0').toUpperCase()).join('-');
}
