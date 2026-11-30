// wordFilter.ts — the client half of the word filter (see
// supabase/migrations/20261130_word_filter.sql and 20261130_word_filter_stars.sql).
// The database turns swear words into stars as messages are saved; this does
// the same so the sender's own bubble shows the starred text straight away.
// censorText() mirrors the SQL censor_text(); change both together.

import { supabase } from './api';

export type BannedWord = { word: string; mode: 'sub' | 'word'; skeleton: boolean };
const skeletonOf = (w: string) => w.replace(/[aeiouy]/g, '');
export type Lists = { banned: (BannedWord & { skel: string })[]; allowed: Set<string> };

/** Build the matcher's lists from rows (the Admin page uses this to test unsaved edits). */
export const makeLists = (banned: BannedWord[], allowed: string[]): Lists => ({
  banned: banned.map(w => ({ ...w, skel: skeletonOf(w.word) })),
  allowed: new Set(allowed),
});

const SUFFIXES = ['s', 'es', 'ed', 'd', 'er', 'ers', 'r', 'ing', 'in', 'ng', 'n', 'head', 'face', 'hole', 'wad', 'bag', 'off'];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '|': 'i', '!': 'i', '+': 't', '8': 'b', '€': 'e' };
const CYRILLIC: Record<string, string> = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h', 'і': 'i' };
const SPLIT = /([\s.,;:?"'()[\]{}<>/\\_~=-]+)/;   // captured, so split() keeps the separators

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
    lists = makeLists((b.data as BannedWord[]) || [], ((a.data as { word: string }[]) || []).map(r => r.word));
    return lists;
  })();
  return loading;
}

/** Forget the cached lists and fetch them again (after an admin edits them). */
export function reloadWordFilter() { loading = null; return loadWordFilter(); }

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

/** One raw piece of text between separators → its letters a–z after undoing
 *  disguises (accents, look-alike letters, f*ck, sh!t, a5s), or '' if none. */
export function normalizeToken(raw: string): string {
  let t = raw.normalize('NFKD').toLowerCase();
  t = t.replace(/[̀-ͯ​-‍⁠﻿­]/g, '');
  t = t.replace(/[аеорсхукмтвні]/g, ch => CYRILLIC[ch] ?? ch);
  if (/^[0-9]+$/.test(t)) return '';                   // plain numbers: 455 stays 455
  t = t.replace(/^!+|!+$/g, '');                       // "fuck!!" but keep "sh!t"
  t = t.replace(/[0134578@$|!+€]/g, ch => LEET[ch] ?? ch);
  return t.replace(/[^a-z]/g, '');                     // f*ck → fck
}

/** Whole message → the same message with each banned word turned into stars,
 *  like "what the ***** hell". Until the lists load it returns the text as is
 *  (the server stars it anyway). */
export function censorText(text: string, l: Lists | null = lists): string {
  if (!l || !text) return text;
  const parts = text.split(SPLIT);                     // words at even indexes, separators at odd
  const words = parts.filter((_, i) => i % 2 === 0);
  const norm = words.map(normalizeToken);
  const bad = norm.map(() => false);
  for (let i = 0; i < words.length;) {
    if (norm[i].length === 1) {                        // single letters in a row: "f u c k" → "fuck"
      let j = i, acc = '';
      while (j < words.length && norm[j].length <= 1) acc += norm[j++];
      if (acc.length >= 2 && bannedInToken(acc, l)) for (let k = i; k < j; k++) if (norm[k]) bad[k] = true;
      i = j;
    } else {
      if (norm[i] && bannedInToken(norm[i], l)) bad[i] = true;
      i++;
    }
  }
  return parts.map((p, i) => i % 2 === 0 && bad[i / 2] ? '*'.repeat(Array.from(p).length) : p).join('');
}
