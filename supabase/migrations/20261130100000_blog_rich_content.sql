do $$
declare r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public' and rel.relname = 'blog_posts' and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%char_length(body)%'
  loop
    execute format('alter table public.blog_posts drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.blog_posts add constraint blog_posts_body_length_check check (char_length(body) between 1 and 100000);
alter table public.blog_posts add column cover_path text check (cover_path is null or cover_path ~* '\.(jpg|png|webp|gif)$');
alter table public.blog_posts add column body_format text not null default 'plain' check (body_format in ('plain', 'json'));

create table public.blog_post_assets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.blog_posts(id) on delete cascade,
  path text,
  kind text not null check (kind in ('photo', 'video')),
  youtube_id text,
  check (
    (path is not null and youtube_id is null and path ~* '\.(jpg|png|webp|gif|mp4|webm)$') or
    (path is null and kind = 'video' and youtube_id ~ '^[A-Za-z0-9_-]{11}$')
  ),
  unique (post_id, path),
  unique (post_id, youtube_id)
);
alter table public.blog_post_assets enable row level security;
grant select on public.blog_post_assets to anon, authenticated;
grant insert, update, delete on public.blog_post_assets to authenticated;
create policy blog_assets_read on public.blog_post_assets for select to anon, authenticated using (
  exists (select 1 from public.blog_posts p where p.id = post_id and (p.is_published or public.is_platform_staff()))
);
create policy blog_assets_staff_write on public.blog_post_assets for all to authenticated using (public.is_platform_staff()) with check (public.is_platform_staff());

create policy content_media_select_blog_assets on storage.objects for select to anon, authenticated using (
  bucket_id = 'content-media' and (
    exists (select 1 from public.blog_posts where cover_path = name and is_published)
    or exists (
      select 1 from public.blog_post_assets a
      join public.blog_posts p on p.id = a.post_id
      where a.path = name and p.is_published
    )
  )
);
