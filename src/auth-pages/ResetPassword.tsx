// ResetPassword.tsx — /reset#token_hash=…  (the link from the "new access code" email)
// Verifies the one-time link, which signs the person in, then swaps their access
// code for a fresh one and shows it once. Chrome is offered the new code to save.

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../api';
import AuthLayout from './AuthLayout';
import { redeemNewCode } from '../committeeApi';
import { offerToSave } from '../accessCode';
import { CSS } from './ForgotPassword';

type State =
  | { kind: 'working' }
  | { kind: 'done'; code: string; email: string; next: string }
  | { kind: 'expired' }
  | { kind: 'error'; message: string };

export default function ResetPassword() {
  const [state, setState] = useState<State>({ kind: 'working' });
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token_hash');
    history.replaceState(null, '', window.location.pathname);   // the token is single-use; drop it from the address bar
    if (!token) { setState({ kind: 'expired' }); return; }

    (async () => {
      const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: 'recovery' });
      if (error) { setState({ kind: 'expired' }); return; }
      try {
        const r = await redeemNewCode();
        const next = r.role === 'Delegate' && !r.onboarded ? '/welcome' : '/';
        setState({ kind: 'done', code: r.code, email: r.email, next });
        offerToSave(r.email, r.code);
      } catch (e: any) {
        setState({ kind: 'error', message: e.message || 'Couldn’t make a new code.' });
      }
    })();
  }, []);

  return (
    <AuthLayout photo="atrium">
      <style>{CSS}</style>

      {state.kind === 'working' && (
        <>
          <div className="ac-spin" aria-hidden="true" />
          <h1 className="ac-title">Making your code…</h1>
          <p className="ac-sub">One moment.</p>
        </>
      )}

      {state.kind === 'done' && (
        <>
          <p className="ac-kicker">You’re signed in</p>
          <h1 className="ac-title">Your new code</h1>
          <p className="ac-sub">For <strong>{state.email}</strong>. Your old code has stopped working. Save this one: it’s only shown now.</p>
          <div className="ac-code" aria-label="New access code">{state.code}</div>
          <p className="ac-note">Not case sensitive; the dash is optional. If Chrome asks to save it, say yes.</p>
          <div className="ac-row">
            <button className="ac-btn ac-btn--ghost" onClick={async () => { try { await navigator.clipboard.writeText(state.code); setCopied(true); } catch {} }}>
              {copied ? 'Copied' : 'Copy code'}
            </button>
            <a className="ac-btn" href={state.next}>Continue</a>
          </div>
        </>
      )}

      {state.kind === 'expired' && (
        <>
          <p className="ac-kicker">Link expired</p>
          <h1 className="ac-title">That link’s used up</h1>
          <p className="ac-sub">New-code links work once and last an hour. Ask for another and use the newest email.</p>
          <a className="ac-btn" href="/forgot?error=expired">Send me a new link</a>
          <a href="/login" className="ac-back">← Back to sign in</a>
        </>
      )}

      {state.kind === 'error' && (
        <>
          <h1 className="ac-title">Something went wrong</h1>
          <p className="ac-sub">{state.message}</p>
          <a className="ac-btn" href="/forgot">Try again</a>
          <a href="/login" className="ac-back">← Back to sign in</a>
        </>
      )}
    </AuthLayout>
  );
}
