// SoddySwitch.tsx — turn Soddy AI on or off.
// <ChairSoddyCard>  on the chair dashboard: their own committee.
// <AdminSoddyPanel> on the Admin page: everyone at once, or any committee.

import { useEffect, useState } from 'react';
import { supabase } from './api';
import { useSoddyStatus, setSoddy } from './soddy';

const Switch = ({ on, busy, onClick, label }: { on: boolean; busy?: boolean; onClick: () => void; label: string }) => (
  <button className={`sw${on ? ' is-on' : ''}`} role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={onClick}><span /></button>
);

export function ChairSoddyCard({ committee }: { committee: string }) {
  const s = useSoddyStatus(committee);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toggle = async () => {
    setBusy(true); setErr('');
    try { await setSoddy(committee, !s.committee); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="db-card sw-card">
      <style>{CSS}</style>
      <div className="sw-row">
        <span>
          <strong>Soddy AI</strong>
          <small>{!s.global ? 'Turned off for everyone by the Secretariat.' : s.committee ? `On for ${committee}. Delegates can ask it questions.` : `Off for ${committee}. Delegates can’t use it.`}</small>
        </span>
        <Switch on={s.global && s.committee} busy={busy || !s.loaded || !s.global} onClick={toggle} label={`Soddy AI for ${committee}`} />
      </div>
      {err && <p className="sw-err" role="alert">{err}</p>}
    </div>
  );
}

export function AdminSoddyPanel() {
  const s = useSoddyStatus(null);
  const [rows, setRows] = useState<{ code: string; name: string; soddy_on: boolean }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const load = () => supabase.from('committees').select('code, name, soddy_on').order('sort').then(({ data }) => setRows((data as any) || []));
  useEffect(() => { load(); }, []);

  const flip = async (committee: string | null, on: boolean) => {
    setBusy(committee ?? '*'); setErr('');
    try { await setSoddy(committee, on); if (committee) setRows(r => r.map(x => x.code === committee ? { ...x, soddy_on: on } : x)); }
    catch (e: any) { setErr(e.message); }
    setBusy(null);
  };
  const off = rows.filter(r => !r.soddy_on).length;

  return (
    <section className="ad-card ad-tool sw-panel">
      <style>{CSS}</style>
      <h3>Soddy AI</h3>
      <div className="sw-row sw-row--main">
        <span>
          <strong>Everyone</strong>
          <small>{s.global ? (off ? `On, except ${off} committee${off === 1 ? '' : 's'} below.` : 'On for every committee.') : 'Off for the whole platform.'}</small>
        </span>
        <Switch on={s.global} busy={busy === '*' || !s.loaded} onClick={() => flip(null, !s.global)} label="Soddy AI for everyone" />
      </div>
      <ul className="sw-list" aria-disabled={!s.global}>
        {rows.map(r => (
          <li key={r.code} className={s.global ? '' : 'is-muted'}>
            <span><b>{r.code}</b>{r.code !== r.name && <small>{r.name}</small>}</span>
            <Switch on={r.soddy_on} busy={busy === r.code} onClick={() => flip(r.code, !r.soddy_on)} label={`Soddy AI for ${r.code}`} />
          </li>
        ))}
      </ul>
      {err && <p className="sw-err" role="alert">{err}</p>}
      <p className="sw-note">Chairs can also turn Soddy on or off for their own committee from their home screen.</p>
    </section>
  );
}

const CSS = `
  .sw { flex:none; width:40px; height:24px; border:0; border-radius:99px; background:var(--border-strong); position:relative; cursor:pointer; transition:background .2s; padding:0; }
  .sw > span { position:absolute; top:3px; left:3px; width:18px; height:18px; border-radius:99px; background:#fff; box-shadow:0 1px 2px rgba(0,0,0,.25); transition:transform .2s var(--ease-out); }
  .sw.is-on { background:var(--green); }
  .sw.is-on > span { transform:translateX(16px); }
  .sw:disabled { opacity:.5; cursor:default; }
  .sw-card { padding:16px 18px; }
  .sw-row { display:flex; align-items:center; gap:16px; }
  .sw-row > span { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
  .sw-row strong { font-size:14px; font-weight:500; color:var(--text-primary); }
  .sw-row small { font-size:12.5px; color:var(--text-muted); line-height:1.45; }
  .sw-err { margin-top:8px; font-size:12.5px; color:#EF4444; }
  .sw-row--main { padding:4px 0 12px; border-bottom:1px solid var(--border); }
  .sw-list { list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0 20px; max-height:360px; overflow:auto; }
  .sw-list li { display:flex; align-items:center; gap:12px; padding:9px 0; border-bottom:1px solid var(--border); }
  .sw-list li > span { flex:1; min-width:0; display:flex; flex-direction:column; }
  .sw-list b { font-size:13px; font-weight:500; color:var(--text-primary); }
  .sw-list small { font-size:11.5px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .sw-list li.is-muted { opacity:.45; }
  .sw-note { font-size:12.5px; color:var(--text-muted); }
`;
