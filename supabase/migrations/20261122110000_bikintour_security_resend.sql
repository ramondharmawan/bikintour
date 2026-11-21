-- Perbaikan tinjauan keamanan + verifikasi email.

drop trigger if exists on_auth_user_autoconfirm on auth.users;
drop function if exists public.auto_confirm_user();

create table if not exists public.email_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists email_verifications_user_idx on public.email_verifications (user_id);

alter table public.email_verifications enable row level security;

revoke all on public.email_verifications from anon, authenticated;

create or replace function public.request_email_verification(p_user uuid, p_email text, p_token_hash text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user is null or p_token_hash is null or char_length(p_token_hash) < 32 then
    raise exception 'permintaan verifikasi tidak valid';
  end if;
  if p_email is null or position('@' in p_email) = 0 then
    raise exception 'email tidak valid';
  end if;
  if auth.uid() is not null then
    if auth.uid() is distinct from p_user then
      raise exception 'verifikasi hanya untuk akun sendiri';
    end if;
  elsif not exists (
    select 1 from auth.users u
    where u.id = p_user
      and lower(u.email) = lower(btrim(p_email))
      and u.email_confirmed_at is null
      and u.created_at > now() - interval '30 minutes'
  ) then
    raise exception 'akun belum siap diverifikasi';
  end if;
  delete from public.email_verifications
  where user_id = p_user and consumed_at is null;
  insert into public.email_verifications (user_id, email, token_hash, expires_at)
  values (p_user, lower(btrim(p_email)), p_token_hash, now() + interval '24 hours');
end
$$;

create or replace function public.confirm_email_verification(p_token_hash text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.email_verifications;
begin
  if p_token_hash is null or char_length(p_token_hash) < 32 then
    raise exception 'tautan verifikasi tidak valid';
  end if;
  select * into v
  from public.email_verifications
  where token_hash = p_token_hash
  for update;
  if v.id is null or v.consumed_at is not null or v.expires_at < now() then
    raise exception 'tautan verifikasi tidak berlaku';
  end if;
  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = v.user_id;
  update public.email_verifications
  set consumed_at = now()
  where id = v.id;
end
$$;

revoke all on function public.request_email_verification(uuid, text, text) from public;
revoke all on function public.confirm_email_verification(text) from public;
grant execute on function public.request_email_verification(uuid, text, text) to authenticated, anon;
grant execute on function public.confirm_email_verification(text) to anon, authenticated;

create or replace function public.confirm_booking_payment(
  p_booking uuid,
  p_method text,
  p_reference text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'pesanan tidak ditemukan'; end if;
  if b.status <> 'pending_payment' or b.payment_status not in ('unpaid', 'pending') then
    raise exception 'pesanan tidak menunggu pembayaran';
  end if;
  if p_method <> 'platform_manual' then
    raise exception 'metode pembayaran tidak dikenal';
  end if;
  if not public.is_platform_admin() then
    raise exception 'pembayaran hanya dapat dicatat admin platform';
  end if;
  if p_reference is null or char_length(btrim(p_reference)) < 3 then
    raise exception 'referensi pembayaran wajib';
  end if;

  update public.bookings
  set status = 'paid', payment_status = 'paid', paid_at = now()
  where id = b.id;
  update public.booking_items
  set ticket_status = 'issued'
  where booking_id = b.id and ticket_status = 'pending';
  insert into public.payments (booking_id, amount_idr, status, method, reference, recorded_by)
  values (b.id, b.total_idr, 'paid', p_method, btrim(p_reference), auth.uid());
  perform public.write_audit(
    'confirm_payment', 'bookings', b.id, null, null,
    jsonb_build_object('method', p_method, 'reference', btrim(p_reference), 'amount_idr', b.total_idr)
  );
end
$$;

create or replace function public.claim_first_platform_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'admin platform hanya ditambahkan oleh pengelola sistem';
end
$$;

revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;

create or replace function public.session_context()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'platform_role', (select role from public.platform_roles where user_id = auth.uid()),
    'full_name', (select full_name from public.profiles where id = auth.uid()),
    'can_claim_admin', false,
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'operator_id', m.operator_id,
        'role', m.role,
        'brand_name', o.brand_name,
        'status', o.status,
        'permissions', public.operator_permissions(m.operator_id)
      ) order by o.brand_name)
      from public.operator_memberships m
      join public.operators o on o.id = m.operator_id
      where m.user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;

create or replace function public.memberships_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and (
    new.user_id is distinct from old.user_id or new.operator_id is distinct from old.operator_id
  ) then
    raise exception 'relasi anggota tidak boleh dipindahkan';
  end if;
  if tg_op = 'UPDATE' and old.role = 'operator_owner' and new.role is distinct from old.role
     and not public.is_platform_admin() then
    raise exception 'peran pemilik operator hanya dapat diubah admin platform';
  end if;
  if tg_op = 'DELETE' and old.role = 'operator_owner' and not public.is_platform_admin() then
    raise exception 'pemilik operator hanya dapat dihapus admin platform';
  end if;
  if tg_op = 'DELETE' and old.role = 'operator_owner'
     and (select count(*) from public.operator_memberships m where m.operator_id = old.operator_id and m.role = 'operator_owner') <= 1
     and not public.is_platform_admin() then
    raise exception 'operator harus punya minimal satu pemilik';
  end if;
  if tg_op <> 'DELETE' and new.role = 'operator_owner' then
    new.permissions := '{"boats":true,"routes":true,"schedules":true,"fares":true,"orders":true,"checkin":true,"changes":true,"finance":true,"team":true,"profile":true}'::jsonb;
  end if;
  return coalesce(new, old);
end
$$;

drop trigger if exists members_guard on public.operator_memberships;
create trigger members_guard before insert or update or delete on public.operator_memberships
for each row execute function public.memberships_guard();

drop policy if exists memberships_update on public.operator_memberships;
drop policy if exists memberships_delete on public.operator_memberships;

create policy memberships_update on public.operator_memberships for update to authenticated
using (
  public.is_platform_admin()
  or (
    exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
    and user_id <> auth.uid()
    and role <> 'operator_owner'
  )
)
with check (
  public.is_platform_admin()
  or (
    exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
    and user_id <> auth.uid()
    and role <> 'operator_owner'
  )
);

create policy memberships_delete on public.operator_memberships for delete to authenticated
using (
  public.is_platform_admin()
  or (
    exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
    and user_id <> auth.uid()
    and role <> 'operator_owner'
  )
);

create or replace function public.quote_departure(
  p_departure uuid,
  p_adults integer,
  p_children integer,
  p_infants integer
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  d public.departures;
  f public.fare_rules;
  c public.commission_rules;
  v_on date;
  subtotal integer;
  fee integer;
  seats integer;
  op_status public.operator_status;
begin
  if coalesce(p_adults, 0) < 0 or coalesce(p_children, 0) < 0 or coalesce(p_infants, 0) < 0 then
    raise exception 'jumlah penumpang tidak valid';
  end if;
  select * into d from public.departures where id = p_departure;
  if d.id is null or d.status <> 'published' then
    raise exception 'keberangkatan tidak ditemukan';
  end if;
  select status into op_status from public.operators where id = d.operator_id;
  if op_status is distinct from 'approved' then
    raise exception 'keberangkatan tidak ditemukan';
  end if;
  v_on := (d.depart_at at time zone 'Asia/Makassar')::date;
  select * into f from public.resolve_fare(d.route_id, v_on);
  if f.id is null then
    raise exception 'harga untuk rute dan tanggal ini belum diatur';
  end if;
  select * into c from public.resolve_commission(d.operator_id, v_on);
  if c.id is null then
    raise exception 'aturan komisi belum diatur';
  end if;
  if p_infants > p_adults * f.max_infants_per_adult then
    raise exception 'jumlah bayi melebihi kebijakan kursi bayi';
  end if;
  subtotal := p_adults * f.adult_price_idr + p_children * f.child_price_idr + p_infants * f.infant_price_idr;
  fee := public.rupiah_mul_bps(p_adults * f.adult_price_idr, c.service_fee_bps)
    + public.rupiah_mul_bps(p_children * f.child_price_idr, c.service_fee_bps)
    + public.rupiah_mul_bps(p_infants * f.infant_price_idr, c.service_fee_bps);
  if subtotal > 0 then
    fee := fee + c.service_fee_flat_idr;
  end if;
  seats := p_adults + p_children + case when f.infant_consumes_seat then p_infants else 0 end;
  return jsonb_build_object(
    'departure_id', d.id,
    'seats', seats,
    'remaining', d.sell_quota - d.seats_sold,
    'adults', p_adults,
    'children', p_children,
    'infants', p_infants,
    'adult_price_idr', f.adult_price_idr,
    'child_price_idr', f.child_price_idr,
    'infant_price_idr', f.infant_price_idr,
    'subtotal_idr', subtotal,
    'service_fee_idr', fee,
    'service_fee_bps', c.service_fee_bps,
    'service_fee_flat_idr', case when subtotal > 0 then c.service_fee_flat_idr else 0 end,
    'total_idr', subtotal + fee,
    'infant_consumes_seat', f.infant_consumes_seat,
    'infant_policy', f.infant_policy,
    'cancel_policy', f.cancel_policy,
    'reschedule_policy', f.reschedule_policy,
    'currency', 'IDR'
  );
end
$$;

create or replace function public.create_booking(
  p_legs jsonb,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_expected_total integer default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid;
  v_booking uuid := gen_random_uuid();
  v_code text;
  leg jsonb;
  pax jsonb;
  dep_ids uuid[];
  d public.departures;
  f public.fare_rules;
  c public.commission_rules;
  v_on date;
  v_type text;
  v_name text;
  v_base integer;
  v_consumes boolean;
  v_seats integer;
  v_subtotal integer := 0;
  v_fee integer := 0;
  v_commission integer;
  v_fee_line integer;
  v_flat integer := 0;
  v_first_item uuid;
  v_item uuid;
  v_brand text;
  v_boat text;
  v_route text;
  pending_count integer;
  recent_count integer;
begin
  perform public.expire_unpaid_bookings();

  if coalesce(current_setting('bikintour.admin_booking', true), '') = 'on' then
    if not public.is_platform_staff() then
      raise exception 'bukan staf platform';
    end if;
    v_customer := nullif(current_setting('bikintour.booking_customer_id', true), '')::uuid;
  else
    v_customer := auth.uid();
    if v_customer is null then
      raise exception 'masuk terlebih dahulu';
    end if;
    select count(*) into pending_count
    from public.bookings
    where customer_id = v_customer and status = 'pending_payment';
    if pending_count >= 2 then
      raise exception 'selesaikan atau tunggu kedaluwarsa pesanan menunggu bayar terlebih dahulu';
    end if;
    select count(*) into recent_count
    from public.bookings
    where customer_id = v_customer and created_at > now() - interval '2 minutes';
    if recent_count >= 1 then
      raise exception 'tunggu sebentar sebelum membuat pesanan baru';
    end if;
  end if;

  if p_contact_name is null or char_length(btrim(p_contact_name)) < 2 then
    raise exception 'nama kontak wajib';
  end if;
  if p_contact_email is null or position('@' in p_contact_email) = 0 then
    raise exception 'email kontak wajib';
  end if;
  if p_contact_phone is null or char_length(btrim(p_contact_phone)) < 8 then
    raise exception 'telepon kontak wajib';
  end if;
  if jsonb_typeof(p_legs) <> 'array' or jsonb_array_length(p_legs) < 1 or jsonb_array_length(p_legs) > 4 then
    raise exception 'perjalanan tidak valid';
  end if;

  select array_agg(distinct (value->>'departure_id')::uuid)
  into dep_ids
  from jsonb_array_elements(p_legs);
  if dep_ids is null or array_length(dep_ids, 1) <> jsonb_array_length(p_legs) then
    raise exception 'keberangkatan duplikat atau tidak valid';
  end if;

  perform 1 from public.departures where id = any (dep_ids) order by id for update;
  if (select count(*) from public.departures where id = any (dep_ids)) <> array_length(dep_ids, 1) then
    raise exception 'keberangkatan tidak ditemukan';
  end if;

  v_code := 'BT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.bookings (
    id, code, customer_id, contact_name, contact_email, contact_phone,
    status, payment_status, subtotal_idr, service_fee_idr, total_idr
  ) values (
    v_booking, v_code, v_customer, btrim(p_contact_name), btrim(p_contact_email), btrim(p_contact_phone),
    'pending_payment', 'unpaid', 0, 0, 0
  );

  for leg in select value from jsonb_array_elements(p_legs)
  loop
    select * into d from public.departures where id = (leg->>'departure_id')::uuid;
    if d.status <> 'published' then
      raise exception 'keberangkatan tidak dibuka';
    end if;
    if d.booking_cutoff_at <= now() then
      raise exception 'batas pemesanan sudah lewat';
    end if;
    if not exists (select 1 from public.operators o where o.id = d.operator_id and o.status = 'approved') then
      raise exception 'operator tidak aktif';
    end if;
    v_on := (d.depart_at at time zone 'Asia/Makassar')::date;
    select * into f from public.resolve_fare(d.route_id, v_on);
    if f.id is null then raise exception 'harga belum tersedia'; end if;
    select * into c from public.resolve_commission(d.operator_id, v_on);
    if c.id is null then raise exception 'komisi belum diatur'; end if;
    select o.brand_name, b.name, r.name into v_brand, v_boat, v_route
    from public.operators o
    join public.boats b on b.id = d.boat_id
    join public.routes r on r.id = d.route_id
    where o.id = d.operator_id;
    if jsonb_typeof(leg->'passengers') <> 'array'
       or jsonb_array_length(leg->'passengers') < 1
       or jsonb_array_length(leg->'passengers') > 20 then
      raise exception 'daftar penumpang tidak valid';
    end if;
    if (select count(*) from jsonb_array_elements(leg->'passengers') p where p->>'type' = 'adult') < 1 then
      raise exception 'minimal satu penumpang dewasa';
    end if;
    if (select count(*) from jsonb_array_elements(leg->'passengers') p where p->>'type' = 'infant')
       > (select count(*) from jsonb_array_elements(leg->'passengers') p where p->>'type' = 'adult') * f.max_infants_per_adult then
      raise exception 'jumlah bayi melebihi kebijakan';
    end if;

    v_seats := 0;
    for pax in select value from jsonb_array_elements(leg->'passengers')
    loop
      v_type := pax->>'type';
      v_name := btrim(pax->>'name');
      if v_name is null or char_length(v_name) < 2 then
        raise exception 'nama penumpang wajib';
      end if;
      if v_type = 'adult' then
        v_base := f.adult_price_idr; v_consumes := true;
      elsif v_type = 'child' then
        v_base := f.child_price_idr; v_consumes := true;
      elsif v_type = 'infant' then
        v_base := f.infant_price_idr; v_consumes := f.infant_consumes_seat;
      else
        raise exception 'jenis penumpang tidak valid';
      end if;
      v_commission := public.rupiah_mul_bps(v_base, c.commission_bps);
      v_fee_line := public.rupiah_mul_bps(v_base, c.service_fee_bps);
      v_subtotal := v_subtotal + v_base;
      v_fee := v_fee + v_fee_line;
      if v_consumes then v_seats := v_seats + 1; end if;
      insert into public.booking_items (
        booking_id, operator_id, departure_id, route_id, boat_id,
        passenger_name, passenger_type, operator_brand, consumes_seat,
        base_price_idr, commission_bps, commission_idr, service_fee_idr,
        operator_payable_idr, customer_charge_idr,
        fare_rule_id, commission_rule_id,
        cancel_policy_snapshot, reschedule_policy_snapshot, infant_policy_snapshot,
        ticket_code, ticket_status
      ) values (
        v_booking, d.operator_id, d.id, d.route_id, d.boat_id,
        v_name, v_type::public.passenger_type, v_brand, v_consumes,
        v_base, c.commission_bps, v_commission, v_fee_line,
        v_base - v_commission, v_base + v_fee_line,
        f.id, c.id,
        f.cancel_policy, f.reschedule_policy, f.infant_policy,
        'T' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
        'pending'
      ) returning id into v_item;
      if v_first_item is null then v_first_item := v_item; end if;
    end loop;

    if d.seats_sold + v_seats > d.sell_quota then
      raise exception 'kuota tidak cukup';
    end if;
    perform set_config('bikintour.allow_quota_change', 'on', true);
    update public.departures set seats_sold = seats_sold + v_seats where id = d.id;
    v_flat := v_flat + c.service_fee_flat_idr;
  end loop;

  if v_subtotal > 0 and v_first_item is not null and v_flat > 0 then
    v_fee := v_fee + v_flat;
    perform set_config('bikintour.allow_item_mutation', 'on', true);
    update public.booking_items
    set service_fee_idr = service_fee_idr + v_flat,
        customer_charge_idr = customer_charge_idr + v_flat
    where id = v_first_item;
  end if;

  if p_expected_total is not null and p_expected_total <> v_subtotal + v_fee then
    raise exception 'harga berubah, muat ulang sebelum memesan';
  end if;

  update public.bookings
  set subtotal_idr = v_subtotal,
      service_fee_idr = v_fee,
      total_idr = v_subtotal + v_fee
  where id = v_booking;

  perform public.write_audit(
    'create_booking', 'bookings', v_booking, null,
    null,
    jsonb_build_object('code', v_code, 'subtotal_idr', v_subtotal, 'service_fee_idr', v_fee, 'total_idr', v_subtotal + v_fee)
  );
  return v_booking;
end
$$;
