-- Public and private directives for crisis committees.
--   private: only the uploader and the committee's chairs can see it (as before)
--   public:  everyone in the committee can see and open it
-- Only crisis committees (committees.kind = 'crisis') can post public ones.
-- Every existing upload stays private.

alter table public.resolution_uploads
  add column if not exists visibility text not null default 'private';
alter table public.resolution_uploads drop constraint if exists resolution_uploads_visibility;
alter table public.resolution_uploads add constraint resolution_uploads_visibility
  check (visibility in ('private', 'public'));

-- Is this committee a crisis committee? (security definer so it works for anyone)
create or replace function public.is_crisis_committee(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.committees where code = p_code and kind = 'crisis');
$$;
grant execute on function public.is_crisis_committee(text) to authenticated;

-- Read: chairs see everything in their committee, delegates see their own,
-- and everyone in the committee sees public ones.
drop policy if exists reso_read on public.resolution_uploads;
create policy reso_read on public.resolution_uploads for select using (
  committee = public.my_committee()
  and (public.is_chair() or uploaded_by = auth.uid() or visibility = 'public')
);

-- Insert: your own, in your committee; public only in crisis committees.
drop policy if exists reso_insert on public.resolution_uploads;
create policy reso_insert on public.resolution_uploads for insert with check (
  uploaded_by = auth.uid()
  and committee = public.my_committee()
  and (visibility = 'private' or public.is_crisis_committee(committee))
);

-- Files: same rule. A public directive's file can be opened by anyone in the committee.
drop policy if exists reso_files_read on storage.objects;
create policy reso_files_read on storage.objects for select using (
  bucket_id = 'resolutions'
  and (storage.foldername(name))[1] = public.my_committee()
  and (
    public.is_chair()
    or (storage.foldername(name))[2] = auth.uid()::text
    or exists (
      select 1 from public.resolution_uploads r
      where r.file_path = storage.objects.name and r.visibility = 'public'
        and r.committee = public.my_committee()
    )
  )
);
