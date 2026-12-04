// Pois.tsx — Points of Information, moderated by the chair.
// To a delegate: delegate asks → chair approves → recipient answers → chair approves → asker sees it.
// To the dais or one chair: delegate asks → a chair answers → asker sees it.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './api';
import { useAuth } from './AuthContext';
import { useSlowmode, formatWait } from './slowmode';
import { displayName, roleLabel } from './people';

type Status = 'pending' | 'approved' | 'rejected';
interface Poi {
  id: number;
  committee: string;
  from_user: string;
  to_user: string | null;
  to_dais: boolean;
  answered_by: string | null;
  question: string;
  question_status: Status;
  answer: string | null;
  answer_status: Status | null;
  created_at: string;
  updated_at: string;
  asker?: Person | null;
  recipient?: Person | null;
  answerer?: Person | null;
}

const POLL_MS = 10000;

type Person = { delegation: string | null; role: string; full_name: string | null; position: string | null };

const toPoi = (r: any): Poi => ({
  ...r,
  to_dais: !!r.to_dais,
  asker: { delegation: r.asker_delegation, role: r.asker_role, full_name: r.asker_name, position: r.asker_position },
  recipient: r.to_user ? { delegation: r.recipient_delegation, role: r.recipient_role, full_name: r.recipient_name, position: r.recipient_position } : null,
  answerer: r.answered_by ? { delegation: null, role: r.answerer_role, full_name: r.answerer_name, position: r.answerer_position } : null,
});
const nameOf = (u?: Person | null) => displayName(u);
const recipientOf = (p: Poi) => p.to_dais ? 'The dais' : nameOf(p.recipient);
/** Chits to the dais or to a chair skip the approval step. */
const forDais = (p: Poi) => p.to_dais || (!!p.recipient && p.recipient.role !== 'Delegate');
const DAIS = 'dais';
const timeAgo = (ts: string) => {
  const s = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/** One line describing where a POI is, from the viewer's point of view. */
function stageOf(p: Poi, viewer: 'asker' | 'recipient' | 'chair'): { label: string; tone: 'wait' | 'ok' | 'no' | 'act' } {
  if (forDais(p) && p.question_status === 'approved' && p.answer_status !== 'approved')
    return viewer === 'asker' ? { label: 'With the dais', tone: 'wait' } : { label: 'Reply needed', tone: 'act' };
  if (p.question_status === 'pending') return { label: viewer === 'chair' ? 'Question to review' : 'Waiting for chair', tone: viewer === 'chair' ? 'act' : 'wait' };
  if (p.question_status === 'rejected') return { label: 'Question declined', tone: 'no' };
  if (!p.answer_status) return { label: viewer === 'recipient' ? 'Your answer needed' : 'Awaiting answer', tone: viewer === 'recipient' ? 'act' : 'wait' };
  if (p.answer_status === 'pending') return { label: viewer === 'chair' ? 'Answer to review' : 'Answer with chair', tone: viewer === 'chair' ? 'act' : 'wait' };
  if (p.answer_status === 'rejected') return { label: viewer === 'recipient' ? 'Answer declined, try again' : 'Answer declined', tone: viewer === 'recipient' ? 'act' : 'no' };
  return { label: 'Answered', tone: 'ok' };
}

export default function Pois() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [delegates, setDelegates] = useState<any[]>([]);
  const [chairs, setChairs] = useState<any[]>([]);
  const [pois, setPois] = useState<Poi[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<'inbox' | 'sent' | 'review' | 'dais' | 'all'>('inbox');

  const [to, setTo] = useState('');
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const isChair = !!profile && profile.role !== 'Delegate';
  const askSlow = useSlowmode('poi');
  const answerSlow = useSlowmode('poi_answer');

  useEffect(() => {
    if (!user) return;
    supabase.from('users').select('*').eq('id', user.id).single().then(({ data }) => {
      setProfile(data);
      if (data && data.role !== 'Delegate') setTab('review');
    });
  }, [user?.id]);

  useEffect(() => {
    if (!profile?.committee || isChair) return;
    supabase.from('users').select('id, delegation, role, full_name, position')
      .eq('committee', profile.committee).neq('id', profile.id)
      .order('delegation', { ascending: true })
      .then(({ data }) => {
        const people = data || [];
        setDelegates(people.filter(u => u.role === 'Delegate'));
        setChairs(people.filter(u => u.role !== 'Delegate')
          .sort((a, b) => displayName(a).localeCompare(displayName(b))));
      });
  }, [profile?.committee, isChair]);

  const load = useCallback(async () => {
    if (!profile?.committee) return;
    // poi_feed() applies the visibility rules server-side and hides answers
    // from the asker until the chair approves them.
    const { data, error } = await supabase.rpc('poi_feed');
    if (!error) setPois(((data as any[]) || []).map(toPoi));
    setLoaded(true);
  }, [profile?.committee]);

  // Poll while the tab is visible; Supabase RLS decides what each person gets.
  useEffect(() => {
    if (!profile?.committee) return;
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [profile?.committee, load]);

  const flash = (text: string, error = false) => { setNotice({ text, error }); setTimeout(() => setNotice(null), 3500); };

  const send = async () => {
    if (!to || !question.trim() || !profile || askSlow.left > 0) return;
    setSending(true);
    const toDais = to === DAIS;
    const toChair = chairs.some(c => c.id === to);
    const { error } = await supabase.from('pois').insert([{
      committee: profile.committee, from_user: profile.id, question: question.trim(),
      ...(toDais ? { to_dais: true } : { to_user: to }),
    }]);
    setSending(false);
    if (error && askSlow.refused(error)) return flash('Please wait a moment before sending another chit. Yours is still here; send it when the timer ends.', true);
    if (error) return flash('Could not send your E-POI chit. Try again.', true);
    askSlow.started();
    setQuestion(''); setTo('');
    flash(toDais ? 'Sent to the dais. A chair will reply here.'
      : toChair ? 'Sent. The chair will reply here.'
      : 'Sent. Your chair will review it before it reaches the delegate.');
    setTab('sent');
    load();
  };

  // Resolves true when the answer went through, so the item can clear its draft.
  const answer = async (id: number, text: string): Promise<boolean> => {
    if (answerSlow.left > 0) return false;
    const { error } = await supabase.rpc('poi_answer', { p_id: id, p_answer: text.trim() });
    if (error && answerSlow.refused(error)) { flash('Please wait a moment before answering again. Your answer is still here; send it when the timer ends.', true); return false; }
    if (error) { flash('Could not send your answer.', true); return false; }
    answerSlow.started();
    flash(isChair ? 'Reply sent to the delegate.' : 'Answer sent to the chair for approval.');
    load();
    return true;
  };

  const review = async (id: number, stage: 'question' | 'answer', approve: boolean) => {
    setPois(prev => prev.map(p => p.id !== id ? p : stage === 'question'
      ? { ...p, question_status: approve ? 'approved' : 'rejected' }
      : { ...p, answer_status: approve ? 'approved' : 'rejected' }));
    const { error } = await supabase.rpc('poi_review', { p_id: id, p_stage: stage, p_approve: approve });
    if (error) flash('That E-POI chit changed before your review landed. Refreshed.', true);
    load();
  };

  const me = profile?.id;
  const inbox  = useMemo(() => pois.filter(p => p.to_user === me && p.question_status === 'approved'), [pois, me]);
  const sent   = useMemo(() => pois.filter(p => p.from_user === me), [pois, me]);
  const queue  = useMemo(() => pois.filter(p => p.question_status === 'pending' || p.answer_status === 'pending')
                                   .sort((a, b) => +new Date(a.updated_at) - +new Date(b.updated_at)), [pois]);
  const needsAnswer = inbox.filter(p => !p.answer_status || p.answer_status === 'rejected').length;
  const daisBox = useMemo(() => pois.filter(p => (p.to_dais || p.to_user === me) && p.question_status === 'approved'), [pois, me]);
  const daisOpen = daisBox.filter(p => !p.answer_status || p.answer_status === 'rejected').length;

  const tabs = isChair
    ? [{ id: 'review', label: 'To review', count: queue.length }, { id: 'dais', label: 'For the dais', count: daisOpen }, { id: 'all', label: 'All E-POI chits', count: 0 }]
    : [{ id: 'inbox', label: 'Received', count: needsAnswer }, { id: 'sent', label: 'Sent', count: 0 }];

  const list = isChair ? (tab === 'review' ? queue : tab === 'dais' ? daisBox : pois) : (tab === 'inbox' ? inbox : sent);

  return (
    <div className="container poi">
      <style>{CSS}</style>

      <header className="page-head">
        <div>
          <p className="page-head__eyebrow">{profile?.committee || '…'} · Points of Information</p>
          <h1 className="page-head__title">E-POI chits</h1>
          <p className="page-head__sub">
            {isChair
              ? 'Approve or decline questions and answers between delegates, and reply to chits sent to the dais.'
              : 'Ask another delegate a question, or send a chit to the dais. Questions to delegates are approved by the chair first.'}
          </p>
        </div>
      </header>

      {notice && <div className={`poi-notice${notice.error ? ' is-error' : ''}`} role="status">{notice.text}</div>}

      <div className={isChair ? 'poi-grid poi-grid--chair' : 'poi-grid'}>
        {!isChair && (
          <section className="poi-card poi-compose" aria-label="New E-POI chit">
            <div className="poi-to">
              <span id="poi-to-label">To</span>
              <RecipientPicker value={to} onChange={setTo} chairs={chairs} delegates={delegates} />
            </div>
            <textarea className="poi-body" rows={6} maxLength={1000} value={question}
              placeholder="Write your point of information…"
              aria-label="Question"
              onChange={e => setQuestion(e.target.value)}
              onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send(); }} />
            <div className="poi-compose__foot">
              <span>
                {askSlow.left > 0
                  ? `You can send another chit in ${formatWait(askSlow.left)}`
                  : to === DAIS || chairs.some(c => c.id === to) ? 'Goes straight to the dais' : 'Your chair approves it before it’s delivered'}
                {' · '}{question.length}/1000
              </span>
              <button className="primary-btn" disabled={!to || !question.trim() || sending || askSlow.left > 0} onClick={send}>
                {sending ? 'Sending…' : askSlow.left > 0 ? `Wait ${formatWait(askSlow.left)}` : to === DAIS || chairs.some(c => c.id === to) ? 'Send to dais' : 'Send to chair'}
              </button>
            </div>
          </section>
        )}

        <section className="poi-card poi-list">
          <div className="poi-tabs" role="tablist">
            {tabs.map(t => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className="poi-tab" onClick={() => setTab(t.id as any)}>
                {t.label}{t.count > 0 && <span className="poi-tab__count">{t.count}</span>}
              </button>
            ))}
          </div>

          {!loaded && <p className="poi-empty">Loading…</p>}
          {loaded && list.length === 0 && (
            <div className="poi-empty">
              <strong>{isChair ? (tab === 'review' ? 'All caught up' : tab === 'dais' ? 'Nothing for the dais' : 'No E-POI chits yet') : tab === 'inbox' ? 'No questions for you' : 'Nothing sent yet'}</strong>
              {isChair ? (tab === 'dais' ? 'Chits delegates send to the dais or to you appear here.' : 'New questions and answers appear here as delegates send them.') : tab === 'inbox' ? 'Approved questions to your delegation appear here.' : 'E-POI chits you send appear here with their progress.'}
            </div>
          )}

          <ul className="poi-items">
            {list.map(p => (
              <PoiItem key={p.id} p={p}
                viewer={isChair ? 'chair' : p.to_user === me ? 'recipient' : 'asker'}
                me={me}
                onAnswer={answer} onReview={review} answerWait={answerSlow.left} />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

// ── Recipient picker ─────────────────────────────────────────────────────
// A searchable dropdown in two groups: the dais (all chairs, or one chair)
// and the delegations. Arrow keys move, Enter picks, Escape closes.
type Pick = { id: string; title: string; sub: string; kind: 'dais' | 'chair' | 'delegate'; group: 'Dais' | 'Delegations' };
const initials = (s: string) => s.split(/[\s-]+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';

function PickBadge({ o }: { o: Pick }) {
  if (o.kind === 'dais') return (
    <span className="rp-badge rp-badge--dais" aria-hidden="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
    </span>
  );
  return <span className={`rp-badge rp-badge--${o.kind}`} aria-hidden="true">{initials(o.title)}</span>;
}

function RecipientPicker({ value, onChange, chairs, delegates }: {
  value: string; onChange: (id: string) => void; chairs: any[]; delegates: any[];
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const options = useMemo<Pick[]>(() => [
    { id: DAIS, title: 'The dais', sub: 'Every chair in your committee', kind: 'dais', group: 'Dais' },
    ...chairs.map(c => {
      const title = displayName(c), role = roleLabel(c);
      return { id: c.id, title, sub: role && role !== title ? role : 'Chair', kind: 'chair' as const, group: 'Dais' as const };
    }),
    ...delegates.map(d => ({ id: d.id, title: d.delegation || 'Delegate', sub: 'Delegation', kind: 'delegate' as const, group: 'Delegations' as const })),
  ], [chairs, delegates]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter(o => `${o.title} ${o.sub}`.toLowerCase().includes(t)) : options;
  }, [options, q]);
  const selected = options.find(o => o.id === value);

  // Close on a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);

  // Start on the current choice; keep the highlighted row in view.
  useEffect(() => {
    if (open) { setQ(''); setActive(Math.max(0, options.findIndex(o => o.id === value))); }
  }, [open]);
  useEffect(() => { setActive(a => Math.min(a, Math.max(0, shown.length - 1))); }, [shown.length]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const choose = (o: Pick) => { onChange(o.id); setOpen(false); trigger.current?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) choose(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.current?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div className="rp" ref={root}>
      <button ref={trigger} type="button" className={`rp-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-labelledby="poi-to-label rp-current"
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}>
        <span id="rp-current" className="rp-current">
          {selected ? (
            <><PickBadge o={selected} /><span className="rp-text"><strong>{selected.title}</strong><small>{selected.sub}</small></span></>
          ) : <span className="rp-placeholder">Choose the dais, a chair or a delegation</span>}
        </span>
        <svg className="rp-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>

      {open && (
        <div className="rp-pop">
          <div className="rp-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
            <input autoFocus value={q} onChange={e => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
              placeholder="Search" aria-label="Search recipients" role="combobox" aria-expanded="true"
              aria-controls="rp-list" aria-activedescendant={shown[active] ? `rp-opt-${active}` : undefined} />
          </div>
          <ul id="rp-list" ref={listRef} className="rp-list" role="listbox" aria-label="Recipients">
            {shown.map((o, i) => (
              <li key={o.id} role="presentation">
                {(i === 0 || shown[i - 1].group !== o.group) && <div className="rp-group">{o.group}</div>}
                <div id={`rp-opt-${i}`} data-i={i} role="option" aria-selected={o.id === value}
                  className={`rp-opt${i === active ? ' is-active' : ''}${o.id === value ? ' is-selected' : ''}`}
                  onMouseEnter={() => setActive(i)} onMouseDown={e => e.preventDefault()} onClick={() => choose(o)}>
                  <PickBadge o={o} />
                  <span className="rp-text"><strong>{o.title}</strong><small>{o.sub}</small></span>
                  {o.kind !== 'delegate' && <span className="rp-tag">No approval</span>}
                  {o.id === value && (
                    <svg className="rp-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                  )}
                </div>
              </li>
            ))}
            {!shown.length && <li className="rp-none">No one matches “{q}”</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function PoiItem({ p, viewer, me, onAnswer, onReview, answerWait }: {
  p: Poi; viewer: 'asker' | 'recipient' | 'chair'; me?: string;
  onAnswer: (id: number, text: string) => Promise<boolean>;
  answerWait: number;
  onReview: (id: number, stage: 'question' | 'answer', approve: boolean) => void;
}) {
  const [draft, setDraft] = useState('');
  const stage = stageOf(p, viewer);
  const open = p.question_status === 'approved' && (!p.answer_status || p.answer_status === 'rejected');
  const canAnswer = open && (viewer === 'recipient' || (viewer === 'chair' && (p.to_dais || p.to_user === me)));
  const reply = (text: string) => onAnswer(p.id, text).then(ok => { if (ok) setDraft(''); });
  const showAnswer = p.answer && (viewer !== 'asker' || p.answer_status === 'approved');

  return (
    <li className="poi-item">
      <div className="poi-item__head">
        <span className="poi-item__route">
          <strong>{nameOf(p.asker)}</strong>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="to"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          <strong>{recipientOf(p)}</strong>
        </span>
        <span className={`poi-chip poi-chip--${stage.tone}`}>{stage.label}</span>
      </div>

      <p className="poi-item__q">{p.question}</p>

      {showAnswer && (
        <div className="poi-item__a">
          <span>{p.answerer ? nameOf(p.answerer) : recipientOf(p)} answered</span>
          <p>{p.answer}</p>
        </div>
      )}

      {viewer === 'chair' && p.question_status === 'pending' && (
        <div className="poi-actions">
          <button className="primary-btn" onClick={() => onReview(p.id, 'question', true)}>Approve question</button>
          <button className="poi-ghost" onClick={() => onReview(p.id, 'question', false)}>Decline</button>
        </div>
      )}
      {viewer === 'chair' && p.answer_status === 'pending' && (
        <div className="poi-actions">
          <button className="primary-btn" onClick={() => onReview(p.id, 'answer', true)}>Approve answer</button>
          <button className="poi-ghost" onClick={() => onReview(p.id, 'answer', false)}>Decline</button>
        </div>
      )}

      {canAnswer && (
        <div className="poi-answer">
          <textarea className="dark-input" rows={3} maxLength={1000} value={draft}
            placeholder={viewer === 'chair' ? 'Reply to the delegate…' : 'Your answer…'} onChange={e => setDraft(e.target.value)} />
          <button className="primary-btn" disabled={!draft.trim() || answerWait > 0}
            onClick={() => reply(draft)}>
            {answerWait > 0 ? `Wait ${formatWait(answerWait)}` : viewer === 'chair' ? 'Send reply' : 'Send answer'}
          </button>
          {viewer === 'chair' && (
            <button className="poi-ghost" disabled={answerWait > 0} onClick={() => reply('Noted.')}>Mark as noted</button>
          )}
        </div>
      )}

      <span className="poi-item__time">{timeAgo(p.created_at)}</span>
    </li>
  );
}

const CSS = `
  .poi-grid { display:flex; flex-direction:column; gap:20px; }
  .poi-card { border:1px solid var(--border); background:var(--bg-surface); border-radius:16px; min-width:0; }
  .poi-compose { display:flex; flex-direction:column; position:relative; }
  .poi-to { display:flex; align-items:center; gap:12px; padding:4px 20px; border-bottom:1px solid var(--border); }
  .poi-to > span { font-size:14px; color:var(--text-muted); flex-shrink:0; }
  .rp { position:relative; flex:1; min-width:0; }
  .rp-trigger { width:100%; display:flex; align-items:center; gap:10px; min-height:56px; padding:6px 4px 6px 0; border:0; background:none; color:inherit; font:inherit; text-align:left; cursor:pointer; }
  .rp-trigger:focus-visible { outline:2px solid var(--accent-border); outline-offset:2px; border-radius:10px; }
  .rp-current { flex:1; min-width:0; display:flex; align-items:center; gap:10px; }
  .rp-placeholder { font-size:15px; color:var(--text-muted); }
  .rp-chev { flex-shrink:0; color:var(--text-muted); transition:transform .15s ease; }
  .rp-trigger.is-open .rp-chev { transform:rotate(180deg); }
  .rp-trigger:hover .rp-chev { color:var(--text-primary); }

  .rp-badge { flex-shrink:0; width:32px; height:32px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:600; letter-spacing:.02em; }
  .rp-badge--dais { background:var(--green); color:#fff; }
  .rp-badge--chair { background:var(--accent-soft); color:var(--green-2); box-shadow:inset 0 0 0 1px var(--accent-border); }
  .rp-badge--delegate { background:rgba(var(--tint),0.07); color:var(--text-secondary); }
  .rp-text { min-width:0; display:flex; flex-direction:column; line-height:1.25; }
  .rp-text strong { font-size:14.5px; font-weight:500; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .rp-text small { font-size:12px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

  .rp-pop { position:absolute; z-index:40; top:calc(100% + 6px); left:-58px; right:-14px; display:flex; flex-direction:column; max-height:min(420px, 60vh); background:var(--bg-elevated); border:1px solid var(--border); border-radius:14px; box-shadow:var(--shadow-lg); overflow:hidden; animation:rp-in .12s ease-out; }
  @keyframes rp-in { from { opacity:0; transform:translateY(-4px); } to { opacity:1; transform:none; } }
  .rp-search { display:flex; align-items:center; gap:8px; padding:0 14px; border-bottom:1px solid var(--border); color:var(--text-muted); }
  .rp-search input { flex:1; margin:0; height:46px; border:0 !important; background:transparent !important; box-shadow:none !important; padding:0; font-size:14.5px; }
  .rp-search input:focus-visible { outline:none; }
  .rp-list { list-style:none; margin:0; padding:6px; overflow-y:auto; }
  .rp-group { padding:10px 10px 6px; font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:var(--text-muted); }
  .rp-opt { display:flex; align-items:center; gap:12px; padding:8px 10px; border-radius:10px; cursor:pointer; }
  .rp-opt .rp-text { flex:1; }
  .rp-opt.is-active { background:rgba(var(--tint),0.06); }
  .rp-opt.is-selected { background:var(--accent-soft); }
  .rp-tag { flex-shrink:0; font-size:10.5px; padding:2px 8px; border-radius:99px; background:rgba(var(--tint),0.06); color:var(--text-muted); }
  .rp-check { flex-shrink:0; color:var(--green-2); }
  .rp-none { padding:18px 10px; text-align:center; font-size:13.5px; color:var(--text-muted); }
  @media (max-width: 600px) { .rp-pop { left:-46px; right:-12px; } .rp-tag { display:none; } }
  .poi-body { margin:0; border:0 !important; background:transparent !important; box-shadow:none !important; padding:16px 20px; min-height:180px; font-size:15.5px; line-height:1.6; resize:vertical; }
  .poi-body:focus-visible { outline:none; }
  .poi-compose:focus-within { border-color:var(--accent-border); }
  .poi-field textarea { resize:vertical; min-height:120px; line-height:1.5; }
  .poi-compose__foot { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px 12px 20px; border-top:1px solid var(--border); }
  .poi-compose__foot > span { font-size:12.5px; color:var(--text-muted); }

  .poi-tabs { display:flex; gap:4px; padding:10px 10px 0; border-bottom:1px solid var(--border); }
  .poi-tab { display:inline-flex; align-items:center; gap:8px; padding:10px 14px; border:0; background:none; font-size:13.5px; color:var(--text-muted); cursor:pointer; border-bottom:2px solid transparent; margin-bottom:-1px; }
  .poi-tab[aria-selected="true"] { color:var(--text-primary); border-bottom-color:var(--green); }
  .poi-tab__count { font-family:var(--mono); font-size:10.5px; padding:1px 7px; border-radius:99px; background:var(--green); color:#fff; }

  .poi-items { list-style:none; margin:0; padding:0; }
  .poi-item { position:relative; padding:18px 22px; border-bottom:1px solid var(--border); }
  .poi-item:last-child { border-bottom:0; }
  .poi-item__head { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:10px; }
  .poi-item__route { display:inline-flex; align-items:center; gap:8px; font-size:13px; color:var(--text-muted); }
  .poi-item__route strong { color:var(--text-primary); font-weight:500; }
  .poi-item__q { font-size:15px; line-height:1.55; color:var(--text-primary); white-space:pre-wrap; word-break:break-word; }
  .poi-item__a { margin-top:12px; padding:12px 14px; border-radius:10px; background:rgba(var(--tint),0.04); border-left:2px solid var(--green); }
  .poi-item__a span { display:block; font-size:11.5px; letter-spacing:.06em; text-transform:uppercase; color:var(--text-muted); margin-bottom:4px; }
  .poi-item__a p { font-size:14px; line-height:1.55; color:var(--text-secondary); white-space:pre-wrap; word-break:break-word; }
  .poi-item__time { display:block; margin-top:10px; font-family:var(--mono); font-size:11px; color:var(--text-muted); }

  .poi-chip { font-size:11px; font-weight:500; padding:3px 10px; border-radius:99px; white-space:nowrap; }
  .poi-chip--wait { background:rgba(var(--tint),0.06); color:var(--text-muted); }
  .poi-chip--act  { background:var(--green); color:#fff; }
  .poi-chip--ok   { background:var(--accent-soft); color:var(--green-2); }
  .poi-chip--no   { background:rgba(239,68,68,0.12); color:#EF4444; }

  .poi-actions, .poi-answer { display:flex; gap:10px; margin-top:14px; flex-wrap:wrap; align-items:flex-start; }
  .poi-answer textarea { flex:1 1 260px; margin:0; resize:vertical; }
  .poi-actions .primary-btn, .poi-answer .primary-btn { height:40px; font-size:13.5px; }


  @media (max-width: 1100px) {
    .poi-compose__foot > span { font-size:11.5px; }
    .poi-item { padding:16px; }
  }
  @media (max-width: 600px) {
    .poi-compose__foot { flex-direction:column; align-items:stretch; padding:12px 14px; }
    .poi-compose__foot .primary-btn { width:100%; justify-content:center; }
  }
`;
