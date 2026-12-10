// committees.ts — the fixed SODMUN V committee list (public.committees) and a
// forgiving matcher for sheets ("CSW", "SC (Jr)", "Harry Potter" → the code).
// Keep ALIASES in sync with supabase/functions/access-codes.

import { useEffect, useState } from 'react';
import { supabase } from './api';

export type Committee = { code: string; name: string; kind: string; sort: number };

const squash = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const ALIASES: Record<string, string> = {
  csw: 'UNCSW', uncsw: 'UNCSW',
  odcjr: 'UNODC Jr', unodcjr: 'UNODC Jr', odc: 'UNODC Jr', unodc: 'UNODC Jr',
  scjr: 'UNSC Jr', unscjr: 'UNSC Jr', securitycounciljr: 'UNSC Jr', securitycouncil: 'UNSC',
  harrypotter: 'HP', hp: 'HP', formula1: 'F1', whitehouse: 'TWH', thewhitehouse: 'TWH',
  ga1: 'GA1', ga2: 'GA2', disec: 'GA1', ecofin: 'GA2', sec: 'Secretariat', secretariat: 'Secretariat',
};

export function matchCommittee(list: Committee[], input: string): Committee | null {
  const s = squash(input || '');
  if (!s) return null;
  const code = list.find(c => squash(c.code) === s || squash(c.name) === s || squash(c.name) === s.replace(/^the/, ''))?.code ?? ALIASES[s];
  return list.find(c => c.code === code) ?? null;
}

let cache: Committee[] | null = null;
export function useCommittees(): Committee[] {
  const [list, setList] = useState<Committee[]>(cache ?? []);
  useEffect(() => {
    if (cache) return;
    supabase.from('committees').select('code, name, kind, sort').order('sort').then(({ data }) => {
      cache = (data as Committee[]) || [];
      setList(cache);
    });
  }, []);
  return list;
}

// Crisis and specialised committees (classified agendas) write directives, not resolutions.
// crisis: crisis committees can post directives publicly (whole committee) or privately (chair only).
export type DocTerms = { one: string; many: string; One: string; Many: string; directive: boolean; crisis: boolean };
export function docTerms(kind?: string | null): DocTerms {
  const directive = kind === 'crisis' || kind === 'special';
  const crisis = kind === 'crisis';
  return directive
    ? { one: 'directive', many: 'directives', One: 'Directive', Many: 'Directives', directive, crisis }
    : { one: 'resolution', many: 'resolutions', One: 'Resolution', Many: 'Resolutions', directive, crisis };
}
export function useDocTerms(committee?: string | null): DocTerms {
  const list = useCommittees();
  return docTerms(list.find(c => c.code === committee)?.kind);
}
