// committeeApi.ts — frontend client for the committee-api Edge Function
// Replaces chairApi.ts going forward.

import { supabase } from './api';

const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/committee-api`;
const SODDY_URL    = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/soddy-proxy`; // supabase/functions/soddy-proxy

// ── Auth header ────────────────────────────────────────────────────────────
async function authHeader(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return `Bearer ${token}`;
}

async function call(action: string, params: Record<string, unknown> = {}) {
  const res = await fetch(FUNCTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: await authHeader(),
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ action, ...params }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? 'committee-api failed');
  }
  return res.json();
}

// ── Cache ──────────────────────────────────────────────────────────────────
const SIDEBAR_TTL = 2 * 60 * 1000;
const FEED_TTL    = 60 * 1000;
const ROOM_TTL    = 30 * 1000;

let sidebarCache: { data: any; ts: number } | null = null;
let feedCache:    { data: any; ts: number } | null = null;
const roomCache = new Map<string, { data: any; ts: number }>();

export async function chairGetSidebar(force = false) {
  const now = Date.now();
  if (!force && sidebarCache && now - sidebarCache.ts < SIDEBAR_TTL) return sidebarCache.data;
  const data = await call('get_sidebar');
  sidebarCache = { data, ts: now };
  return data;
}

export function bustSidebarCache() { sidebarCache = null; }

// Chair message fetch — switched to direct PostgREST. Previously routed
// through the Edge Function (get_room_messages action), which meant every
// time a poll detected a new message in a chair's active room, it fired a
// full Edge Function invocation just to refetch that room's messages —
// this was the actual remaining source of invocations after pollChat and
// getBlocks were moved off, since fetchMessages() calls this on every
// relevant poll result. The RLS policy fixed for messages now covers
// chairs reading any room in their committee directly, so this no longer
// needs service role at all.
export async function chairGetRoomMessages(recipient_group: string, force = false) {
  const now = Date.now();
  const cached = roomCache.get(recipient_group);
  if (!force && cached && now - cached.ts < ROOM_TTL) return cached.data;
  const { data, error } = await supabase
    .from('messages')
    .select('*, users(*)')
    .eq('recipient_group', recipient_group)
    .order('timestamp', { ascending: true });
  if (error) throw error;
  const result = { messages: data || [] };
  roomCache.set(recipient_group, { data: result, ts: now });
  return result;
}

export function appendToRoomCache(recipient_group: string, message: any) {
  const cached = roomCache.get(recipient_group);
  if (cached) cached.data = { messages: [...cached.data.messages, message] };
}

export async function chairGetAllMessages(limit = 50, force = false) {
  const now = Date.now();
  if (!force && feedCache && now - feedCache.ts < FEED_TTL) return feedCache.data;
  const data = await call('get_all_messages', { limit });
  feedCache = { data, ts: now };
  return data;
}

// ── Committee management ────────────────────────────────────────────────────
export async function getCommitteeMembers() {
  return call('manage_committee', { op: 'get_members' });
}

export async function addToBlocApi(user_id: string, bloc_id: number) {
  return call('manage_committee', { op: 'add_to_bloc', user_id, bloc_id });
}

export async function removeFromBlocApi(user_id: string, bloc_id: number) {
  return call('manage_committee', { op: 'remove_from_bloc', user_id, bloc_id });
}

// ── Room locking ────────────────────────────────────────────────────────────
export async function lockRoom(recipient_group: string, locked: boolean) {
  return call('lock_room', { recipient_group, locked });
}

// ── Resolution actions ──────────────────────────────────────────────────────
export async function submitResolution(resolution_id: number) {
  return call('resolution_action', { op: 'submit', resolution_id });
}

export async function lockResolution(resolution_id: number) {
  return call('resolution_action', { op: 'lock', resolution_id });
}

export async function unlockResolution(resolution_id: number) {
  return call('resolution_action', { op: 'unlock', resolution_id });
}

export async function reopenResolution(resolution_id: number) {
  return call('resolution_action', { op: 'reopen', resolution_id });
}

export async function saveResolutionVersion(resolution_id: number, content: string, label?: string) {
  return call('resolution_action', { op: 'save_version', resolution_id, content, label });
}

export async function getResolutionVersions(resolution_id: number) {
  return call('resolution_action', { op: 'get_versions', resolution_id });
}

export async function restoreResolutionVersion(resolution_id: number, version_id: number) {
  return call('resolution_action', { op: 'restore_version', resolution_id, version_id });
}

export async function submitAmendment(resolution_id: number, type: string, block_id: string, char_start: number, char_end: number, original_text: string, proposed_text: string) {
  return call('resolution_action', { op: 'submit_amendment', resolution_id, type, block_id, char_start, char_end, original_text, proposed_text });
}

export async function getAmendments(resolution_id: number) {
  return call('resolution_action', { op: 'get_amendments', resolution_id });
}

export async function toggleAmendments(resolution_id: number, open: boolean) {
  return call('resolution_action', { op: 'toggle_amendments', resolution_id, open });
}

export async function reviewAmendment(amendment_id: number, amendment_status: 'approved' | 'rejected') {
  return call('resolution_action', { op: 'review_amendment', amendment_id, amendment_status });
}

// ── Resolutions ────────────────────────────────────────────────────────────────
export async function getResolutions(bloc_ids?: number[]) {
  return call('get_resolutions', bloc_ids ? { bloc_ids } : {});
  // returns { resolutions: any[] }
}

// ── Block-level resolution editing — prevents concurrent overwrite ──────────────
// getBlocks switched to direct PostgREST (same invocation-cost reasoning as
// pollChat above) — this is called every 2-6s per open resolution as the
// polling fallback, so it's the other high-frequency read worth moving off
// the Edge Function. upsertBlock/deleteBlock remain on the Edge Function
// since writes are infrequent relative to reads and the existing
// service-role logic there (diff tracking, etc.) doesn't need duplicating
// client-side.
export async function getBlocks(resolution_id: number) {
  const { data, error } = await supabase
    .from('resolution_blocks')
    .select('*')
    .eq('resolution_id', resolution_id)
    .order('position', { ascending: true });
  if (error) throw error;
  return { blocks: data || [] };
}

export async function upsertBlock(
  resolution_id: number,
  block_id: string,
  position: number,
  type: string,
  html: string,
  text_content: string,
  indent: number,
) {
  return call('upsert_block', { resolution_id, block_id, position, type, html, text_content, indent });
}

export async function deleteBlock(resolution_id: number, block_id: string) {
  return call('delete_block', { resolution_id, block_id });
}

export async function reorderBlocks(resolution_id: number, positions: { id: string; position: number }[]) {
  return call('reorder_blocks', { resolution_id, positions });
}

// ── Soddy proxy ─────────────────────────────────────────────────────────────
// ── Access codes (supabase/functions/access-codes) ─────────────────────────
/** Chair/admin: give a delegate a fresh access code. Returns it formatted (XXXXX-XXXXX). */
export async function resetAccessCode(userId: string): Promise<{ code: string; email: string }> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/access-codes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authHeader(), apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ action: 'reset', user_id: userId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not reset the code');
  return data;
}

/** Any access-codes action (people, update_person, reset, issue). Throws with the server's message. */
export async function accessCodesAction<T = any>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/access-codes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authHeader(), apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data as T;
}

const RECOVERY_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/code-recovery`;

/** Emails a one-time "make a new access code" link. Always resolves; never reveals whether the email exists. */
export async function requestNewCode(email: string) {
  await fetch(RECOVERY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ action: 'request', email: email.trim().toLowerCase() }),
  }).catch(() => {});
}

/** After the link signs someone in: swap their code for a fresh one. */
export async function redeemNewCode(): Promise<{ code: string; email: string; role: string | null; onboarded: boolean }> {
  const res = await fetch(RECOVERY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await authHeader(), apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ action: 'redeem' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Couldn’t make a new code.');
  return data;
}

export async function callSoddy(messages: any[]) {
  const res = await fetch(SODDY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: await authHeader(),
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ messages }),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || 'Soddy error'), { status: res.status, data });
  return data; // { reply, uses, limit }
}

// The new-message loop lives in live.ts; re-exported here for older imports.
export { subscribeToMessagePoll, triggerImmediatePoll } from './live';

// ════════════════════════════════════════════════════════════════════════════
// POLLS — direct PostgREST, same low-cost pattern as everything else.
// Read access is open to everyone (RLS), writes are admin-only (RLS) or
// self-only for votes. No Edge Function needed — RLS does all the work.
// ════════════════════════════════════════════════════════════════════════════

export interface PollOption { id: string; label: string; }

export async function createPoll(question: string, options: PollOption[], multiSelect = false, closesAt?: string) {
  const { data, error } = await supabase
    .from('polls')
    .insert([{ question, options, multi_select: multiSelect, closes_at: closesAt || null }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function closePoll(pollId: number) {
  const { error } = await supabase.from('polls').update({ closed: true }).eq('id', pollId);
  if (error) throw error;
}

export async function deletePoll(pollId: number) {
  const { error } = await supabase.from('polls').delete().eq('id', pollId);
  if (error) throw error;
}

export async function getPolls() {
  const { data, error } = await supabase
    .from('polls')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function getPollVotes(pollId: number) {
  const { data, error } = await supabase
    .from('poll_votes')
    .select('*')
    .eq('poll_id', pollId);
  if (error) throw error;
  return data || [];
}

export async function castVote(pollId: number, userId: string, optionId: string, multiSelect: boolean) {
  if (!multiSelect) {
    // Single-select: remove any existing vote(s) from this user on this poll first
    await supabase.from('poll_votes').delete().eq('poll_id', pollId).eq('user_id', userId);
  }
  const { error } = await supabase.from('poll_votes').insert([{ poll_id: pollId, user_id: userId, option_id: optionId }]);
  if (error) throw error;
}

export async function removeVote(pollId: number, userId: string, optionId: string) {
  const { error } = await supabase.from('poll_votes').delete()
    .eq('poll_id', pollId).eq('user_id', userId).eq('option_id', optionId);
  if (error) throw error;
}

// ════════════════════════════════════════════════════════════════════════════
// PHOTO ATTACHMENTS — Supabase Storage, admin-upload-only via RLS on the bucket.
// ════════════════════════════════════════════════════════════════════════════

export async function uploadAnnouncementPhoto(file: File): Promise<string> {
  const ext = file.name.split('.').pop() || 'jpg';
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('announcement-photos').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw error;
  const { data: urlData } = supabase.storage.from('announcement-photos').getPublicUrl(path);
  return urlData.publicUrl;
}

export async function deleteAnnouncementPhoto(url: string) {
  // Extract the storage path from a public URL
  const marker = '/announcement-photos/';
  const idx = url.indexOf(marker);
  if (idx === -1) return;
  const path = url.slice(idx + marker.length);
  await supabase.storage.from('announcement-photos').remove([path]);
}