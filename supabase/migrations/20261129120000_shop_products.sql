create table public.shop_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,80}$'),
  title text not null check (char_length(title) between 1 and 160),
  summary text check (summary is null or char_length(summary) <= 300),
  description text not null default '' check (char_length(description) <= 10000),
  highlights text[] not null default '{}' check (cardinality(highlights) <= 8),
  price_amount numeric(14, 2) check (price_amount is null or price_amount >= 0),
  compare_at_amount numeric(14, 2) check (compare_at_amount is null or compare_at_amount >= 0),
  currency text not null default 'IDR' check (currency ~ '^[A-Z]{3}$'),
  brand text check (brand is null or char_length(brand) <= 80),
  category text check (category is null or char_length(category) <= 80),
  store_name text check (store_name is null or char_length(store_name) <= 80),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 6),
  source_url text not null check (source_url ~* '^https?://'),
  is_referral boolean not null default false,
  referral_url text check (referral_url is null or referral_url ~* '^https?://'),
  is_published boolean not null default false,
  ai_model text check (ai_model is null or char_length(ai_model) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Produk referral wajib punya tautan referral; produk biasa memakai source_url.
  constraint shop_referral_link_check check (not is_referral or referral_url is not null)
);
create index shop_products_published_idx on public.shop_products (is_published, created_at desc);

alter table public.shop_products enable row level security;
grant select on public.shop_products to anon, authenticated;
grant insert, update, delete on public.shop_products to authenticated;
create policy shop_read on public.shop_products for select to anon, authenticated using (is_published or public.is_platform_staff());
create policy shop_staff_write on public.shop_products for all to authenticated using (public.is_platform_staff()) with check (public.is_platform_staff());

-- Gambar produk disalin ke bucket privat content-media; buka hanya untuk produk tayang.
drop policy content_media_select on storage.objects;
create policy content_media_select on storage.objects for select to anon, authenticated using (
  bucket_id = 'content-media' and (
    public.is_platform_staff()
    or exists (select 1 from public.blog_posts where media_path = name and is_published)
    or exists (select 1 from public.gallery_items where media_path = name and is_published)
    or exists (select 1 from public.shop_products where name = any(image_paths) and is_published)
  )
);
