alter table public.tour_packages add column cover_path text check (cover_path is null or cover_path ~* '\.(jpg|png|webp|gif)$');

create table public.tour_package_media (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.tour_packages(id) on delete cascade,
  path text,
  kind text not null check (kind in ('photo', 'video')),
  youtube_id text,
  position integer not null default 0 check (position >= 0 and position < 12),
  check (
    (path is not null and youtube_id is null and path ~* '\.(jpg|png|webp|gif|mp4|webm)$') or
    (path is null and kind = 'video' and youtube_id ~ '^[A-Za-z0-9_-]{11}$')
  )
);
alter table public.tour_package_media enable row level security;
grant select on public.tour_package_media to anon, authenticated;
grant insert, update, delete on public.tour_package_media to authenticated;
create policy package_media_read on public.tour_package_media for select to anon, authenticated using (
  exists (select 1 from public.tour_packages p where p.id = package_id and (p.is_published or public.is_platform_staff()))
);
create policy package_media_staff_write on public.tour_package_media for all to authenticated using (public.is_platform_staff()) with check (public.is_platform_staff());

create policy content_media_select_package on storage.objects for select to anon, authenticated using (
  bucket_id = 'content-media' and (
    exists (select 1 from public.tour_packages where cover_path = name and is_published)
    or exists (
      select 1 from public.tour_package_media m
      join public.tour_packages p on p.id = m.package_id
      where m.path = name and p.is_published
    )
  )
);
