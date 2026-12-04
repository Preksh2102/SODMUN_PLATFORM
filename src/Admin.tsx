// Admin.tsx — admin-only tools: people & roles, access codes, invites, chat filter & slowmode.
// Everything privileged goes through the access-codes edge function, which
// checks the caller is an Admin; this page only hides itself from others.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from './api';
import { useAuth } from './AuthContext';
import { accessCodesAction } from './committeeApi';
import { censorText, makeLists, reloadWordFilter, type BannedWord } from './wordFilter';
import { ROLES, isAdminRole, displayName, roleLabel } from './people';
import { useCommittees, matchCommittee, type Committee } from './committees';
import { AdminSoddyPanel } from './SoddySwitch';

type Person = {
  id: string; email: string; role: string; committee: string; delegation: string | null;
  full_name: string | null; position: string | null;
  onboarded: boolean | null; soddy_uses: number | null; last_sign_in_at: string | null;
};
type Row = { email: string; name: string; position: string; delegation: string; committee: string; role: string; issue?: string };
const POSITIONS = ['Head Chair', 'Co Chair', 'Judge', 'Secretary-General', 'Deputy Secretary-General', 'Under-Secretary-General'];
const ROLE_GROUPS = [
  { id: 'all', label: 'Everyone', test: (_: Person) => true },
  { id: 'chairs', label: 'Chairs', test: (p: Person) => p.role === 'Chair' },
  { id: 'delegates', label: 'Delegates', test: (p: Person) => p.role === 'Delegate' },
  { id: 'sec', label: 'Secretariat', test: (p: Person) => isAdminRole(p.role) },
] as const;
type Result = { email: string; status: string; code?: string; emailed?: boolean; error?: string };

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
  const [tab, setTab] = useState<'people' | 'invite' | 'filter' | 'tools'>('people');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const flash = (text: string, error = false) => { setNotice({ text, error }); setTimeout(() => setNotice(null), 5000); };

  useEffect(() => {
    if (!user) return;
    supabase.from('users').select('id, role, committee').eq('id', user.id).single().then(({ data }) => setMe(data));
  }, [user?.id]);

  if (me && !isAdminRole(me.role)) {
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
          <p className="page-head__sub">Everyone on the platform: names, roles, committees and access codes. Plus invites and the chat filter.</p>
        </div>
      </header>

      {notice && <div className={`poi-notice${notice.error ? ' is-error' : ''}`} role="status">{notice.text}</div>}

      <div className="ad-tabs" role="tablist">
        {(['people', 'invite', 'filter', 'tools'] as const).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} className="poi-tab" onClick={() => setTab(t)}>
            {t === 'people' ? 'People' : t === 'invite' ? 'Add people' : t === 'filter' ? 'Chat filter & slowmode' : 'Tools'}
          </button>
        ))}
      </div>

      {tab === 'people' && <People meId={me?.id} flash={flash} />}
      {tab === 'invite' && <><AddOne flash={flash} /><Invite flash={flash} /></>}
      {tab === 'filter' && <ChatFilter flash={flash} />}
      {tab === 'tools' && <Tools />}
    </div>
  );
}

// ── People ────────────────────────────────────────────────────────────────
function People({ meId, flash }: { meId?: string; flash: (t: string, e?: boolean) => void }) {
  const committeeList = useCommittees();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<(typeof ROLE_GROUPS)[number]['id']>('all');
  const [committee, setCommittee] = useState('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState<{ name: string; email: string; code: string } | null>(null);
  const [editing, setEditing] = useState<Person | null>(null);

  const load = async () => {
    try { setPeople((await accessCodesAction<{ people: Person[] }>('people')).people); }
    catch (e: any) { flash(e.message, true); setPeople([]); }
  };
  useEffect(() => { load(); }, []);

  const inGroup = ROLE_GROUPS.find(g => g.id === group)!.test;
  const needle = q.trim().toLowerCase();
  const list = (people || [])
    .filter(p => inGroup(p) && (committee === 'all' || p.committee === committee))
    .filter(p => !needle || [p.full_name, p.position, p.delegation, p.email, p.role, p.committee].join(' ').toLowerCase().includes(needle))
    .sort((x, y) => {
      const cx = committeeList.find(c => c.code === x.committee)?.sort ?? 999, cy = committeeList.find(c => c.code === y.committee)?.sort ?? 999;
      return cx - cy || x.role.localeCompare(y.role) || (x.position || '').localeCompare(y.position || '') || displayName(x).localeCompare(displayName(y));
    });

  const stats = useMemo(() => {
    const ps = people || [];
    return [
      { label: 'People', value: ps.length },
      { label: 'Chairs', value: ps.filter(p => p.role === 'Chair').length },
      { label: 'Delegates', value: ps.filter(p => p.role === 'Delegate').length },
      { label: 'Never signed in', value: ps.filter(p => !p.last_sign_in_at).length },
    ];
  }, [people]);

  const newCode = async (p: Person, send: boolean) => {
    if (!window.confirm(`${send ? 'Email' : 'Show'} a new access code for ${displayName(p)}? Their current code stops working.`)) return;
    setBusy(p.id);
    try {
      const r = await accessCodesAction<{ code: string; email: string; emailed: boolean; error?: string }>('reset', { user_id: p.id, send });
      if (send && r.emailed) flash(`New code emailed to ${r.email}.`);
      else if (send) { flash(`Code changed but the email failed: ${r.error}. Showing it instead.`, true); setShown({ name: displayName(p), email: r.email, code: r.code }); }
      else setShown({ name: displayName(p), email: r.email, code: r.code });
    } catch (e: any) { flash(e.message, true); }
    setBusy(null);
  };

  const download = () => {
    const header = ['name', 'role', 'position', 'committee', 'delegation', 'email', 'last_sign_in'];
    const body = list.map(p => [p.full_name ?? '', p.role, p.position ?? '', p.committee, p.delegation ?? '', p.email, p.last_sign_in_at ?? '']);
    const url = URL.createObjectURL(new Blob([toCsv([header, ...body])], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `sodmun-people-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="ad-stats">
        {stats.map(s => (
          <div key={s.label} className="ad-stat"><span>{s.label}</span><strong>{people ? s.value : '–'}</strong></div>
        ))}
      </section>

      <div className="ad-filters">
        <input className="dark-input ad-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, position, committee" aria-label="Search people" />
        <div className="ad-chips">
          {ROLE_GROUPS.map(g => (
            <button key={g.id} className={`ad-chip${group === g.id ? ' is-on' : ''}`} onClick={() => setGroup(g.id)}>
              {g.label}{people ? ` ${(people || []).filter(g.test).length}` : ''}
            </button>
          ))}
          <select className="dark-input ad-select" value={committee} onChange={e => setCommittee(e.target.value)} aria-label="Committee">
            <option value="all">All committees</option>
            {committeeList.map(c => <option key={c.code} value={c.code}>{c.code === c.name ? c.name : `${c.code} · ${c.name}`}</option>)}
          </select>
          <button className="ad-btn" onClick={download} disabled={!list.length}>Download list</button>
        </div>
      </div>

      <section className="ad-card">
        {!people && <p className="poi-empty">Loading…</p>}
        {people && list.length === 0 && <div className="poi-empty"><strong>No one here</strong>Try another filter, or add people.</div>}
        <ul className="ad-people">
          {list.map(p => (
            <li key={p.id}>
              <span className="ad-person">
                <strong>{displayName(p)}{p.id === meId && <em> · you</em>}</strong>
                <small>{p.role === 'Delegate' ? '' : `${roleLabel(p)} · `}{p.email}</small>
              </span>
              <span className="ad-meta">
                <span className={`ad-role ad-role--${p.role.toLowerCase().replace(/\s+/g, '-')}`}>{p.role}</span>
                <span className="ad-committee" title={committeeList.find(c => c.code === p.committee)?.name}>{p.committee}</span>
                <span className={`ad-seen${p.last_sign_in_at ? '' : ' is-never'}`}>{ago(p.last_sign_in_at)}</span>
              </span>
              <span className="ad-actions">
                <button className="ad-btn ad-btn--primary" disabled={busy === p.id} onClick={() => newCode(p, true)} title="Generate a new code and email it">Email code</button>
                <button className="ad-btn" disabled={busy === p.id} onClick={() => newCode(p, false)} title="Generate a new code and show it here">Show code</button>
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
        <EditPerson person={editing} committees={committeeList} isSelf={editing.id === meId}
          onClose={() => setEditing(null)}
          onSaved={p => { setPeople(prev => (prev || []).map(x => x.id === p.id ? { ...x, ...p } : x)); setEditing(null); flash('Saved.'); }}
          onRemoved={id => { setPeople(prev => (prev || []).filter(x => x.id !== id)); setEditing(null); flash('Account removed.'); }}
          onError={m => flash(m, true)} />
      )}
    </>
  );
}

function EditPerson({ person, committees, isSelf, onClose, onSaved, onRemoved, onError }: {
  person: Person; committees: Committee[]; isSelf: boolean;
  onClose: () => void; onSaved: (p: Person) => void; onRemoved: (id: string) => void; onError: (m: string) => void;
}) {
  const [role, setRole] = useState(person.role);
  const [committee, setCommittee] = useState(person.committee);
  const [fullName, setFullName] = useState(person.full_name || '');
  const [position, setPosition] = useState(person.position || '');
  const [delegation, setDelegation] = useState(person.delegation || '');
  const [saving, setSaving] = useState(false);
  const roles: string[] = (ROLES as readonly string[]).includes(person.role) ? [...ROLES] : [person.role, ...ROLES];
  const isDelegate = role === 'Delegate';

  const save = async () => {
    setSaving(true);
    try {
      onSaved((await accessCodesAction<{ person: Person }>('update_person', {
        user_id: person.id, role, committee, full_name: fullName,
        position: isDelegate ? '' : position, delegation: isDelegate ? delegation : '',
      })).person);
    } catch (e: any) { onError(e.message); }
    setSaving(false);
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${displayName(person)} (${person.email}) from the platform? Their account and sign-in are deleted. This can't be undone.`)) return;
    setSaving(true);
    try { await accessCodesAction('delete_person', { user_id: person.id }); onRemoved(person.id); }
    catch (e: any) { onError(e.message); setSaving(false); }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal ad-edit" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Edit ${person.email}`}>
        <h2>Edit person</h2>
        <p className="da-modal__sub">{person.email}</p>
        <label className="poi-field"><span>Name</span>
          <input className="dark-input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Full name" />
        </label>
        <div className="ad-two">
          <label className="poi-field"><span>Role</span>
            <select className="dark-input" value={role} onChange={e => setRole(e.target.value)} disabled={isSelf}>
              {roles.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label className="poi-field"><span>Committee</span>
            <select className="dark-input" value={committee} onChange={e => setCommittee(e.target.value)}>
              {!committees.some(c => c.code === committee) && <option value={committee}>{committee}</option>}
              {committees.map(c => <option key={c.code} value={c.code}>{c.code === c.name ? c.name : `${c.code} · ${c.name}`}</option>)}
            </select>
          </label>
        </div>
        {isDelegate ? (
          <label className="poi-field"><span>Delegation</span>
            <input className="dark-input" value={delegation} onChange={e => setDelegation(e.target.value)} placeholder="e.g. Germany" />
          </label>
        ) : (
          <label className="poi-field"><span>Position</span>
            <input className="dark-input" list="ad-positions" value={position} onChange={e => setPosition(e.target.value)} placeholder="e.g. Head Chair, Co Chair, Judge" />
            <datalist id="ad-positions">{POSITIONS.map(p => <option key={p} value={p} />)}</datalist>
          </label>
        )}
        {isSelf && <p className="ad-warn">You can’t change your own role.</p>}
        <div className="da-modal__actions">
          <button className="primary-btn" disabled={saving || !committee} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
          <button className="logout-btn" style={{ marginTop: 0, height: 44 }} onClick={onClose}>Cancel</button>
        </div>
        {!isSelf && <button className="ad-remove" disabled={saving} onClick={remove}>Remove from the platform</button>}
      </div>
    </div>
  );
}

// ── Add one person (a chair, a judge, a Sec member, a late delegate) ────────
function AddOne({ flash }: { flash: (t: string, e?: boolean) => void }) {
  const committeeList = useCommittees();
  const blank = { email: '', name: '', role: 'Chair', position: 'Head Chair', committee: '', delegation: '' };
  const [f, setF] = useState(blank);
  const [send, setSend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<{ email: string; code: string } | null>(null);
  const set = (k: keyof typeof blank) => (e: any) => setF(v => ({ ...v, [k]: e.target.value }));
  const isDelegate = f.role === 'Delegate';
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim()) && !!f.committee;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const person = { email: f.email.trim(), name: f.name, role: f.role, committee: f.committee,
        position: isDelegate ? '' : f.position, delegation: isDelegate ? f.delegation : '' };
      const r = (await accessCodesAction<{ results: Result[] }>('issue', { people: [person], send })).results[0];
      if (!r || r.status === 'error') throw new Error(r?.error || 'Could not add them.');
      const who = f.name.trim() || f.email.trim();
      if (send && r.emailed) flash(`${who} ${r.status === 'created' ? 'added' : 'updated'} and emailed their code.`);
      else if (send) { flash(`${who} saved, but the email failed: ${r.error}. Showing the code instead.`, true); setShown({ email: r.email, code: r.code! }); }
      else flash(`${who} ${r.status === 'created' ? 'added' : 'updated'}. No email sent; use “Email code” on the People tab when you’re ready.`);
      setF(v => ({ ...blank, role: v.role, position: v.position, committee: v.committee }));
    } catch (err: any) { flash(err.message, true); }
    setBusy(false);
  };

  return (
    <section className="ad-card ad-addone">
      <h3>Add one person</h3>
      <p>For chairs, judges and the Secretariat, or a late delegate. Already on the platform? Their details are updated and they get a new code.</p>
      <form onSubmit={add}>
        <div className="ad-grid">
          <label className="poi-field"><span>Email</span><input className="dark-input" type="email" value={f.email} onChange={set('email')} placeholder="name@example.com" required /></label>
          <label className="poi-field"><span>Name</span><input className="dark-input" value={f.name} onChange={set('name')} placeholder="Full name" /></label>
          <label className="poi-field"><span>Role</span>
            <select className="dark-input" value={f.role} onChange={set('role')}>{ROLES.map(r => <option key={r} value={r}>{r}</option>)}</select>
          </label>
          <label className="poi-field"><span>Committee</span>
            <select className="dark-input" value={f.committee} onChange={set('committee')} required>
              <option value="">Choose…</option>
              {committeeList.map(c => <option key={c.code} value={c.code}>{c.code === c.name ? c.name : `${c.code} · ${c.name}`}</option>)}
            </select>
          </label>
          {isDelegate ? (
            <label className="poi-field"><span>Delegation</span><input className="dark-input" value={f.delegation} onChange={set('delegation')} placeholder="e.g. Germany" /></label>
          ) : (
            <label className="poi-field"><span>Position</span>
              <input className="dark-input" list="ad-positions-add" value={f.position} onChange={set('position')} placeholder="Head Chair, Co Chair, Judge…" />
              <datalist id="ad-positions-add">{POSITIONS.map(p => <option key={p} value={p} />)}</datalist>
            </label>
          )}
        </div>
        <label className="ad-check"><input type="checkbox" checked={send} onChange={e => setSend(e.target.checked)} /> Email them their access code now</label>
        <button className="primary-btn" disabled={busy || !valid}>{busy ? 'Adding…' : send ? 'Add and email' : 'Add'}</button>
      </form>

      {shown && (
        <div className="overlay" onClick={() => setShown(null)}>
          <div className="modal da-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Access code">
            <h2>Their access code</h2>
            <p className="da-modal__sub">They sign in with <strong>{shown.email}</strong> and this code. It’s only shown now.</p>
            <div className="da-code">{shown.code}</div>
            <div className="da-modal__actions">
              <button className="primary-btn" onClick={() => navigator.clipboard.writeText(shown.code).catch(() => {})}>Copy code</button>
              <button className="logout-btn" style={{ marginTop: 0, height: 44 }} onClick={() => setShown(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ── Invite ────────────────────────────────────────────────────────────────
function Invite({ flash }: { flash: (t: string, e?: boolean) => void }) {
  const committeeList = useCommittees();
  const [raw, setRaw] = useState('');
  const [map, setMap] = useState({ email: -1, name: -1, committee: -1, role: -1, position: -1, delegation: -1 });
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
      name: guess(headers, [h => h === 'name', h => h === 'full name', h => h.includes('name') && !h.includes('school') && !h.includes('committee')]),
      position: guess(headers, [h => h === 'position', h => h === 'title', h => h.includes('position')]),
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
        name: (r[map.name] ?? '').trim(),
        position: (r[map.position] ?? '').trim(),
        delegation: (r[map.delegation] ?? '').trim(),
        committee: (r[map.committee] ?? '').trim(),
        role: (map.role >= 0 ? (r[map.role] ?? '').trim() : '') || 'Delegate',
      };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) row.issue = 'Invalid email';
      else if (seen.has(email)) row.issue = 'Duplicate';
      else if (!row.committee) row.issue = 'No committee';
      else if (committeeList.length) {
        const c = matchCommittee(committeeList, row.committee);
        if (!c) row.issue = 'Unknown committee'; else row.committee = c.code;
      }
      if (!row.issue && !(ROLES as readonly string[]).includes(row.role)) row.issue = 'Unknown role';
      seen.add(email);
      return row;
    });
  }, [table, map, committeeList]);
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
          <p>Paste from Google Sheets or upload a CSV. Needs email and committee. Name, role (Delegate, Chair, Sec Member, Admin), position and delegation are optional. Committees can be codes or names, like GA1, CSW or SC (Jr).</p>
          <textarea className="dark-input" rows={5} value={raw} onChange={e => setRaw(e.target.value)} placeholder={'email,name,role,position,committee,delegation\nalex@school.edu,Alex Lee,Delegate,,UNSC,Germany\nsam@school.edu,Sam Roy,Chair,Head Chair,GA1,'} />
          <button className="ad-btn" onClick={() => fileRef.current?.click()}>Upload CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv,.tsv,text/plain" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) setRaw(await f.text()); }} />
        </li>

        {headers.length > 0 && (
          <li>
            <h3>2. Match the columns</h3>
            <div className="ad-map">
              {(['email', 'name', 'committee', 'role', 'position', 'delegation'] as const).map(k => (
                <label key={k} className="poi-field"><span>{k[0].toUpperCase() + k.slice(1)}{k === 'email' || k === 'committee' ? '' : ' (optional)'}</span>
                  <select className="dark-input" value={map[k]} onChange={e => setMap(m => ({ ...m, [k]: Number(e.target.value) }))}>
                    <option value={-1}>{k === 'role' ? 'Everyone is a Delegate' : k === 'email' || k === 'committee' ? '— choose —' : 'None'}</option>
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
                <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Position / delegation</th><th>Committee</th><th></th></tr></thead>
                <tbody>
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i} className={r.issue ? 'is-bad' : ''}>
                      <td>{r.email || '—'}</td><td>{r.name || '—'}</td><td>{r.role}</td><td>{(r.role === 'Delegate' ? r.delegation : r.position) || '—'}</td><td>{r.committee || '—'}</td><td>{r.issue ?? ''}</td>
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

// ── Chat filter & slowmode ────────────────────────────────────────────────
// Writes go straight to the tables; RLS lets only Admins change them
// (supabase/migrations/20261130_moderation.sql).
const SLOW_KINDS = [
  { kind: 'chat', label: 'Chat messages' },
  { kind: 'poi', label: 'New E-POI chits' },
  { kind: 'poi_answer', label: 'E-POI answers' },
] as const;
const SLOW_ROLES = ['Delegate', 'Chair', 'Admin'];
const cleanWord = (w: string) => w.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '');

function ChatFilter({ flash }: { flash: (t: string, e?: boolean) => void }) {
  const [slow, setSlow] = useState<Record<string, number> | null>(null);   // "kind|role" → seconds
  const [savingSlow, setSavingSlow] = useState(false);
  const [banned, setBanned] = useState<BannedWord[] | null>(null);
  const [allowed, setAllowed] = useState<string[]>([]);
  const [missing, setMissing] = useState(false);
  const [q, setQ] = useState('');
  const [newWord, setNewWord] = useState('');
  const [newMode, setNewMode] = useState<'word' | 'sub'>('word');
  const [newSkel, setNewSkel] = useState(true);
  const [newAllowed, setNewAllowed] = useState('');
  const [sample, setSample] = useState('what the fking hell, the delegate of Niger is right');

  const load = async () => {
    const [sm, b, a] = await Promise.all([
      supabase.from('slowmode_settings').select('kind, role, seconds'),
      supabase.from('banned_words').select('word, mode, skeleton').order('word'),
      supabase.from('allowed_words').select('word').order('word'),
    ]);
    if (sm.error || b.error || a.error) { setMissing(true); return; }
    const rows = (sm.data || []) as { kind: string; role: string; seconds: number }[];
    const map: Record<string, number> = {};
    for (const k of SLOW_KINDS) for (const r of SLOW_ROLES)
      map[`${k.kind}|${r}`] = rows.find(x => x.kind === k.kind && x.role === r)?.seconds
        ?? rows.find(x => x.kind === k.kind && x.role === '*')?.seconds ?? 0;
    setSlow(map);
    setBanned((b.data || []) as BannedWord[]);
    setAllowed((a.data || []).map((r: any) => r.word));
  };
  useEffect(() => { load(); }, []);

  const saveSlow = async () => {
    if (!slow) return;
    setSavingSlow(true);
    const rows = Object.entries(slow).map(([key, seconds]) => {
      const [kind, role] = key.split('|');
      return { kind, role, seconds: Math.max(0, Math.min(3600, Math.round(seconds || 0))) };
    });
    const { error } = await supabase.from('slowmode_settings').upsert(rows, { onConflict: 'kind,role' });
    setSavingSlow(false);
    if (error) return flash(`Couldn't save slowmode: ${error.message}`, true);
    flash('Slowmode saved. It applies to the next message each person sends.');
  };

  const addBanned = async (e: React.FormEvent) => {
    e.preventDefault();
    const word = cleanWord(newWord);
    if (!word) return flash('Type a word using letters a–z.', true);
    if (banned?.some(w => w.word === word)) return flash(`“${word}” is already on the list.`, true);
    if (newMode === 'sub' && word.length <= 3 &&
        !window.confirm(`“${word}” is short. In “anywhere inside a word” mode it will also star longer, innocent words that contain it. Add it anyway?`)) return;
    const row: BannedWord = { word, mode: newMode, skeleton: newSkel };
    const { error } = await supabase.from('banned_words').insert([row]);
    if (error) return flash(`Couldn't add “${word}”: ${error.message}`, true);
    setBanned(prev => [...(prev || []), row].sort((x, y) => x.word.localeCompare(y.word)));
    setNewWord('');
    reloadWordFilter();
    flash(`“${word}” will be starred from now on.`);
  };

  const removeBanned = async (word: string) => {
    if (!window.confirm(`Stop starring “${word}”?`)) return;
    const { error } = await supabase.from('banned_words').delete().eq('word', word);
    if (error) return flash(`Couldn't remove “${word}”: ${error.message}`, true);
    setBanned(prev => (prev || []).filter(w => w.word !== word));
    reloadWordFilter();
  };

  const addAllowed = async (e: React.FormEvent) => {
    e.preventDefault();
    const word = cleanWord(newAllowed);
    if (!word) return flash('Type a word using letters a–z.', true);
    if (allowed.includes(word)) return flash(`“${word}” is already allowed.`, true);
    const { error } = await supabase.from('allowed_words').insert([{ word }]);
    if (error) return flash(`Couldn't allow “${word}”: ${error.message}`, true);
    setAllowed(prev => [...prev, word].sort());
    setNewAllowed('');
    reloadWordFilter();
    flash(`“${word}” will never be starred.`);
  };

  const removeAllowed = async (word: string) => {
    const { error } = await supabase.from('allowed_words').delete().eq('word', word);
    if (error) return flash(`Couldn't remove “${word}”: ${error.message}`, true);
    setAllowed(prev => prev.filter(w => w !== word));
    reloadWordFilter();
  };

  const tested = useMemo(() => banned ? censorText(sample, makeLists(banned, allowed)) : sample, [sample, banned, allowed]);
  const shown = (banned || []).filter(w => !q.trim() || w.word.includes(cleanWord(q)));

  if (missing) return (
    <div className="poi-empty"><strong>Not set up yet</strong>Run the slowmode, word filter and moderation migrations in Supabase, then reload this page.</div>
  );
  if (!slow || !banned) return <p className="poi-empty">Loading…</p>;

  return (
    <div className="ad-filter">
      <section className="ad-card ad-tool">
        <h3>Slowmode</h3>
        <p>Seconds each person waits between sends. 0 turns it off for that role.</p>
        <div className="ad-slow">
          <span />
          {SLOW_ROLES.map(r => <span key={r} className="ad-slow__head">{r === 'Admin' ? 'Admin / Sec' : r}</span>)}
          {SLOW_KINDS.map(k => (
            <div key={k.kind} className="ad-slow__row">
              <span className="ad-slow__label">{k.label}</span>
              {SLOW_ROLES.map(r => (
                <label key={r} className="ad-slow__cell">
                  <input type="number" min={0} max={3600} value={slow[`${k.kind}|${r}`]}
                    aria-label={`${k.label}, ${r}, seconds`}
                    onChange={e => setSlow(prev => ({ ...prev!, [`${k.kind}|${r}`]: Number(e.target.value) }))} />
                  <small>s</small>
                </label>
              ))}
            </div>
          ))}
        </div>
        <button className="ad-btn ad-btn--primary" disabled={savingSlow} onClick={saveSlow}>{savingSlow ? 'Saving…' : 'Save slowmode'}</button>
      </section>

      <section className="ad-card ad-tool">
        <h3>Try the filter</h3>
        <p>Type a message to see what everyone would see. Uses the lists below, including changes you just made.</p>
        <textarea rows={3} value={sample} onChange={e => setSample(e.target.value)} aria-label="Message to test" />
        <div className={`ad-tested${tested !== sample ? ' is-starred' : ''}`}>{tested || ' '}</div>
      </section>

      <section className="ad-card ad-tool ad-wide">
        <h3>Starred words <span className="ad-count">{banned.length}</span></h3>
        <p>These become **** in chat and E-POI chits, including disguised spellings (f*ck, sh!t, fking). Changes apply to the next message sent.</p>
        <form onSubmit={addBanned} className="ad-addword">
          <input value={newWord} onChange={e => setNewWord(e.target.value)} placeholder="Add a word" aria-label="Word to star" />
          <select value={newMode} onChange={e => setNewMode(e.target.value as 'word' | 'sub')} aria-label="Where to match">
            <option value="word">Whole word (plus endings like -s, -ed, -ing)</option>
            <option value="sub">Anywhere inside a word</option>
          </select>
          <label className="ad-check"><input type="checkbox" checked={newSkel} onChange={e => setNewSkel(e.target.checked)} /> Also without vowels</label>
          <button className="ad-btn ad-btn--primary" type="submit">Add</button>
        </form>
        <input className="ad-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search the list" aria-label="Search starred words" />
        <ul className="ad-words">
          {shown.map(w => (
            <li key={w.word} title={w.mode === 'sub' ? 'Starred anywhere inside a word' : 'Starred as a whole word'}>
              <span>{w.word}</span>{w.mode === 'sub' && <em>anywhere</em>}
              <button onClick={() => removeBanned(w.word)} aria-label={`Stop starring ${w.word}`}>×</button>
            </li>
          ))}
          {!shown.length && <li className="ad-words__none">No matches</li>}
        </ul>
      </section>

      <section className="ad-card ad-tool ad-wide">
        <h3>Never starred <span className="ad-count">{allowed.length}</span></h3>
        <p>Real words a rule would otherwise catch, like Shiite or Scunthorpe. Add one here if the filter stars something it shouldn't.</p>
        <form onSubmit={addAllowed} className="ad-addword">
          <input value={newAllowed} onChange={e => setNewAllowed(e.target.value)} placeholder="Add a word" aria-label="Word to allow" />
          <button className="ad-btn ad-btn--primary" type="submit">Allow</button>
        </form>
        <ul className="ad-words">
          {allowed.map(w => (
            <li key={w}><span>{w}</span><button onClick={() => removeAllowed(w)} aria-label={`Stop allowing ${w}`}>×</button></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ── Tools ─────────────────────────────────────────────────────────────────
function Tools() {
  return (
    <div className="ad-tools">
      <AdminSoddyPanel />
      <section className="ad-card ad-tool">
        <h3>Shortcuts</h3>
        <ul className="ad-links">
          <li><Link to="/announcements">Post an announcement or poll</Link></li>
          <li><Link to="/pois">E-POI chits in your committee</Link></li>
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
  .ad-two { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  .ad-addone { padding:20px; margin-bottom:16px; display:flex; flex-direction:column; gap:8px; }
  .ad-addone h3 { font-family:var(--sans); font-size:15px; font-weight:500; color:var(--text-primary); }
  .ad-addone > p { font-size:13.5px; color:var(--text-muted); }
  .ad-addone form { display:flex; flex-direction:column; gap:10px; align-items:flex-start; }
  .ad-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; width:100%; }
  .ad-select { height:30px !important; padding:0 30px 0 12px !important; margin:0 !important; border-radius:99px !important; font-size:12.5px !important; width:auto !important; }
  .ad-remove { margin-top:14px; align-self:center; border:0; background:none; color:#EF4444; font:500 13px var(--sans); cursor:pointer; padding:6px 10px; border-radius:8px; }
  .ad-remove:hover { background:rgba(239,68,68,.08); }
  .ad-role--sec-member, .ad-role--admin { background:rgba(34,164,87,.14); color:var(--green-2); }
  @media (max-width: 600px) { .ad-two { grid-template-columns:1fr; } }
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

  .ad-filter { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:16px; align-items:start; }
  .ad-wide { grid-column:1 / -1; }
  .ad-count { font-family:var(--mono); font-size:11px; padding:1px 8px; border-radius:99px; background:rgba(var(--tint),0.06); color:var(--text-muted); margin-left:6px; vertical-align:middle; }
  .ad-tool .ad-btn { align-self:flex-start; }
  .ad-tool textarea { margin:0; resize:vertical; }
  .ad-slow { display:grid; grid-template-columns:minmax(120px, 1.4fr) repeat(3, minmax(70px, 1fr)); gap:8px 10px; align-items:center; }
  .ad-slow__row { display:contents; }
  .ad-slow__head { font-size:11.5px; letter-spacing:.06em; text-transform:uppercase; color:var(--text-muted); }
  .ad-slow__label { font-size:13.5px; color:var(--text-primary); }
  .ad-slow__cell { display:flex; align-items:center; gap:4px; }
  .ad-slow__cell input { margin:0; width:100%; min-width:0; height:36px; padding:0 8px; font-family:var(--mono); font-size:13px; }
  .ad-slow__cell small { color:var(--text-muted); font-size:12px; }
  .ad-tested { padding:10px 12px; border-radius:10px; background:rgba(var(--tint),0.04); font-size:14px; line-height:1.5; color:var(--text-secondary); white-space:pre-wrap; word-break:break-word; }
  .ad-tested.is-starred { border-left:2px solid var(--green); }
  .ad-addword { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .ad-tool .ad-addword input { flex:1 1 160px; margin:0; }
  .ad-addword select { margin:0; flex:0 1 auto; width:auto; }
  .ad-words { list-style:none; margin:0; padding:0; display:flex; flex-wrap:wrap; gap:6px; max-height:280px; overflow:auto; }
  .ad-words li { display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 6px 0 12px; border-radius:99px; background:rgba(var(--tint),0.06); font-family:var(--mono); font-size:12.5px; color:var(--text-secondary); }
  .ad-words li em { font-style:normal; font-family:var(--sans); font-size:10.5px; color:var(--text-muted); }
  .ad-words li button { width:20px; height:20px; border-radius:50%; border:0; background:transparent; color:var(--text-muted); cursor:pointer; font-size:15px; line-height:1; }
  .ad-words li button:hover { background:rgba(239,68,68,0.15); color:#EF4444; }
  .ad-words__none { background:none !important; font-family:var(--sans) !important; color:var(--text-muted) !important; }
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
    .ad-map, .ad-tools, .ad-filter { grid-template-columns:1fr; }
  }
`;
