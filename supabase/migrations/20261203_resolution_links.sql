-- 20261203_resolution_links.sql
-- A resolution/directive upload is now either a Word file or a Google Docs link.

alter table public.resolution_uploads add column if not exists doc_url text;
alter table public.resolution_uploads alter column file_path drop not null;
alter table public.resolution_uploads alter column file_name drop not null;
alter table public.resolution_uploads alter column file_size drop not null;

-- exactly one of: a stored file, or a link
alter table public.resolution_uploads drop constraint if exists resolution_uploads_one_source;
alter table public.resolution_uploads add constraint resolution_uploads_one_source
  check ((file_path is not null) <> (doc_url is not null));

-- links must be Google Docs
alter table public.resolution_uploads drop constraint if exists resolution_uploads_doc_url;
alter table public.resolution_uploads add constraint resolution_uploads_doc_url
  check (doc_url is null or doc_url ~ '^https://docs\.google\.com/' and char_length(doc_url) <= 500);
