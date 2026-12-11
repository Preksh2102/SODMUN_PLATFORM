// crypto.ts — the team password becomes an AES-GCM key (PBKDF2, never stored as
// text). It checks the login and seals every signalling message, so nobody
// without the password can read or forge an offer, an answer or an ICE candidate.

const enc = new TextEncoder();
const dec = new TextDecoder();
const SALT = 'sodello/v1/signal';
const ITERATIONS = 310_000;

// "sodello:ok" sealed with the right key. Decrypting it is the password check.
const VERIFIER = { iv: 'eGkCf2QxVnonwhVI', ct: 'VxpDkTQNXQy5bWa4aPixcDNe0LfiuYjwGGc=' };

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derive(password: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(SALT), iterations: ITERATIONS, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
  );
}

/** Returns the key if the password is right, otherwise null. */
export async function unlock(password: string): Promise<CryptoKey | null> {
  const key = await derive(password);
  try {
    const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(VERIFIER.iv) }, key, unb64(VERIFIER.ct));
    return dec.decode(out) === 'sodello:ok' ? key : null;
  } catch { return null; }
}

export async function exportKey(key: CryptoKey) { return b64(new Uint8Array(await crypto.subtle.exportKey('raw', key))); }
export async function importKey(raw: string) {
  return crypto.subtle.importKey('raw', unb64(raw), { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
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

/** A short code from both DTLS fingerprints. Same on both phones = nobody in the middle. */
export async function safetyCode(localSdp: string, remoteSdp: string) {
  const fp = (sdp: string) => (sdp.match(/a=fingerprint:\S+ (\S+)/) || [])[1] || '';
  const both = [fp(localSdp), fp(remoteSdp)].sort().join('|');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(both)));
  return [...h.slice(0, 3)].map(b => b.toString(16).padStart(2, '0').toUpperCase()).join('-');
}
