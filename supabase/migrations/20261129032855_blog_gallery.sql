create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 30000),
  media_path text,
  media_kind text check (media_kind in ('photo', 'video')),
  link_url text check (link_url is null or link_url ~* '^https?://'),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  check ((media_path is null) = (media_kind is null))
);
create table public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  media_path text not null,
  media_kind text not null check (media_kind in ('photo', 'video')),
  link_url text check (link_url is null or link_url ~* '^https?://'),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.blog_posts enable row level security;
alter table public.gallery_items enable row level security;
grant select on public.blog_posts, public.gallery_items to anon, authenticated;
grant insert, update, delete on public.blog_posts, public.gallery_items to authenticated;
create policy blog_read on public.blog_posts for select to anon, authenticated using (is_published or public.is_platform_staff());
create policy blog_staff_write on public.blog_posts for all to authenticated using (public.is_platform_staff()) with check (public.is_platform_staff());
create policy gallery_read on public.gallery_items for select to anon, authenticated using (is_published or public.is_platform_staff());
create policy gallery_staff_write on public.gallery_items for all to authenticated using (public.is_platform_staff()) with check (public.is_platform_staff());
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('content-media', 'content-media', false, 4194304, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']);
create policy content_media_insert on storage.objects for insert to authenticated with check (bucket_id = 'content-media' and public.is_platform_staff());
-- A private bucket must expose only published media, while staff can preview drafts.
create policy content_media_select on storage.objects for select to anon, authenticated using (
  bucket_id = 'content-media' and (
    public.is_platform_staff()
    or exists (select 1 from public.blog_posts where media_path = name and is_published)
    or exists (select 1 from public.gallery_items where media_path = name and is_published)
  )
);
create policy content_media_delete on storage.objects for delete to authenticated using (bucket_id = 'content-media' and public.is_platform_staff());
