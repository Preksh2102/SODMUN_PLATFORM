// Schedule.tsx — SODMUN V programme. Pick any committee to see its timetable
// (its batch's sessions and its own room). The data (times, places, batches
// and each committee's room) lives in conference.ts.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from './api';
import { useAuth } from './AuthContext';
import { useCommittees } from './committees';
import { BATCHES, ROOM, SCHEDULE, VENUE, batchOf, roomFor, type Session } from './conference';

const TZ = 'Asia/Dubai';
const fmtDay = (iso: string) => new Date(`${iso}T12:00:00+04:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const clock = (hhmm: string, withMeridiem = true) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`;
  return withMeridiem ? `${t} ${h < 12 ? 'AM' : 'PM'}` : t;
};
/** "2:30 – 3:30 PM", "9:00 AM – 12:00 PM", "7:00 PM onwards". */
const range = (s: Session) => {
  if (!s.end) return `${clock(s.start)} onwards`;
  const same = (mins(s.start) < 720) === (mins(s.end) < 720);
  return `${clock(s.start, !same)} – ${clock(s.end)}`;
};

/** Today's date and minutes past midnight in Dubai. */
function dubaiNow() {
  const d = new Date();
  const date = d.toLocaleDateString('en-CA', { timeZone: TZ });
  const [h, m] = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).split(':').map(Number);
  return { date, minute: (h % 24) * 60 + m };
}

export default function Schedule() {
  const { user } = useAuth();
  const committees = useCommittees();
  const [committee, setCommittee] = useState<string | null>(null);   // mine
  const [view, setView] = useState<string | null>(null);             // the one being shown
  const [now, setNow] = useState(dubaiNow);

  useEffect(() => {
    if (!user) return;
    supabase.from('users').select('committee').eq('id', user.id).single().then(({ data }) => {
      const c = data?.committee ?? null;
      setCommittee(c);
      setView(v => v ?? (batchOf(c) ? c : null));
    });
  }, [user?.id]);

  useEffect(() => {
    const t = setInterval(() => setNow(dubaiNow()), 30000);
    return () => clearInterval(t);
  }, []);

  // Every committee that has a schedule, in the usual committee order.
  const order = (code: string) => committees.find(c => c.code === code)?.sort ?? 999;
  const all = useMemo(() => [...BATCHES[1], ...BATCHES[2]].sort((a, b) => order(a) - order(b)), [committees]);
  const shown = view ?? all[0];
  const batch = batchOf(shown) ?? 1;
  const room = roomFor(shown);
  const days = SCHEDULE[batch];
  const nameOf = (code: string) => committees.find(c => c.code === code)?.name || code;

  // What's on now and what's next, today only.
  const { current, next } = useMemo(() => {
    const today = days.find(d => d.date === now.date);
    if (!today) return { current: -1, next: -1 };
    const cur = today.sessions.findIndex(s => mins(s.start) <= now.minute && (s.end ? now.minute < mins(s.end) : true)
      && !(s.end === undefined && today.sessions.some(o => mins(o.start) > mins(s.start))));
    const nxt = today.sessions.findIndex(s => mins(s.start) > now.minute);
    return { current: cur, next: nxt };
  }, [days, now]);

  return (
    <div className="container sch">
      <style>{CSS}</style>
      <header className="page-head">
        <div>
          <p className="page-head__eyebrow">SODMUN V · 11–13 December 2026</p>
          <h1 className="page-head__title">Schedule</h1>
          <p className="page-head__sub">{VENUE}, Dubai. All times are Gulf Standard Time.</p>
        </div>
      </header>

      <div className="sch-pick" role="tablist" aria-label="Committee">
        {all.map(code => (
          <button key={code} role="tab" aria-selected={code === shown} title={nameOf(code)}
            className={`sch-chip${code === shown ? ' is-on' : ''}`} onClick={() => setView(code)}>
            {code}{code === committee && <span className="sch-seg__you">You</span>}
          </button>
        ))}
      </div>
      <p className="sch-viewing">
        <strong>{nameOf(shown)}</strong>
        <span>{room}</span>
        <span>Batch {batch}</span>
      </p>

      <div className="sch-days">
        {days.map(d => {
          const isToday = d.date === now.date;
          return (
            <section key={d.date} className={`sch-day${isToday ? ' is-today' : ''}`}>
              <div className="sch-day__head">
                <span className="sch-day__label">{d.label}{isToday && <em>Today</em>}</span>
                <h2 className="sch-day__date">{fmtDay(d.date)}</h2>
              </div>
              <ol className="sch-list">
                {d.sessions.map((s, i) => {
                  const isNow = isToday && i === current;
                  const isNext = isToday && i === next && !isNow;
                  const inRoom = s.place === ROOM;
                  return (
                    <li key={i} className={`${inRoom ? 'is-session' : ''}${isNow ? ' is-now' : ''}`}>
                      <span className="sch-time">{range(s)}</span>
                      <span className="sch-what">
                        <strong>
                          {s.title}
                          {isNow && <em className="sch-tag sch-tag--now">Now</em>}
                          {isNext && <em className="sch-tag">Next</em>}
                        </strong>
                        <span className="sch-place">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                          {inRoom ? room : s.place}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}

const CSS = `
  .sch-pick { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:14px; }
  .sch-chip { display:inline-flex; align-items:center; gap:6px; height:32px; padding:0 12px; border-radius:99px; border:1px solid var(--border); background:var(--bg-surface); color:var(--text-muted); font:500 12.5px var(--mono); cursor:pointer; transition:color .15s, background .15s, border-color .15s; }
  .sch-chip:hover { color:var(--text-primary); border-color:var(--border-strong, var(--border)); }
  .sch-chip.is-on { color:var(--text-primary); background:var(--accent-soft); border-color:var(--accent-border); }
  .sch-viewing { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; margin:0 0 20px; font-size:13px; color:var(--text-muted); }
  .sch-viewing strong { font-size:15px; font-weight:500; color:var(--text-primary); }
  .sch-viewing span { display:inline-flex; align-items:center; gap:6px; }
  .sch-viewing span::before { content:''; width:4px; height:4px; border-radius:99px; background:var(--text-muted); opacity:.6; }
  @media (max-width: 600px) { .sch-pick { flex-wrap:nowrap; overflow-x:auto; margin:0 -16px 14px; padding:0 16px 4px; scrollbar-width:none; } .sch-chip { flex:none; } }
  .sch-seg__you { font-size:10px; padding:1px 7px; border-radius:99px; background:var(--green); color:#fff; letter-spacing:.04em; }

  .sch-days { display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:16px; align-items:start; }
  .sch-day { border:1px solid var(--border); background:var(--bg-surface); border-radius:16px; overflow:hidden; }
  .sch-day.is-today { border-color:var(--accent-border); }
  .sch-day__head { padding:20px 22px; border-bottom:1px solid var(--border); }
  .sch-day__label { display:flex; align-items:center; gap:8px; font-size:11.5px; letter-spacing:.08em; text-transform:uppercase; color:var(--green-mint); }
  .sch-day__label em { font-style:normal; font-size:10.5px; padding:2px 8px; border-radius:99px; background:var(--green); color:#fff; letter-spacing:.04em; }
  .sch-day__date { font-size:28px; margin-top:10px; color:var(--text-primary); }

  .sch-list { list-style:none; margin:0; padding:6px 0; }
  .sch-list li { position:relative; display:grid; grid-template-columns:108px 1fr; gap:14px; padding:12px 22px; }
  .sch-list li + li { border-top:1px solid var(--border); }
  .sch-list li.is-session::before { content:''; position:absolute; left:0; top:10px; bottom:10px; width:2px; border-radius:2px; background:var(--green); opacity:.55; }
  .sch-list li.is-now { background:var(--accent-soft); }
  .sch-list li.is-now::before { opacity:1; }
  .sch-time { font-family:var(--mono); font-size:12px; color:var(--text-muted); padding-top:2px; line-height:1.45; }
  .sch-what { display:flex; flex-direction:column; gap:3px; min-width:0; }
  .sch-what strong { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:14px; font-weight:500; color:var(--text-primary); }
  .sch-place { display:inline-flex; align-items:center; gap:5px; font-size:12.5px; color:var(--text-muted); }
  .sch-list li.is-session .sch-place { color:var(--green-2); }
  .sch-tag { font-style:normal; font-size:10px; font-weight:500; padding:1px 7px; border-radius:99px; background:rgba(var(--tint),0.08); color:var(--text-secondary); letter-spacing:.04em; }
  .sch-tag--now { background:var(--green); color:#fff; }

  @media (max-width: 600px) {
    .sch-list li { grid-template-columns:92px 1fr; padding:12px 16px; }
    .sch-day__head { padding:16px; }
    .sch-day__date { font-size:24px; }
  }
`;
