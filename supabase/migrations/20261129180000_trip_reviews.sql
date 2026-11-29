-- Ulasan perjalanan: satu per tiket boat atau pesanan paket, setelah perjalanan lewat.
-- Foto privat. Tautan Google hanya Place ID operator. Email pengingat lewat service role.

alter table public.operators
  add column if not exists google_place_id text;

alter table public.operators
  drop constraint if exists operators_google_place_id;
alter table public.operators
  add constraint operators_google_place_id
  check (google_place_id is null or google_place_id ~ '^[A-Za-z0-9_-]{10,200}$');

comment on column public.operators.google_place_id is
  'Place ID Google Business Profile. Dipakai hanya untuk tautan tulis/lihat ulasan, bukan untuk mengirim ulasan lewat API.';

create table public.trip_reviews (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id),
  booking_id uuid unique references public.bookings (id) on delete restrict,
  order_id uuid unique references public.orders (id) on delete restrict,
  operator_id uuid references public.operators (id) on delete set null,
  tour_package_id uuid references public.tour_packages (id) on delete set null,
  kind text not null check (kind in ('boat', 'tour_package', 'ai_tour')),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 20 and 600),
  author_name text not null check (char_length(author_name) between 1 and 40),
  route_label text not null check (char_length(route_label) between 1 and 160),
  status text not null default 'published' check (status in ('published', 'hidden')),
  reply_body text check (reply_body is null or char_length(reply_body) between 2 and 600),
  reply_at timestamptz,
  reply_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint trip_reviews_one_target check ((booking_id is null) <> (order_id is null))
);

create index trip_reviews_operator_idx on public.trip_reviews (operator_id, created_at desc) where status = 'published';
create index trip_reviews_package_idx on public.trip_reviews (tour_package_id, created_at desc) where status = 'published';
create index trip_reviews_kind_idx on public.trip_reviews (kind, created_at desc) where status = 'published';

create table public.trip_review_photos (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.trip_reviews (id) on delete cascade,
  path text not null unique check (
    path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  ),
  created_at timestamptz not null default now()
);

create table public.review_reminders (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique references public.bookings (id) on delete cascade,
  order_id uuid unique references public.orders (id) on delete cascade,
  sent_at timestamptz not null default now(),
  constraint review_reminders_one_target check ((booking_id is null) <> (order_id is null))
);

alter table public.trip_reviews enable row level security;
alter table public.trip_review_photos enable row level security;
alter table public.review_reminders enable row level security;

revoke all on table public.trip_reviews from public, anon;
revoke all on table public.trip_review_photos from public, anon;
revoke all on table public.review_reminders from public, anon, authenticated;
revoke insert, update, delete on public.trip_reviews from authenticated;
revoke insert, update, delete on public.trip_review_photos from authenticated;
grant select on public.trip_reviews to authenticated;
grant select on public.trip_review_photos to authenticated;

create policy trip_reviews_select on public.trip_reviews for select to authenticated
using (
  customer_id = (select auth.uid())
  or public.is_platform_staff()
  or (operator_id is not null and public.has_operator_access(operator_id, 'orders'))
);

create policy trip_review_photos_select on public.trip_review_photos for select to authenticated
using (
  exists (
    select 1 from public.trip_reviews r
    where r.id = review_id
      and (
        r.customer_id = (select auth.uid())
        or public.is_platform_staff()
        or (r.operator_id is not null and public.has_operator_access(r.operator_id, 'orders'))
      )
  )
);

-- Proyeksi publik tanpa customer_id, email, atau path berkas.
create or replace view public.public_trip_reviews
with (security_invoker = false, security_barrier = true) as
select
  r.id,
  r.operator_id,
  r.tour_package_id,
  r.kind,
  r.rating,
  r.body,
  r.author_name,
  r.route_label,
  r.reply_body,
  r.reply_at,
  r.created_at,
  o.brand_name,
  o.google_place_id
from public.trip_reviews r
left join public.operators o on o.id = r.operator_id and o.status = 'approved'
where r.status = 'published';

create or replace view public.public_trip_review_photos
with (security_invoker = false, security_barrier = true) as
select p.id, p.review_id
from public.trip_review_photos p
join public.trip_reviews r on r.id = p.review_id and r.status = 'published';

create or replace view public.public_operator_links
with (security_invoker = false, security_barrier = true) as
select id, brand_name, google_place_id
from public.operators
where status = 'approved' and google_place_id is not null;

grant select on public.public_trip_reviews, public.public_trip_review_photos, public.public_operator_links to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.submit_trip_review(p_booking uuid, p_order uuid, p_rating integer, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_operator uuid;
  v_package uuid;
  v_kind text;
  v_route text;
  v_author text;
  v_body text;
  v_depart timestamptz;
  bk public.bookings;
  ord public.orders;
begin
  if auth.uid() is null then
    raise exception 'masuk dulu';
  end if;
  if (p_booking is null) = (p_order is null) then
    raise exception 'pilih satu pesanan';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'nilai 1 sampai 5';
  end if;
  v_body := btrim(coalesce(p_body, ''));
  if char_length(v_body) < 20 or char_length(v_body) > 600 then
    raise exception 'ulasan 20 sampai 600 karakter';
  end if;

  if p_booking is not null then
    select * into bk from public.bookings where id = p_booking and customer_id = auth.uid();
    if not found then
      raise exception 'pesanan tidak ditemukan';
    end if;
    if bk.status <> 'paid' or bk.payment_status <> 'paid' then
      raise exception 'ulasan dibuka setelah pembayaran lunas';
    end if;
    select bi.operator_id, r.name, d.depart_at
      into v_operator, v_route, v_depart
    from public.booking_items bi
    join public.departures d on d.id = bi.departure_id
    join public.routes r on r.id = bi.route_id
    where bi.booking_id = bk.id
    order by d.depart_at asc
    limit 1;
    if v_depart is null then
      raise exception 'perjalanan tidak ditemukan';
    end if;
    if v_depart > now() then
      raise exception 'ulasan dibuka setelah keberangkatan';
    end if;
    v_kind := 'boat';
    v_package := null;
    v_author := left(split_part(btrim(bk.contact_name), ' ', 1), 40);
  else
    select * into ord from public.orders where id = p_order and customer_id = auth.uid();
    if not found then
      raise exception 'pesanan tidak ditemukan';
    end if;
    if ord.kind not in ('tour_package', 'ai_tour') then
      raise exception 'pesanan ini tidak bisa diulas';
    end if;
    if ord.status not in ('deposit_paid', 'paid', 'completed') then
      raise exception 'ulasan dibuka setelah pembayaran';
    end if;
    if ord.travel_date is null or ord.travel_date >= (timezone('Asia/Makassar', now()))::date then
      raise exception 'ulasan dibuka setelah tanggal perjalanan';
    end if;
    v_kind := case when ord.kind = 'ai_tour' then 'ai_tour' else 'tour_package' end;
    v_package := case when ord.kind = 'tour_package' then ord.tour_package_id else null end;
    v_operator := null;
    if v_package is not null then
      select tp.operator_id into v_operator from public.tour_packages tp where tp.id = v_package;
    end if;
    v_route := left(btrim(ord.title), 160);
    v_author := left(split_part(btrim(ord.contact_name), ' ', 1), 40);
  end if;

  if v_author is null or char_length(v_author) < 1 then
    v_author := 'Pelanggan';
  end if;
  if v_route is null or char_length(btrim(v_route)) < 1 then
    v_route := 'Perjalanan';
  end if;

  begin
    insert into public.trip_reviews (
      customer_id, booking_id, order_id, operator_id, tour_package_id,
      kind, rating, body, author_name, route_label
    ) values (
      auth.uid(), p_booking, p_order, v_operator, v_package,
      v_kind, p_rating, v_body, v_author, left(btrim(v_route), 160)
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ulasan untuk pesanan ini sudah ada';
  end;
  return v_id;
end
$$;

create or replace function public.attach_trip_review_photo(p_review uuid, p_path text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_customer uuid;
  v_created timestamptz;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'masuk dulu';
  end if;
  select customer_id, created_at into v_customer, v_created from public.trip_reviews where id = p_review;
  if v_customer is null or v_customer <> auth.uid() then
    raise exception 'ulasan tidak ditemukan';
  end if;
  if v_created < now() - interval '15 minutes' then
    raise exception 'foto hanya bisa ditambah saat ulasan dikirim';
  end if;
  if p_path !~ ('^' || p_review::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
    raise exception 'berkas foto tidak valid';
  end if;
  select count(*) into v_count from public.trip_review_photos where review_id = p_review;
  if v_count >= 3 then
    raise exception 'maksimal 3 foto';
  end if;
  insert into public.trip_review_photos (review_id, path) values (p_review, p_path) returning id into v_id;
  return v_id;
end
$$;

create or replace function public.reply_trip_review(p_review uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_operator uuid;
  v_body text;
begin
  if auth.uid() is null then
    raise exception 'masuk dulu';
  end if;
  select operator_id into v_operator from public.trip_reviews where id = p_review;
  if v_operator is null then
    raise exception 'ulasan ini tidak punya operator';
  end if;
  if not public.has_operator_access(v_operator, 'orders') then
    raise exception 'bukan ulasan operator ini';
  end if;
  v_body := btrim(coalesce(p_body, ''));
  if char_length(v_body) < 2 or char_length(v_body) > 600 then
    raise exception 'balasan 2 sampai 600 karakter';
  end if;
  update public.trip_reviews
  set reply_body = v_body, reply_at = now(), reply_by = auth.uid()
  where id = p_review;
end
$$;

create or replace function public.set_trip_review_status(p_review uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'hanya admin platform';
  end if;
  if p_status not in ('published', 'hidden') then
    raise exception 'status tidak valid';
  end if;
  update public.trip_reviews set status = p_status where id = p_review;
  if not found then
    raise exception 'ulasan tidak ditemukan';
  end if;
end
$$;

-- Daftar penerima pengingat. Hanya service role; jangan dibuka ke anon.
create or replace function public.due_review_reminders(p_limit integer)
returns table (
  target text,
  target_id uuid,
  email text,
  person text,
  title text
)
language sql
stable
security definer
set search_path = public
as $$
  with boat as (
    select
      'booking'::text as target,
      b.id as target_id,
      b.contact_email as email,
      b.contact_name as person,
      b.code as title,
      b.paid_at as sort_at
    from public.bookings b
    where b.status = 'paid'
      and b.payment_status = 'paid'
      and b.contact_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
      and not exists (select 1 from public.trip_reviews r where r.booking_id = b.id)
      and not exists (select 1 from public.review_reminders m where m.booking_id = b.id)
      and (
        select min(d.depart_at)
        from public.booking_items bi
        join public.departures d on d.id = bi.departure_id
        where bi.booking_id = b.id
      ) < now() - interval '2 hours'
  ),
  tours as (
    select
      'order'::text,
      o.id,
      o.contact_email,
      o.contact_name,
      left(o.title, 160),
      o.updated_at
    from public.orders o
    where o.kind in ('tour_package', 'ai_tour')
      and o.status in ('deposit_paid', 'paid', 'completed')
      and o.travel_date < (timezone('Asia/Makassar', now()))::date
      and o.contact_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
      and not exists (select 1 from public.trip_reviews r where r.order_id = o.id)
      and not exists (select 1 from public.review_reminders m where m.order_id = o.id)
  )
  select q.target, q.target_id, q.email, q.person, q.title
  from (
    select * from boat
    union all
    select * from tours
  ) q
  order by q.sort_at nulls last
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke all on function public.submit_trip_review(uuid, uuid, integer, text) from public, anon;
revoke all on function public.attach_trip_review_photo(uuid, text) from public, anon;
revoke all on function public.reply_trip_review(uuid, text) from public, anon;
revoke all on function public.set_trip_review_status(uuid, text) from public, anon;
revoke all on function public.due_review_reminders(integer) from public, anon, authenticated;

grant execute on function public.submit_trip_review(uuid, uuid, integer, text) to authenticated;
grant execute on function public.attach_trip_review_photo(uuid, text) to authenticated;
grant execute on function public.reply_trip_review(uuid, text) to authenticated;
grant execute on function public.set_trip_review_status(uuid, text) to authenticated;
grant execute on function public.due_review_reminders(integer) to service_role;
