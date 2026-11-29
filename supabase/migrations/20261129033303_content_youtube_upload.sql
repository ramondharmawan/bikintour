alter table public.blog_posts add column youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$');
alter table public.gallery_items add column youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$');
alter table public.blog_posts drop constraint blog_posts_check;
alter table public.blog_posts add constraint blog_media_source_check check (
  (media_path is null and media_kind is null and youtube_id is null) or
  (media_path is not null and media_kind is not null and youtube_id is null) or
  (media_path is null and media_kind = 'video' and youtube_id is not null)
);
alter table public.gallery_items alter column media_path drop not null;
alter table public.gallery_items add constraint gallery_media_source_check check (
  (media_path is not null and youtube_id is null) or
  (media_path is null and media_kind = 'video' and youtube_id is not null)
);
-- The current Free project supports at most 50 MiB per object. Raise this and the
-- project-wide Storage limit after upgrading, before allowing 500 MiB video.
update storage.buckets set file_size_limit = 52428800 where id = 'content-media';
