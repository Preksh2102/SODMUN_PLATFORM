// live.ts — the one loop that asks "anything new?", plus shared caches and the
// notification preference. Everything that reacts to new messages (Chat, the
// shell's notifications, Announcements) subscribes here instead of polling.
//
// Load: one small PostgREST read per tab per tick, cursor on messages.id (a
// serial, so no clock skew). The tick adapts:
//   chat open + recent activity  2s
//   chat open                    3s
//   any other page               8s
//   tab in the background       30s   (and one immediate poll on return)
// Room locks and message removals ride along every 5th tick, or immediately
// when Chat asks.

import { useEffect, useState } from 'react';
import { supabase } from './api';
import { nameWithRole } from './people';

export type LiveMessage = {
  id: number; recipient_group: string; timestamp: string;
  sender_id: string; content: string; reply_to: number | null;
};
export type LiveDeletion = { message_id: number; recipient_group: string };
type Listener = (messages: LiveMessage[], lockedRooms: string[] | null, deletions: LiveDeletion[]) => void;

/** What a removed message says, for everyone (set by the delete_message() SQL function). */
export const REMOVED_TEXT = 'This message was removed by a moderator.';

const BURST_MS = 2000, CHAT_MS = 3000, PAGE_MS = 8000, HIDDEN_MS = 30000;
const BURST_WINDOW_MS = 20000;   // stay at 2s this long after a send or receive
const LOCKS_EVERY = 5;
const OVERLAP = 25;              // re-read a few ids behind the cursor: catches slow commits, deduped below

const listeners = new Set<Listener>();
let cursor: number | null = null;
let delCursor: number | null = null;   // message_deletions.id; null until the table answers
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let inFlight = false;
let tick = 0;
let wantLocks = true;
let chatOpen = 0;
let lastActivity = 0;
const seen = new Set<number>();

function nextDelay() {
  if (typeof document !== 'undefined' && document.hidden) return HIDDEN_MS;
  if (chatOpen > 0) return Date.now() - lastActivity < BURST_WINDOW_MS ? BURST_MS : CHAT_MS;
  return Date.now() - lastActivity < BURST_WINDOW_MS ? CHAT_MS : PAGE_MS;
}

function schedule(ms = nextDelay()) {
  if (!running) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(poll, ms);
}

async function poll() {
  if (!running || inFlight) return;
  inFlight = true;
  try {
    if (cursor === null) {
      // Start at the newest message; everything up to it counts as already seen,
      // including the overlap window re-read on each tick.
      const { data } = await supabase.from('messages').select('id').order('id', { ascending: false }).limit(OVERLAP + 1);
      (data || []).forEach((r: any) => remember(r.id));
      cursor = data?.[0]?.id ?? 0;
    }
    const withLocks = wantLocks || ++tick % LOCKS_EVERY === 0;
    const [{ data: rows, error }, locks, dels] = await Promise.all([
      supabase.from('messages')
        .select('id, recipient_group, timestamp, sender_id, content, reply_to')
        .gt('id', Math.max(0, (cursor ?? 0) - OVERLAP))
        .order('id', { ascending: true })
        .limit(200),
      withLocks ? supabase.from('room_locks').select('recipient_group') : Promise.resolve(null),
      withLocks ? pollDeletions() : Promise.resolve([] as LiveDeletion[]),
    ]);
    if (error) throw error;
    const fresh = (rows || []).filter((m: any) => !seen.has(m.id)) as LiveMessage[];
    fresh.forEach(m => remember(m.id));
    if (rows?.length) cursor = Math.max(cursor ?? 0, rows[rows.length - 1].id);
    if (fresh.length) lastActivity = Date.now();
    const lockedRooms = locks ? ((locks as any).data || []).map((l: any) => l.recipient_group) : null;
    if (withLocks) wantLocks = false;
    if (fresh.length || lockedRooms || dels.length) listeners.forEach(fn => { try { fn(fresh, lockedRooms, dels); } catch (e) { console.error(e); } });
  } catch (e) {
    console.warn('[live] poll failed', e);
  } finally {
    inFlight = false;
    schedule();
  }
}

// Removals since we last looked. The first call only finds where "now" is:
// anything removed before that is already in what each page fetched.
async function pollDeletions(): Promise<LiveDeletion[]> {
  if (delCursor === null) {
    const { data, error } = await supabase.from('message_deletions').select('id').order('id', { ascending: false }).limit(1);
    if (!error) delCursor = data?.[0]?.id ?? 0;   // on error (migration not run) try again next time
    return [];
  }
  const { data, error } = await supabase.from('message_deletions')
    .select('id, message_id, recipient_group').gt('id', delCursor).order('id', { ascending: true }).limit(200);
  if (error || !data?.length) return [];
  delCursor = data[data.length - 1].id;
  return data as LiveDeletion[];
}

function remember(id: number) {
  seen.add(id);
  if (seen.size > 600) { const first = seen.values().next().value; if (first !== undefined) seen.delete(first); }
}

function onVisibility() { if (!document.hidden) schedule(0); else schedule(); }

function start() {
  if (running) return;
  running = true;
  document.addEventListener('visibilitychange', onVisibility);
  schedule(0);
}
function stop() {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisibility);
}

/** Subscribe to new messages (and room-lock changes). Returns an unsubscribe. */
export function subscribeToMessagePoll(fn: Listener): () => void {
  listeners.add(fn);
  start();
  return () => { listeners.delete(fn); if (!listeners.size) stop(); };
}

/** Poll now and stay fast for a little while — call after sending something. */
export function triggerImmediatePoll() {
  lastActivity = Date.now();
  schedule(150);
}

/** Mark a message we inserted ourselves as already delivered, so it isn't re-announced. */
export function markSeen(id: number) { remember(id); }

/** Chat is on screen: tick faster and fetch room locks right away. */
export function chatOnScreen(): () => void {
  chatOpen++;
  wantLocks = true;
  schedule(0);
  return () => { chatOpen = Math.max(0, chatOpen - 1); };
}

// ── People & bloc names, fetched once and shared ───────────────────────────
export type Person = { id: string; role: string; delegation: string | null; committee: string; full_name?: string | null; position?: string | null };
const people = new Map<string, Person>();
const blocNames = new Map<string, string>();

export function primePeople(rows: Person[]) { rows.forEach(r => r?.id && people.set(r.id, r)); }
export function personFromCache(id: string) { return people.get(id); }

export async function getPeople(ids: string[]): Promise<Map<string, Person>> {
  const missing = Array.from(new Set(ids)).filter(id => id && !people.has(id));
  if (missing.length) {
    const { data } = await supabase.from('users').select('id, role, delegation, committee, full_name, position').in('id', missing);
    primePeople((data || []) as Person[]);
  }
  return people;
}

export async function getBlocName(room: string): Promise<string> {
  if (blocNames.has(room)) return blocNames.get(room)!;
  const id = Number(room.replace('bloc_', ''));
  const { data } = await supabase.from('blocs').select('name').eq('id', id).maybeSingle();
  const name = data?.name || 'Bloc';
  blocNames.set(room, name);
  return name;
}
export function primeBlocNames(blocs: { id: number; name: string }[]) { blocs.forEach(b => blocNames.set(`bloc_${b.id}`, b.name)); }

export const displayName = (p?: Partial<Person> | null) => nameWithRole(p as any);

// ── Notification preference (toasts + sound), shared by every page ─────────
const PREF_KEY = 'sodmun_notifications';
const prefListeners = new Set<(on: boolean) => void>();

export function notificationsOn(): boolean {
  try {
    const v = localStorage.getItem(PREF_KEY);
    if (v !== null) return v !== 'off';
    return localStorage.getItem('sodmun_notif_sound') !== 'false';   // the old chat-only setting
  } catch { return true; }
}
export function setNotificationsOn(on: boolean) {
  try { localStorage.setItem(PREF_KEY, on ? 'on' : 'off'); } catch {}
  prefListeners.forEach(fn => fn(on));
}
export function useNotificationsOn(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(notificationsOn);
  useEffect(() => {
    prefListeners.add(setOn);
    const onStorage = (e: StorageEvent) => { if (e.key === PREF_KEY) setOn(notificationsOn()); };
    window.addEventListener('storage', onStorage);   // other tabs
    return () => { prefListeners.delete(setOn); window.removeEventListener('storage', onStorage); };
  }, []);
  return [on, setNotificationsOn];
}

// ── A short, soft ping. One per batch, never while muted. ──────────────────
let audioCtx: AudioContext | null = null;
let interacted = false;
if (typeof document !== 'undefined') {
  const mark = () => { interacted = true; };
  document.addEventListener('pointerdown', mark, { once: true });
  document.addEventListener('keydown', mark, { once: true });
}
let lastPing = 0;
export function playPing(direct = false) {
  if (!interacted || !notificationsOn() || Date.now() - lastPing < 1500) return;
  lastPing = Date.now();
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(direct ? 880 : 660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(direct ? 1100 : 800, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.25);
  } catch {}
}

export const ANNOUNCEMENTS_ROOM = '__announcements__';
export const plainText = (html: string) => {
  const s = (html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|div|li|h\d)>/gi, ' ').replace(/<[^>]+>/g, '');
  const el = typeof document !== 'undefined' ? document.createElement('textarea') : null;
  if (el) { el.innerHTML = s; return el.value.replace(/\s+/g, ' ').trim(); }
  return s.replace(/\s+/g, ' ').trim();
};
