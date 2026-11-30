// wordFilter.ts — the client half of the word filter
// (see supabase/migrations/20261130_word_filter.sql). The database refuses
// blocked messages; this runs the same check first so the sender gets an
// instant warning and keeps their text. findBannedWord() mirrors the SQL
// find_banned_word(); change both together.

import { supabase } from './api';

export type BannedWord = { word: string; mode: 'sub' | 'word'; skeleton: boolean };
type Lists = { banned: (BannedWord & { skel: string })[]; allowed: Set<string> };

const SUFFIXES = ['s', 'es', 'ed', 'd', 'er', 'ers', 'r', 'ing', 'in', 'ng', 'n', 'head', 'face', 'hole', 'wad', 'bag', 'off'];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '|': 'i', '!': 'i', '+': 't', '8': 'b', '€': 'e' };
const CYRILLIC: Record<string, string> = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h', 'і': 'i' };
const SPLIT = /[\s.,;:?"'()[\]{}<>/\\_~=-]+/;
const skeletonOf = (w: string) => w.replace(/[aeiouy]/g, '');

let lists: Lists | null = null;
let loading: Promise<Lists | null> | null = null;

/** Fetch the word lists once. Until they arrive the check passes and the server decides. */
export function loadWordFilter(): Promise<Lists | null> {
  loading ??= (async () => {
    const [b, a] = await Promise.all([
      supabase.from('banned_words').select('word, mode, skeleton'),
      supabase.from('allowed_words').select('word'),
    ]);
    if (b.error) { loading = null; return null; }   // migration not run yet
    lists = {
      banned: ((b.data as BannedWord[]) || []).map(w => ({ ...w, skel: skeletonOf(w.word) })),
      allowed: new Set(((a.data as { word: string }[]) || []).map(r => r.word)),
    };
    return lists;
  })();
  return loading;
}

/** One token of letters a–z → the banned word it matches, or null. */
export function bannedInToken(t: string, l: Lists): string | null {
  const forms = Array.from(new Set([t.replace(/(.)\1\1+/g, '$1$1'), t.replace(/(.)\1+/g, '$1')]));
  if (l.allowed.has(t) || forms.some(f => l.allowed.has(f))) return null;
  const cands = new Set(forms);
  for (const f of forms) for (const s of SUFFIXES)
    if (f.endsWith(s) && f.length - s.length >= 2) cands.add(f.slice(0, -s.length));
  for (const w of l.banned) {
    if (w.mode === 'sub' && forms.some(f => f.includes(w.word))) return w.word;
    if (cands.has(w.word)) return w.word;
    if (w.skeleton && w.skel.length >= 3) for (const c of cands) if (!/[aeiouy]/.test(c) && c === w.skel) return w.word;
  }
  return null;
}

/** Whole message → the first banned word found, or null. */
export function findBannedWord(text: string, l: Lists | null = lists): string | null {
  if (!l || !text) return null;
  let s = text.normalize('NFKD').toLowerCase();
  s = s.replace(/[̀-ͯ​-‍⁠﻿­]/g, '');
  s = s.replace(/[аеорсхукмтвні]/g, ch => CYRILLIC[ch] ?? ch);
  let run = '';
  for (let t of s.split(SPLIT)) {
    if (/^[0-9]+$/.test(t)) continue;                    // plain numbers: 455 is not a$$
    t = t.replace(/^!+|!+$/g, '');                       // "fuck!!" but keep "sh!t"
    t = t.replace(/[0134578@$|!+€]/g, ch => LEET[ch] ?? ch);
    t = t.replace(/[^a-z]/g, '');                        // f*ck → fck
    if (!t) continue;
    if (t.length === 1) { run += t; continue; }          // f u c k → fuck
    if (run.length >= 2) { const hit = bannedInToken(run, l); if (hit) return hit; }
    run = '';
    const hit = bannedInToken(t, l);
    if (hit) return hit;
  }
  return run.length >= 2 ? bannedInToken(run, l) : null;
}

/** True if this error is the server refusing a message for its language. */
export const isBlockedWordError = (error: any) => /blocked_word/.test(error?.message || '');

export const BLOCKED_MESSAGE = 'This contains language that isn’t allowed on the SODMUN portal. Edit it and try again.';
