// Admin.tsx — admin-only tools: people & roles, access codes, invites, new-code links.
// Everything privileged goes through the access-codes edge function, which
// checks the caller is an Admin; this page only hides itself from others.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './api';
import { useAuth } from './AuthContext';
import { accessCodesAction, requestNewCode } from './committeeApi';

type Person = {
  id: string; email: string; role: string; committee: string; delegation: string | null;
  onboarded: boolean | null; soddy_uses: number | null; last_sign_in_at: string | null;
};
type Row = { email: string; delegation: string; committee: string; role: string; issue?: string };
type Result = { email: string; status: string; code?: string; emailed?: boolean; error?: string };

const ROLES = ['Delegate', 'Chair', 'Admin'];
const BATCH = 25;

const ago = (ts: string | null) => {
  if (!ts) return 'Never';
  const s = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// Minimal CSV parser (quoted fields, commas, newlines)
function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const guess = (headers: string[], tests: ((h: string) => boolean)[]) => {
  for (const t of tests) { const i = headers.findIndex(h => t(h.toLowerCase().trim())); if (i >= 0) return i; }
  return -1;
};
const toCsv = (rows: (string | number | boolean | undefined)[][]) =>
  rows.map(r => r.map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');

export default function Admin() {
  const { user } = useAuth();
  const [me, setMe] = useState<any>(null);
  const [tab, setTab] = useState<'people' | 'invite' | 'tools'>('people');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const flash = (text: string, error = false) => { setNotice({ text, error }); setTimeout(() => setNotice(null), 5000); };

  useEffect(() => {
    if (!user) return;
    supabase.from('users').select('id, role, committee').eq('id', user.id).single().then(({ data }) => setMe(data));
  }, [user?.id]);

  if (me && me.role !== 'Admin') {
    return (
      <div className="container">
        <div className="poi-empty"><strong>Admins only</strong>This page is for the SODMUN secretariat.</div>
      </div>
    );
  }

  return (
    <div className="container ad">
      <style>{CSS}</style>
      <header className="page-head">
        <div>
          <p className="page-head__eyebrow">Secretariat · Admin</p>
          <h1 className="page-head__title">Admin</h1>
          <p className="page-head__sub">People and roles, access codes, invites and new-code links.</p>
        </div>
      </header>

      {notice && <div className={`poi-notice${notice.error ? ' is-error' : ''}`} role="status">{notice.text}</div>}

      <div className="ad-tabs" role="tablist">
        {(['people', 'invite', 'tools'] as const).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} className="poi-tab" onClick={() => setTab(t)}>
            {t === 'people' ? 'People' : t === 'invite' ? 'Invite delegates' : 'Tools'}
          </button>
        ))}
      </div>

      {tab === 'people' && <People meId={me?.id} flash={flash} />}
      {tab === 'invite' && <Invite flash={flash} />}
      {tab === 'tools' && <Tools flash={flash} />}
    </div>
  );
}

// ── People ────────────────────────────────────────────────────────────────
function People({ meId, flash }: { meId?: string; flash: (t: string, e?: boolean) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [q, setQ] = useState('');
  const [committee, setCommittee] = useState('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState<{ name: string; email: string; code: string } | null>(null);
  const [editing, setEditing] = useState<Person | null>(null);

  const load = async () => {
    try { setPeople((await accessCodesAction<{ people: Person[] }>('people')).people); }
    catch (e: any) { flash(e.message, true); setPeople([]); }
  };
  useEffect(() => { load(); }, []);

  const committees = useMemo(() => Array.from(new Set((people || []).map(p => p.committee).filter(Boolean))).sort(), [people]);
  const list = (people || []).filter(p =>
    (committee === 'all' || p.committee === committee) &&
    (!q.trim() || `${p.delegation ?? ''} ${p.email} ${p.role} ${p.committee}`.toLowerCase().includes(q.trim().toLowerCase())));

  const stats = useMemo(() => {
    const ps = people || [];
    return [
      { label: 'People', value: ps.length },
      { label: 'Delegates', value: ps.filter(p => p.role === 'Delegate').length },
      { label: 'Chairs & admins', value: ps.filter(p => p.role !== 'Delegate').length },
      { label: 'Never signed in', value: ps.filter(p => !p.last_sign_in_at).length },
    ];
  }, [people]);

  const name = (p: Person) => p.delegation || p.role;

  const newCode = async (p: Person, send: boolean) => {
    if (!window.confirm(`${send ? 'Email' : 'Show'} a new access code for ${name(p)}? Their current code stops working.`)) return;
    setBusy(p.id);
    try {
      const r = await accessCodesAction<{ code: string; email: string; emailed: boolean; error?: string }>('reset', { user_id: p.id, send });
      if (send && r.emailed) flash(`New code emailed to ${r.email}.`);
      else if (send) { flash(`Code changed but the email failed: ${r.error}. Showing it instead.`, true); setShown({ name: name(p), email: r.email, code: r.code }); }
      else setShown({ name: name(p), email: r.email, code: r.code });
    } catch (e: any) { flash(e.message, true); }
    setBusy(null);
  };

  const resetLink = async (p: Person) => {
    if (!window.confirm(`Email ${p.email} a link to make their own new access code? Their current code keeps working until they open it.`)) return;
    await requestNewCode(p.email);
    flash(`New-code link sent to ${p.email}.`);
  };

  return (
    <>
      <section className="ad-stats">
        {stats.map(s => (
          <div key={s.label} className="ad-stat"><span>{s.label}</span><strong>{people ? s.value : '–'}</strong></div>
        ))}
      </section>

      <div className="ad-filters">
        <input className="dark-input ad-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, role" aria-label="Search people" />
        <div className="ad-chips">
          {['all', ...committees].map(c => (
            <button key={c} className={`ad-chip${committee === c ? ' is-on' : ''}`} onClick={() => setCommittee(c)}>{c === 'all' ? 'All' : c}</button>
          ))}
        </div>
      </div>

      <section className="ad-card">
        {!people && <p className="poi-empty">Loading…</p>}
        {people && list.length === 0 && <div className="poi-empty"><strong>No one here</strong>Try another filter, or invite delegates.</div>}
        <ul className="ad-people">
          {list.map(p => (
            <li key={p.id}>
              <span className="ad-person">
                <strong>{name(p)}{p.id === meId && <em> · you</em>}</strong>
                <small>{p.email}</small>
              </span>
              <span className="ad-meta">
                <span className={`ad-role ad-role--${p.role.toLowerCase()}`}>{p.role}</span>
                <span className="ad-committee">{p.committee}</span>
                <span className={`ad-seen${p.last_sign_in_at ? '' : ' is-never'}`}>{ago(p.last_sign_in_at)}</span>
              </span>
              <span className="ad-actions">
                <button className="ad-btn ad-btn--primary" disabled={busy === p.id} onClick={() => newCode(p, true)} title="Generate a new code and email it">Email code</button>
                <button className="ad-btn" disabled={busy === p.id} onClick={() => newCode(p, false)} title="Generate a new code and show it here">Show code</button>
                <button className="ad-btn" onClick={() => resetLink(p)} title="Email them a one-time link to make a new code">Send link</button>
                <button className="ad-btn" onClick={() => setEditing(p)}>Edit</button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {shown && (
        <div className="overlay" onClick={() => setShown(null)}>
          <div className="modal da-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label={`New access code for ${shown.name}`}>
            <h2>New code for {shown.name}</h2>
            <p className="da-modal__sub">They sign in with <strong>{shown.email}</strong> and this code. It’s only shown now.</p>
            <div className="da-code">{shown.code}</div>
            <div className="da-modal__actions">
              <button className="primary-btn" onClick={() => navigator.clipboard.writeText(shown.code).catch(() => {})}>Copy code</button>
              <button className="logout-btn" style={{ marginTop: 0, height: 44 }} onClick={() => setShown(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <EditPerson person={editing} committees={committees} isSelf={editing.id === meId}
          onClose={() => setEditing(null)}
          onSaved={p => { setPeople(prev => (prev || []).map(x => x.id === p.id ? { ...x, ...p } : x)); setEditing(null); flash('Saved.'); }}
          onError={m => flash(m, true)} />
      )}
    </>
  );
}

function EditPerson({ person, committees, isSelf, onClose, onSaved, onError }: {
  person: Person; committees: string[]; isSelf: boolean;
  onClose: () => void; onSaved: (p: Person) => void; onError: (m: string) => void;
}) {
  const [role, setRole] = useState(person.role);
  const [committee, setCommittee] = useState(person.committee);
  const [delegation, setDelegation] = useState(person.delegation || '');
  const [saving, setSaving] = useState(false);
  const roles = ROLES.includes(person.role) ? ROLES : [person.role, ...ROLES];

  const save = async () => {
    setSaving(true);
    try { onSaved((await accessCodesAction<{ person: Person }>('update_person', { user_id: person.id, role, committee, delegation })).person); }
    catch (e: any) { onError(e.message); }
    setSaving(false);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal ad-edit" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Edit ${person.email}`}>
        <h2>Edit person</h2>
        <p className="da-modal__sub">{person.email}</p>
        <label className="poi-field"><span>Role</span>
          <select className="dark-input" value={role} onChange={e => setRole(e.target.value)} disabled={isSelf}>
            {roles.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label className="poi-field"><span>Committee</span>
          <input className="dark-input" list="ad-committees" value={committee} onChange={e => setCommittee(e.target.value)} />
          <datalist id="ad-committees">{committees.map(c => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="poi-field"><span>Delegation</span>
          <input className="dark-input" value={delegation} onChange={e => setDelegation(e.target.value)} placeholder="e.g. Germany (blank for chairs)" />
        </label>
        <div className="da-modal__actions">
          <button className="primary-btn" disabled={saving || !committee.trim()} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
          <button className="logout-btn" style={{ marginTop: 0, height: 44 }} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── Invite ────────────────────────────────────────────────────────────────
function Invite({ flash }: { flash: (t: string, e?: boolean) => void }) {
  const [raw, setRaw] = useState('');
  const [map, setMap] = useState({ email: -1, delegation: -1, committee: -1, role: -1 });
  const [send, setSend] = useState(true);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const table = useMemo(() => parseCsv(raw), [raw]);
  const headers = table[0] || [];

  // Guess columns whenever a new sheet is pasted
  useEffect(() => {
    if (!headers.length) return;
    setMap({
      email: guess(headers, [h => h === 'email', h => h === 'email address', h => h.includes('email') && !h.includes('coordinator')]),
      delegation: guess(headers, [h => h === 'delegation', h => h.includes('delegation') && !h.includes('organisation'), h => h.includes('country') && !h.includes('residence')]),
      committee: guess(headers, [h => h === 'committee', h => h.includes('allocated'), h => h.includes('committee') && !h.includes('preference')]),
      role: guess(headers, [h => h === 'role']),
    });
  }, [headers.join('\u0001')]);

  const rows: Row[] = useMemo(() => {
    const seen = new Set<string>();
    return table.slice(1).map(r => {
      const email = (r[map.email] ?? '').trim().toLowerCase();
      const row: Row = {
        email,
        delegation: (r[map.delegation] ?? '').trim(),
        committee: (r[map.committee] ?? '').trim(),
        role: (map.role >= 0 ? (r[map.role] ?? '').trim() : '') || 'Delegate',
      };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) row.issue = 'Invalid email';
      else if (seen.has(email)) row.issue = 'Duplicate';
      else if (!row.committee) row.issue = 'No committee';
      seen.add(email);
      return row;
    });
  }, [table, map]);
  const ready = rows.filter(r => !r.issue);

  const run = async (only?: Row[]) => {
    const batch = only ?? ready;
    if (!batch.length) return;
    const verb = send ? 'create accounts and email codes to' : 'create accounts (codes shown, not emailed) for';
    if (!window.confirm(`This will ${verb} ${batch.length} ${batch.length === 1 ? 'person' : 'people'}. Existing accounts get a new code. Continue?`)) return;
    setRunning(true); setDone(0); setResults([]);
    const all: Result[] = [];
    for (let i = 0; i < batch.length; i += BATCH) {
      const chunk = batch.slice(i, i + BATCH);
      try {
        const r = await accessCodesAction<{ results: Result[] }>('issue', { people: chunk, send });
        all.push(...r.results);
      } catch (e: any) {
        all.push(...chunk.map(c => ({ email: c.email, status: 'error', error: e.message })));
      }
      setDone(Math.min(i + BATCH, batch.length)); setResults([...all]);
    }
    setRunning(false);
    const failed = all.filter(r => r.status === 'error' || (send && !r.emailed)).length;
    flash(failed ? `${all.length - failed} done, ${failed} need attention.` : `All ${all.length} done.`, failed > 0);
  };

  const download = () => {
    const header = ['email', 'status', 'emailed', 'error', ...(send ? [] : ['code'])];
    const body = results.map(r => [r.email, r.status, r.emailed ? 'yes' : 'no', r.error ?? '', ...(send ? [] : [r.code ?? ''])]);
    const url = URL.createObjectURL(new Blob([toCsv([header, ...body])], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `sodmun-invites-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const failedRows = results.filter(r => r.status === 'error' || (send && !r.emailed))
    .map(r => rows.find(x => x.email === r.email)).filter(Boolean) as Row[];

  return (
    <section className="ad-card ad-invite">
      <ol className="ad-steps">
        <li>
          <h3>1. Add the list</h3>
          <p>Paste from Google Sheets or upload a CSV. Needs email and committee; delegation and role are optional.</p>
          <textarea className="dark-input" rows={5} value={raw} onChange={e => setRaw(e.target.value)} placeholder={'email,delegation,committee\nalex@school.edu,Germany,WHO'} />
          <button className="ad-btn" onClick={() => fileRef.current?.click()}>Upload CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv,.tsv,text/plain" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) setRaw(await f.text()); }} />
        </li>

        {headers.length > 0 && (
          <li>
            <h3>2. Match the columns</h3>
            <div className="ad-map">
              {(['email', 'delegation', 'committee', 'role'] as const).map(k => (
                <label key={k} className="poi-field"><span>{k[0].toUpperCase() + k.slice(1)}{k === 'role' ? ' (optional)' : ''}</span>
                  <select className="dark-input" value={map[k]} onChange={e => setMap(m => ({ ...m, [k]: Number(e.target.value) }))}>
                    <option value={-1}>{k === 'role' ? 'Everyone is a Delegate' : '— choose —'}</option>
                    {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </li>
        )}

        {rows.length > 0 && (
          <li>
            <h3>3. Check ({ready.length} ready{rows.length - ready.length ? `, ${rows.length - ready.length} skipped` : ''})</h3>
            <div className="ad-preview">
              <table>
                <thead><tr><th>Email</th><th>Delegation</th><th>Committee</th><th>Role</th><th></th></tr></thead>
                <tbody>
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i} className={r.issue ? 'is-bad' : ''}>
                      <td>{r.email || '—'}</td><td>{r.delegation || '—'}</td><td>{r.committee || '—'}</td><td>{r.role}</td><td>{r.issue ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </li>
        )}

        {ready.length > 0 && (
          <li>
            <h3>4. Send</h3>
            <label className="ad-check"><input type="checkbox" checked={send} onChange={e => setSend(e.target.checked)} /> Email each person their code through Loops</label>
            <div className="ad-run">
              <button className="ad-btn" disabled={running} onClick={() => run(ready.slice(0, 1))}>Try with the first person</button>
              <button className="primary-btn" disabled={running} onClick={() => run()}>{send ? `Create & email ${ready.length}` : `Create ${ready.length} accounts`}</button>
            </div>
            {(running || results.length > 0) && (
              <div className="ad-progress">
                <div className="ad-bar"><i style={{ width: `${(done / Math.max(1, running ? ready.length : results.length)) * 100}%` }} /></div>
                <span>{running ? `Working… ${done}` : `${results.length} processed`}</span>
              </div>
            )}
            {results.length > 0 && !running && (
              <div className="ad-run">
                <button className="ad-btn" onClick={download}>Download results</button>
                {failedRows.length > 0 && <button className="ad-btn" onClick={() => run(failedRows)}>Retry {failedRows.length} failed</button>}
              </div>
            )}
            {!send && results.length > 0 && <p className="ad-warn">The results file contains access codes. Share it carefully and delete it after use.</p>}
          </li>
        )}
      </ol>
    </section>
  );
}

// ── Tools ─────────────────────────────────────────────────────────────────
function Tools({ flash }: { flash: (t: string, e?: boolean) => void }) {
  const [email, setEmail] = useState('');
  return (
    <div className="ad-tools">
      <section className="ad-card ad-tool">
        <h3>Send a new-code link</h3>
        <p>Emails a one-time link. Opening it gives them a fresh access code and signs them in. Same as “Lost your code?” on the sign-in page; one email per person every 2 minutes.</p>
        <form onSubmit={async e => { e.preventDefault(); if (!email.trim()) return; await requestNewCode(email); flash(`Link sent to ${email.trim()} (if that account exists).`); setEmail(''); }}>
          <input className="dark-input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" aria-label="Email" />
          <button className="primary-btn" disabled={!email.trim()}>Send</button>
        </form>
      </section>
      <section className="ad-card ad-tool">
        <h3>Shortcuts</h3>
        <ul className="ad-links">
          <li><Link to="/announcements">Post an announcement or poll</Link></li>
          <li><Link to="/pois">POIs in your committee</Link></li>
          <li><Link to="/resolutions">Resolutions in your committee</Link></li>
          <li><a href="https://app.loops.so/transactional" target="_blank" rel="noopener">Loops emails</a></li>
          <li><a href="https://supabase.com/dashboard/project/afnzefqlcldvjemnjnni" target="_blank" rel="noopener">Supabase project</a></li>
        </ul>
      </section>
    </div>
  );
}

const CSS = `
  .ad-tabs { display:flex; gap:4px; border-bottom:1px solid var(--border); margin-bottom:20px; }
  .ad-tabs .poi-tab { display:inline-flex; align-items:center; padding:10px 14px; border:0; background:none; font-size:13.5px; color:var(--text-muted); cursor:pointer; border-bottom:2px solid transparent; margin-bottom:-1px; }
  .ad-tabs .poi-tab[aria-selected="true"] { color:var(--text-primary); border-bottom-color:var(--green); }
  .ad-stats { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:12px; margin-bottom:16px; }
  .ad-stat { padding:16px 18px; border-radius:14px; border:1px solid var(--border); background:var(--bg-surface); display:flex; flex-direction:column; gap:8px; }
  .ad-stat span { font-size:11.5px; letter-spacing:.08em; text-transform:uppercase; color:var(--text-muted); }
  .ad-stat strong { font-family:var(--display); font-weight:400; font-size:40px; line-height:1; color:var(--text-primary); }
  .ad-filters { display:flex; flex-direction:column; gap:10px; margin-bottom:14px; }
  .ad-search { margin:0; max-width:420px; }
  .ad-chips { display:flex; flex-wrap:wrap; gap:6px; }
  .ad-chip { height:30px; padding:0 12px; border-radius:99px; border:0; background:rgba(var(--tint),0.06); color:var(--text-secondary); font-size:12.5px; cursor:pointer; }
  .ad-chip.is-on { background:var(--green); color:#fff; }
  .ad-card { border:1px solid var(--border); background:var(--bg-surface); border-radius:16px; overflow:hidden; }
  .ad-people { list-style:none; margin:0; padding:0; }
  .ad-people li { display:grid; grid-template-columns:minmax(180px, 1.3fr) minmax(200px, 1fr) auto; gap:12px; align-items:center; padding:12px 18px; border-bottom:1px solid var(--border); }
  .ad-people li:last-child { border-bottom:0; }
  .ad-person { min-width:0; display:flex; flex-direction:column; }
  .ad-person strong { font-size:14px; font-weight:500; color:var(--text-primary); }
  .ad-person em { font-style:normal; color:var(--text-muted); font-weight:400; }
  .ad-person small { font-size:12.5px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .ad-meta { display:flex; gap:8px; align-items:center; flex-wrap:wrap; font-size:12.5px; color:var(--text-muted); }
  .ad-role { padding:2px 9px; border-radius:99px; font-size:11.5px; font-weight:500; background:rgba(var(--tint),0.06); color:var(--text-secondary); }
  .ad-role--admin { background:var(--accent-soft); color:var(--green-2); }
  .ad-role--chair { background:rgba(99,102,241,0.12); color:#7C83F2; }
  .ad-seen.is-never { color:#F59E0B; }
  .ad-actions { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
  .ad-btn { height:32px; padding:0 12px; border-radius:99px; border:0; box-shadow:inset 0 0 0 1px var(--border-strong); background:transparent; color:var(--text-primary); font-size:12.5px; cursor:pointer; white-space:nowrap; }
  .ad-btn:hover:not(:disabled) { background:var(--ink); color:var(--bg); box-shadow:none; }
  .ad-btn:disabled { opacity:.4; cursor:default; }
  .ad-btn--primary { background:var(--green); color:#fff; box-shadow:none; }
  .ad-edit { max-width:440px; display:flex; flex-direction:column; gap:4px; }
  .ad-edit .poi-field { margin-bottom:10px; }

  .ad-invite { padding:6px 0; }
  .ad-steps { list-style:none; margin:0; padding:0; }
  .ad-steps > li { padding:18px 20px; border-bottom:1px solid var(--border); display:flex; flex-direction:column; gap:10px; }
  .ad-steps > li:last-child { border-bottom:0; }
  .ad-steps h3 { font-family:var(--sans); font-size:15px; font-weight:500; color:var(--text-primary); }
  .ad-steps p { font-size:13.5px; color:var(--text-muted); }
  .ad-steps textarea { margin:0; font-family:var(--mono); font-size:12.5px; }
  .ad-steps .ad-btn { align-self:flex-start; }
  .ad-map { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:10px; }
  .ad-map .poi-field { margin:0; }
  .ad-preview { max-height:340px; overflow:auto; border:1px solid var(--border); border-radius:10px; }
  .ad-preview table { width:100%; border-collapse:collapse; font-size:12.5px; }
  .ad-preview th, .ad-preview td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--border); white-space:nowrap; }
  .ad-preview th { position:sticky; top:0; background:var(--bg-3); color:var(--text-muted); font-weight:500; }
  .ad-preview tr.is-bad td { color:#EF4444; }
  .ad-check { display:flex; align-items:center; gap:8px; font-size:14px; color:var(--text-primary); }
  .ad-check input { width:auto; margin:0; }
  .ad-run { display:flex; gap:10px; flex-wrap:wrap; }
  .ad-progress { display:flex; align-items:center; gap:12px; font-size:12.5px; color:var(--text-muted); }
  .ad-bar { flex:1; max-width:360px; height:6px; border-radius:99px; background:rgba(var(--tint),0.08); overflow:hidden; }
  .ad-bar i { display:block; height:100%; background:var(--green); transition:width .3s; }
  .ad-warn { color:#F59E0B !important; }

  .ad-tools { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:16px; }
  .ad-tool { padding:20px; display:flex; flex-direction:column; gap:10px; }
  .ad-tool h3 { font-family:var(--sans); font-size:15px; font-weight:500; color:var(--text-primary); }
  .ad-tool p { font-size:13.5px; color:var(--text-muted); }
  .ad-tool form { display:flex; gap:8px; }
  .ad-tool form input { margin:0; flex:1; }
  .ad-links { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; font-size:14px; }
  .ad-links a { color:var(--green-2); }

  @media (max-width: 900px) {
    .ad-stats { grid-template-columns:repeat(2, minmax(0,1fr)); }
    .ad-people li { grid-template-columns:1fr; }
    .ad-actions { justify-content:flex-start; }
    .ad-map, .ad-tools { grid-template-columns:1fr; }
  }
`;
