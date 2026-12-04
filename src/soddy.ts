// soddy.ts — is Soddy AI on? (platform_flags 'soddy' for everyone, committees.soddy_on per committee)
// Changing it goes through the set_soddy() database function, which checks the caller:
// the Secretariat can change anything, chairs only their own committee.

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './api';

export type SoddyStatus = { loaded: boolean; global: boolean; committee: boolean; on: boolean };

const listeners = new Set<() => void>();
export const soddyChanged = () => listeners.forEach(fn => fn());

export function useSoddyStatus(committee?: string | null): SoddyStatus & { refresh: () => void } {
  const [s, setS] = useState<SoddyStatus>({ loaded: false, global: true, committee: true, on: true });
  const refresh = useCallback(async () => {
    const [{ data: flag }, { data: c }] = await Promise.all([
      supabase.from('platform_flags').select('enabled').eq('key', 'soddy').maybeSingle(),
      committee ? supabase.from('committees').select('soddy_on').eq('code', committee).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const global = flag?.enabled !== false;
    const comm = (c as any)?.soddy_on !== false;
    setS({ loaded: true, global, committee: comm, on: global && comm });
  }, [committee]);
  useEffect(() => { refresh(); listeners.add(refresh); return () => { listeners.delete(refresh); }; }, [refresh]);
  return { ...s, refresh };
}

/** committee = null turns it on/off for everyone (Secretariat only). */
export async function setSoddy(committee: string | null, on: boolean) {
  const { error } = await supabase.rpc('set_soddy', { p_committee: committee, p_on: on });
  if (error) throw new Error(error.message.replace(/^.*?:\s*/, '') || 'Could not change Soddy.');
  soddyChanged();
}
