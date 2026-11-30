// slowmode.ts — the client half of slowmode (see supabase/migrations/20261130_slowmode.sql).
// The database enforces the wait; this only mirrors it so the composer can
// show a countdown instead of letting people hit an error.

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './api';

export type SlowmodeKind = 'chat' | 'poi' | 'poi_answer';

type State = { seconds: number; until: number };
const state = new Map<SlowmodeKind, State>();
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
const notify = () => listeners.forEach(fn => fn());

function load() {
  loading ??= (async () => {
    const { data, error } = await supabase.rpc('my_slowmode');
    if (error) { loading = null; return; }   // migration not run yet: no countdown, server still decides
    ((data as any[]) || []).forEach(r => state.set(r.kind, {
      seconds: r.seconds ?? 0,
      until: Math.max(state.get(r.kind)?.until ?? 0, Date.now() + (r.remaining ?? 0) * 1000),
    }));
    notify();
  })();
  return loading;
}

/** Seconds left in the wait, if this error is the server's slowmode refusal. */
export function slowmodeLeft(error: any): number | null {
  const m = /slowmode:(\d+)/.exec(error?.message || '');
  return m ? Number(m[1]) : null;
}

export function useSlowmode(kind: SlowmodeKind) {
  const [, rerender] = useState(0);

  useEffect(() => {
    const fn = () => rerender(n => n + 1);
    listeners.add(fn);
    load();
    return () => { listeners.delete(fn); };
  }, []);

  const s = state.get(kind);
  const left = s ? Math.max(0, Math.ceil((s.until - Date.now()) / 1000)) : 0;

  // Tick once a second while a countdown is showing.
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => rerender(n => n + 1), 1000 - (Date.now() % 1000) + 20);
    return () => clearTimeout(t);
  });

  /** Call right after a send the server accepted. */
  const started = useCallback(() => {
    const cur = state.get(kind);
    if (!cur?.seconds) return;
    state.set(kind, { ...cur, until: Date.now() + cur.seconds * 1000 });
    notify();
  }, [kind]);

  /** Call when the server refused a send; returns true if it was slowmode. */
  const refused = useCallback((error: any) => {
    const secs = slowmodeLeft(error);
    if (secs === null) return false;
    const cur = state.get(kind) ?? { seconds: secs, until: 0 };
    state.set(kind, { ...cur, until: Date.now() + secs * 1000 });
    notify();
    return true;
  }, [kind]);

  /** Undo started() when a send was refused for some other reason. */
  const cancel = useCallback(() => {
    const cur = state.get(kind);
    if (cur) { state.set(kind, { ...cur, until: 0 }); notify(); }
  }, [kind]);

  return { seconds: s?.seconds ?? 0, left, started, refused, cancel };
}

/** "45s" or "1:05". */
export const formatWait = (s: number) => s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
