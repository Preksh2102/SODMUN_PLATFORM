// ForgotPassword.tsx — /forgot · "Lost your code?"
// Emails a one-time link (code-recovery function). Opening it makes a fresh
// access code and signs the person in. No passwords anywhere.

import React, { useState } from 'react';
import AuthLayout from './AuthLayout';
import { requestNewCode } from '../committeeApi';

export default function ForgotPassword() {
  const params = new URLSearchParams(window.location.search);
  const [email, setEmail]   = useState(params.get('email') || '');
  const [status, setStatus] = useState<'idle' | 'loading' | 'sent'>('idle');
  const expired = params.get('error') === 'expired';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('loading');
    await requestNewCode(email);   // always "sent": never reveal who is registered
    setStatus('sent');
  };

  return (
    <AuthLayout photo="atrium">
      <style>{CSS}</style>
      {status !== 'sent' ? (
        <>
          <p className="ac-kicker">Lost your code?</p>
          <h1 className="ac-title">Get a new one</h1>
          <p className="ac-sub">
            {expired
              ? 'That link has expired or was already used. Enter your email for a fresh one.'
              : 'Enter the email you registered with. We’ll send a link that makes you a new access code and signs you in.'}
          </p>
          <form onSubmit={submit} className="ac-form">
            <label className="ac-field">
              <span>Email</span>
              <input type="email" name="email" autoComplete="username" placeholder="you@school.edu"
                value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
            </label>
            <button type="submit" className="ac-btn" disabled={status === 'loading'}>
              {status === 'loading' ? 'Sending…' : 'Email me a link'}
            </button>
          </form>
          <a href="/login" className="ac-back">← Back to sign in</a>
        </>
      ) : (
        <>
          <div className="ac-mail" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>
          </div>
          <h1 className="ac-title">Check your inbox</h1>
          <p className="ac-sub">
            If <strong>{email.trim()}</strong> is registered, a link is on its way. It works once and expires in an hour.
            Your current code keeps working until you open it.
          </p>
          <ul className="ac-steps">
            <li><b>1</b>Open the email from SODMUN</li>
            <li><b>2</b>Tap <em>Make my new code</em></li>
            <li><b>3</b>Save the code. You’re signed in</li>
          </ul>
          <p className="ac-small">Nothing after a few minutes? Check spam, or <button className="ac-linkbtn" onClick={() => setStatus('idle')}>try again</button>.</p>
          <a href="/login" className="ac-back">← Back to sign in</a>
        </>
      )}
    </AuthLayout>
  );
}

// Shared by /forgot and /reset.
export const CSS = `
  .ac-kicker { font-family:var(--mono); font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:var(--accent); margin:0 0 10px; }
  .ac-title { font-size:48px; font-weight:400; letter-spacing:-0.5px; color:var(--text-primary); margin:0 0 8px; line-height:1.05; }
  .ac-sub { font-size:15px; line-height:1.55; color:var(--text-muted); margin:0 0 28px; max-width:38ch; }
  .ac-sub strong { color:var(--text-primary); font-weight:500; }
  .ac-form { display:flex; flex-direction:column; gap:12px; width:100%; }
  .ac-field { display:flex; flex-direction:column; gap:8px; }
  .ac-field span { font-size:12px; font-weight:500; color:var(--text-secondary); }
  .ac-field input { width:100%; padding:13px 16px; border:1px solid var(--border-strong); border-radius:12px; font:500 14px var(--sans); color:var(--text-primary); background:var(--bg-input); outline:none; }
  .ac-field input:focus { border-color:var(--accent); }
  .ac-btn { width:100%; height:48px; border:0; border-radius:99px; background:var(--accent); color:#fff; font:500 14px var(--sans); cursor:pointer; margin-top:4px; display:inline-flex; align-items:center; justify-content:center; gap:8px; text-decoration:none; }
  .ac-btn:disabled { opacity:.6; cursor:default; }
  .ac-btn--ghost { background:transparent; color:var(--text-primary); box-shadow:inset 0 0 0 1px var(--border-strong); }
  .ac-back { margin-top:22px; font-size:13px; color:var(--text-muted); text-decoration:none; align-self:flex-start; }
  .ac-back:hover { color:var(--text-primary); }
  .ac-mail { width:48px; height:48px; border-radius:14px; display:grid; place-items:center; background:rgba(34,197,94,0.1); color:var(--accent); margin-bottom:20px; }
  .ac-steps { list-style:none; margin:0 0 20px; padding:0; display:flex; flex-direction:column; gap:10px; }
  .ac-steps li { display:flex; align-items:center; gap:12px; font-size:14px; color:var(--text-secondary); }
  .ac-steps b { width:24px; height:24px; border-radius:99px; display:grid; place-items:center; font:500 11px var(--mono); background:rgba(var(--tint),0.06); color:var(--text-primary); flex-shrink:0; }
  .ac-steps em { font-style:normal; color:var(--text-primary); }
  .ac-small { font-size:13px; color:var(--text-muted); margin:0; }
  .ac-linkbtn { background:none; border:0; padding:0; font:inherit; color:var(--text-secondary); text-decoration:underline; cursor:pointer; }
  .ac-code { font-family:var(--mono); font-size:34px; letter-spacing:.14em; text-align:center; padding:22px 12px; border-radius:16px; background:rgba(var(--tint),0.05); box-shadow:inset 0 0 0 1px var(--border); color:var(--text-primary); user-select:all; margin-bottom:10px; }
  .ac-note { font-size:13px; color:var(--text-muted); margin:0 0 22px; line-height:1.5; }
  .ac-row { display:flex; gap:10px; }
  .ac-row > * { flex:1; }
  .ac-spin { width:22px; height:22px; border-radius:99px; border:2px solid var(--border-strong); border-top-color:var(--accent); animation:ac-spin .8s linear infinite; margin-bottom:20px; }
  @keyframes ac-spin { to { transform:rotate(360deg); } }
`;
