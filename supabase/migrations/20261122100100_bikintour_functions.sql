-- Fungsi keamanan, harga, booking, check-in, settlement. Sumber kebenaran pembulatan: rupiah_mul_bps.

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.platform_roles
    where user_id = auth.uid() and role = 'platform_admin'
  );
$$;

create or replace function public.is_platform_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.platform_roles
    where user_id = auth.uid() and role in ('platform_staff', 'platform_admin')
  );
$$;

create or replace function public.operator_permissions(op uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_platform_staff() then
      '{"boats":true,"routes":true,"schedules":true,"fares":true,"orders":true,"checkin":true,"changes":true,"finance":true,"team":true,"profile":true}'::jsonb
    else coalesce((
      select case
        when m.role = 'operator_owner' then
          '{"boats":true,"routes":true,"schedules":true,"fares":true,"orders":true,"checkin":true,"changes":true,"finance":true,"team":true,"profile":true}'::jsonb
        else m.permissions
      end
      from public.operator_memberships m
      where m.operator_id = op and m.user_id = auth.uid()
    ), '{}'::jsonb)
  end;
$$;

create or replace function public.has_operator_access(op uuid, perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((public.operator_permissions(op) ->> perm)::boolean, false);
$$;

create or replace function public.current_actor_label()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_platform_admin() then 'platform_admin'
    when public.is_platform_staff() then 'platform_staff'
    else coalesce(
      (select role::text from public.operator_memberships where user_id = auth.uid() limit 1),
      case when auth.uid() is null then 'system' else 'customer' end
    )
  end;
$$;

create or replace function public.write_audit(
  p_action text,
  p_entity text,
  p_entity_id uuid,
  p_operator uuid,
  p_before jsonb,
  p_after jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('bikintour.skip_audit', true), '') = 'on' then
    return;
  end if;
  insert into public.audit_logs (actor_id, actor_role, operator_id, action, entity_type, entity_id, before_data, after_data)
  values (auth.uid(), public.current_actor_label(), p_operator, p_action, p_entity, p_entity_id, p_before, p_after);
end
$$;

create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_j jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  old_j jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  op uuid;
begin
  if coalesce(current_setting('bikintour.skip_audit', true), '') = 'on' then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'departures' and tg_op = 'UPDATE'
     and (new_j - 'seats_sold' - 'updated_at') = (old_j - 'seats_sold' - 'updated_at') then
    return new;
  end if;
  if tg_table_name = 'operators' then
    op := coalesce((new_j->>'id')::uuid, (old_j->>'id')::uuid);
  else
    op := coalesce((new_j->>'operator_id')::uuid, (old_j->>'operator_id')::uuid);
  end if;
  perform public.write_audit(tg_op, tg_table_name, coalesce((new_j->>'id')::uuid, (old_j->>'id')::uuid), op, old_j, new_j);
  return coalesce(new, old);
end
$$;

create or replace function public.operators_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not public.is_platform_admin() then
      if not (
        old.status in ('draft', 'rejected')
        and new.status = 'pending_review'
        and public.has_operator_access(old.id, 'profile')
      ) then
        raise exception 'status operator hanya dapat diubah admin platform';
      end if;
    end if;
    if new.status in ('rejected', 'suspended') and char_length(btrim(coalesce(new.status_reason, ''))) < 3 then
      raise exception 'penolakan dan penangguhan wajib menyertakan alasan';
    end if;
  end if;
  return new;
end
$$;

create or replace function public.block_operator_move()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;
  return new;
end
$$;

create or replace function public.documents_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'uploaded';
    new.reviewed_by := null;
    new.reviewed_at := null;
  elsif new.status is distinct from old.status or new.reviewed_by is distinct from old.reviewed_by then
    if coalesce(current_setting('bikintour.allow_document_review', true), '') <> 'on' then
      raise exception 'status dokumen hanya berubah setelah admin memeriksanya';
    end if;
  end if;
  return new;
end
$$;

create or replace function public.same_operator_boat_route()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  boat_op uuid;
  route_op uuid;
begin
  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;
  select operator_id into boat_op from public.boats where id = new.boat_id;
  select operator_id into route_op from public.routes where id = new.route_id;
  if boat_op is null or route_op is null or boat_op <> new.operator_id or route_op <> new.operator_id then
    raise exception 'boat dan rute harus milik operator yang sama';
  end if;
  return new;
end
$$;

create or replace function public.fare_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  route_op uuid;
begin
  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;
  select operator_id into route_op from public.routes where id = new.route_id;
  if route_op is distinct from new.operator_id then
    raise exception 'harga harus pada rute operator yang sama';
  end if;
  return new;
end
$$;

create or replace function public.boat_image_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  boat_op uuid;
begin
  select operator_id into boat_op from public.boats where id = new.boat_id;
  if boat_op is distinct from new.operator_id then
    raise exception 'foto tidak sesuai operator boat';
  end if;
  return new;
end
$$;

create or replace function public.departures_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.boats;
  r public.routes;
  op public.operators;
  active_items integer;
begin
  if tg_op = 'INSERT' then
    new.seats_sold := 0;
  end if;

  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;

  if tg_op = 'UPDATE' and new.seats_sold is distinct from old.seats_sold
     and coalesce(current_setting('bikintour.allow_quota_change', true), '') <> 'on' then
    raise exception 'kuota terjual tidak dapat diubah langsung';
  end if;

  select * into b from public.boats where id = new.boat_id;
  select * into r from public.routes where id = new.route_id;
  select * into op from public.operators where id = new.operator_id;
  if b.id is null or r.id is null or op.id is null then
    raise exception 'boat, rute, atau operator tidak ditemukan';
  end if;
  if b.operator_id <> new.operator_id or r.operator_id <> new.operator_id then
    raise exception 'boat dan rute harus milik operator yang sama';
  end if;
  if new.capacity > b.passenger_capacity then
    raise exception 'kapasitas jadwal melebihi kapasitas boat';
  end if;
  if new.sell_quota > new.capacity or new.sell_quota < new.seats_sold then
    raise exception 'kuota jual harus di antara kursi terjual dan kapasitas';
  end if;
  if new.arrive_at <= new.depart_at then
    raise exception 'perkiraan tiba harus setelah berangkat';
  end if;
  if tg_op = 'UPDATE' and new.boat_id is distinct from old.boat_id and b.passenger_capacity < old.seats_sold then
    raise exception 'boat pengganti tidak cukup untuk reservasi aktif';
  end if;
  if new.status = 'published' and op.status <> 'approved' then
    raise exception 'hanya operator approved yang dapat memublikasikan keberangkatan';
  end if;
  if new.status = 'published' and (not b.is_active or not r.is_active) then
    raise exception 'boat atau rute nonaktif tidak dapat dipublikasikan';
  end if;
  if not public.is_platform_staff() and op.status <> 'approved' then
    raise exception 'operator belum disetujui atau sedang ditangguhkan';
  end if;

  if tg_op = 'UPDATE'
     and coalesce(current_setting('bikintour.allow_manifest_change', true), '') <> 'on'
     and (
       new.depart_at is distinct from old.depart_at
       or new.arrive_at is distinct from old.arrive_at
       or new.boat_id is distinct from old.boat_id
       or new.route_id is distinct from old.route_id
       or new.operator_id is distinct from old.operator_id
       or (new.status = 'cancelled' and old.status is distinct from 'cancelled')
     ) then
    select count(*) into active_items
    from public.booking_items bi
    where bi.departure_id = old.id
      and bi.ticket_status in ('pending', 'issued', 'checked_in');
    if active_items > 0 then
      raise exception 'perubahan berdampak pada booking aktif dan harus lewat workflow admin';
    end if;
  end if;
  return new;
end
$$;

create or replace function public.booking_items_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.departures;
begin
  if tg_op = 'UPDATE' and (
    new.operator_id is distinct from old.operator_id
    or new.departure_id is distinct from old.departure_id
    or new.base_price_idr is distinct from old.base_price_idr
    or new.commission_idr is distinct from old.commission_idr
    or new.operator_payable_idr is distinct from old.operator_payable_idr
  ) and coalesce(current_setting('bikintour.allow_item_mutation', true), '') <> 'on' then
    raise exception 'snapshot harga pesanan tidak boleh diubah';
  end if;
  select * into d from public.departures where id = new.departure_id;
  if d.operator_id is distinct from new.operator_id
     or d.boat_id is distinct from new.boat_id
     or d.route_id is distinct from new.route_id then
    raise exception 'item pesanan tidak sesuai operator, boat, atau rute keberangkatan';
  end if;
  return new;
end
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
  if new.role = 'operator_owner' then
    new.permissions := '{"boats":true,"routes":true,"schedules":true,"fares":true,"orders":true,"checkin":true,"changes":true,"finance":true,"team":true,"profile":true}'::jsonb;
  end if;
  return new;
end
$$;

drop trigger if exists operators_guard on public.operators;
create trigger operators_guard before update on public.operators
for each row execute function public.operators_guard();
drop trigger if exists operators_audit on public.operators;
create trigger operators_audit after insert or update or delete on public.operators
for each row execute function public.audit_row();

drop trigger if exists boats_move on public.boats;
create trigger boats_move before update on public.boats
for each row execute function public.block_operator_move();
drop trigger if exists boats_audit on public.boats;
create trigger boats_audit after insert or update or delete on public.boats
for each row execute function public.audit_row();

drop trigger if exists routes_move on public.routes;
create trigger routes_move before update on public.routes
for each row execute function public.block_operator_move();
drop trigger if exists routes_audit on public.routes;
create trigger routes_audit after insert or update or delete on public.routes
for each row execute function public.audit_row();

drop trigger if exists templates_same on public.schedule_templates;
create trigger templates_same before insert or update on public.schedule_templates
for each row execute function public.same_operator_boat_route();

drop trigger if exists departures_guard on public.departures;
create trigger departures_guard before insert or update on public.departures
for each row execute function public.departures_guard();
drop trigger if exists departures_audit on public.departures;
create trigger departures_audit after insert or update or delete on public.departures
for each row execute function public.audit_row();

drop trigger if exists fares_guard on public.fare_rules;
create trigger fares_guard before insert or update on public.fare_rules
for each row execute function public.fare_guard();
drop trigger if exists fares_audit on public.fare_rules;
create trigger fares_audit after insert or update or delete on public.fare_rules
for each row execute function public.audit_row();

drop trigger if exists commission_audit on public.commission_rules;
create trigger commission_audit after insert or update or delete on public.commission_rules
for each row execute function public.audit_row();

drop trigger if exists images_guard on public.boat_images;
create trigger images_guard before insert or update on public.boat_images
for each row execute function public.boat_image_guard();

drop trigger if exists docs_guard on public.operator_documents;
create trigger docs_guard before insert or update on public.operator_documents
for each row execute function public.documents_guard();

drop trigger if exists items_guard on public.booking_items;
create trigger items_guard before insert or update on public.booking_items
for each row execute function public.booking_items_guard();

drop trigger if exists members_guard on public.operator_memberships;
create trigger members_guard before insert or update on public.operator_memberships
for each row execute function public.memberships_guard();
drop trigger if exists members_audit on public.operator_memberships;
create trigger members_audit after insert or update or delete on public.operator_memberships
for each row execute function public.audit_row();

drop trigger if exists settlements_audit on public.settlements;
create trigger settlements_audit after insert or update or delete on public.settlements
for each row execute function public.audit_row();

create or replace function public.resolve_fare(p_route uuid, p_on date)
returns setof public.fare_rules
language sql
stable
security definer
set search_path = public
as $$
  select f.*
  from public.fare_rules f
  where f.route_id = p_route
    and f.is_active
    and f.valid_from <= p_on
    and (f.valid_to is null or f.valid_to >= p_on)
  order by (f.operator_id is not null) desc, f.valid_from desc, f.created_at desc
  limit 1;
$$;

create or replace function public.resolve_commission(p_operator uuid, p_on date)
returns setof public.commission_rules
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.commission_rules c
  where c.is_active
    and c.valid_from <= p_on
    and (c.valid_to is null or c.valid_to >= p_on)
    and (c.operator_id = p_operator or c.operator_id is null)
  order by (c.operator_id is not null) desc, c.valid_from desc, c.created_at desc
  limit 1;
$$;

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
begin
  if coalesce(p_adults, 0) < 0 or coalesce(p_children, 0) < 0 or coalesce(p_infants, 0) < 0 then
    raise exception 'jumlah penumpang tidak valid';
  end if;
  select * into d from public.departures where id = p_departure;
  if d.id is null then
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
    'commission_bps', c.commission_bps,
    'commission_idr', public.rupiah_mul_bps(subtotal, c.commission_bps),
    'infant_consumes_seat', f.infant_consumes_seat,
    'infant_policy', f.infant_policy,
    'cancel_policy', f.cancel_policy,
    'reschedule_policy', f.reschedule_policy,
    'currency', 'IDR'
  );
end
$$;

create or replace function public.expire_unpaid_bookings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  n integer := 0;
begin
  for b in
    select * from public.bookings
    where status = 'pending_payment' and created_at < now() - interval '30 minutes'
    for update
  loop
    perform set_config('bikintour.allow_quota_change', 'on', true);
    update public.departures d
    set seats_sold = greatest(d.seats_sold - src.seats, 0)
    from (
      select departure_id, count(*)::integer as seats
      from public.booking_items
      where booking_id = b.id and ticket_status = 'pending' and consumes_seat
      group by departure_id
    ) src
    where d.id = src.departure_id;
    update public.booking_items
    set ticket_status = 'cancelled'
    where booking_id = b.id and ticket_status = 'pending';
    update public.bookings
    set status = 'expired'
    where id = b.id;
    n := n + 1;
  end loop;
  return n;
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

create or replace function public.admin_create_booking(
  p_legs jsonb,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_customer uuid default null,
  p_mark_paid boolean default false,
  p_reference text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_platform_staff() then
    raise exception 'bukan staf platform';
  end if;
  if p_mark_paid and not public.is_platform_admin() then
    raise exception 'hanya admin platform yang dapat menandai pembayaran lunas';
  end if;
  perform set_config('bikintour.admin_booking', 'on', true);
  perform set_config('bikintour.booking_customer_id', coalesce(p_customer::text, ''), true);
  v_id := public.create_booking(p_legs, p_contact_name, p_contact_email, p_contact_phone, null);
  if p_mark_paid then
    perform public.confirm_booking_payment(v_id, 'platform_manual', coalesce(nullif(btrim(p_reference), ''), 'manual-admin'));
  end if;
  return v_id;
end
$$;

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
  if p_method = 'platform_simulation' then
    if b.customer_id is distinct from auth.uid() and not public.is_platform_admin() then
      raise exception 'simulasi pembayaran hanya untuk pemesan';
    end if;
  elsif p_method = 'platform_manual' then
    if not public.is_platform_admin() then
      raise exception 'operator tidak dapat menetapkan pembayaran menjadi lunas';
    end if;
  else
    raise exception 'metode pembayaran tidak dikenal';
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

create or replace function public.check_in_ticket(p_code text, p_departure uuid, p_method text default 'code')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.booking_items;
  b public.bookings;
  d public.departures;
  v_id uuid;
  updated_id uuid;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  if p_method not in ('qr', 'code') then raise exception 'metode check-in tidak valid'; end if;
  select * into item from public.booking_items where ticket_code = upper(btrim(p_code)) for update;
  if item.id is null then raise exception 'tiket tidak ditemukan'; end if;
  if not public.has_operator_access(item.operator_id, 'checkin') then
    raise exception 'tidak berwenang memeriksa tiket operator ini';
  end if;
  if item.departure_id is distinct from p_departure then
    raise exception 'tiket bukan untuk keberangkatan ini';
  end if;
  select * into b from public.bookings where id = item.booking_id;
  select * into d from public.departures where id = item.departure_id;
  if b.payment_status <> 'paid' or item.ticket_status <> 'issued' then
    raise exception 'tiket belum terbit atau tidak dapat dipakai';
  end if;
  if d.status in ('cancelled', 'draft') then
    raise exception 'keberangkatan tidak menerima check-in';
  end if;
  update public.booking_items
  set ticket_status = 'checked_in'
  where id = item.id and ticket_status = 'issued'
  returning id into updated_id;
  if updated_id is null then
    raise exception 'tiket sudah digunakan';
  end if;
  insert into public.check_ins (booking_item_id, departure_id, operator_id, checked_in_by, method)
  values (item.id, item.departure_id, item.operator_id, auth.uid(), p_method)
  returning id into v_id;
  perform public.write_audit(
    'check_in', 'check_ins', v_id, item.operator_id, null,
    jsonb_build_object('ticket_code', item.ticket_code, 'departure_id', item.departure_id, 'method', p_method)
  );
  return v_id;
end
$$;

create or replace function public.refund_booking_item(p_item uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.booking_items;
  b public.bookings;
  remaining integer;
begin
  if not public.is_platform_admin() then
    raise exception 'refund diproses admin platform';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'alasan refund wajib';
  end if;
  select * into item from public.booking_items where id = p_item for update;
  if item.id is null then raise exception 'item tidak ditemukan'; end if;
  if item.ticket_status = 'refunded' then raise exception 'item sudah direfund'; end if;
  if item.ticket_status not in ('pending', 'issued', 'checked_in') then
    raise exception 'status tiket tidak dapat direfund';
  end if;
  select * into b from public.bookings where id = item.booking_id for update;

  if item.consumes_seat and item.ticket_status in ('pending', 'issued', 'checked_in') then
    perform set_config('bikintour.allow_quota_change', 'on', true);
    update public.departures
    set seats_sold = greatest(seats_sold - 1, 0)
    where id = item.departure_id;
  end if;

  update public.booking_items
  set ticket_status = 'refunded', refund_required = false
  where id = item.id;

  if exists (select 1 from public.settlement_items si where si.booking_item_id = item.id) then
    insert into public.settlement_adjustments (
      operator_id, related_booking_item_id, original_settlement_id, amount_idr, reason, created_by
    )
    select item.operator_id, item.id, si.settlement_id, -item.operator_payable_idr, btrim(p_reason), auth.uid()
    from public.settlement_items si
    where si.booking_item_id = item.id;
  end if;

  select count(*) into remaining
  from public.booking_items
  where booking_id = b.id and ticket_status in ('pending', 'issued', 'checked_in');

  update public.bookings
  set status = case when remaining = 0 then 'refunded' else status end,
      payment_status = case
        when b.payment_status = 'paid' and remaining = 0 then 'refunded'
        when b.payment_status = 'paid' then 'partially_refunded'
        else payment_status
      end
  where id = b.id;

  insert into public.notifications (user_id, email, booking_id, title, body)
  values (
    b.customer_id, b.contact_email, b.id,
    'Refund diproses',
    'Item tiket ' || item.ticket_code || ' direfund. ' || btrim(p_reason)
  );
  perform public.write_audit(
    'refund_item', 'booking_items', item.id, item.operator_id,
    jsonb_build_object('ticket_status', item.ticket_status, 'payable', item.operator_payable_idr),
    jsonb_build_object('ticket_status', 'refunded', 'reason', btrim(p_reason))
  );
end
$$;

create or replace function public.submit_change_request(
  p_departure uuid,
  p_type text,
  p_depart timestamptz,
  p_arrive timestamptz,
  p_boat uuid,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.departures;
  v_id uuid;
  impact jsonb;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  select * into d from public.departures where id = p_departure;
  if d.id is null then raise exception 'keberangkatan tidak ditemukan'; end if;
  if not (public.has_operator_access(d.operator_id, 'changes') or public.is_platform_staff()) then
    raise exception 'tidak berwenang mengajukan perubahan';
  end if;
  if p_type not in ('schedule_change', 'departure_cancel') then
    raise exception 'jenis perubahan tidak valid';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'alasan wajib diisi';
  end if;
  select jsonb_build_object(
    'active_items', count(*),
    'active_bookings', count(distinct booking_id),
    'passengers', coalesce(jsonb_agg(distinct passenger_name), '[]'::jsonb)
  ) into impact
  from public.booking_items
  where departure_id = d.id and ticket_status in ('pending', 'issued', 'checked_in');

  insert into public.departure_change_requests (
    operator_id, departure_id, request_type, proposed_depart_at, proposed_arrive_at,
    proposed_boat_id, reason, impact_summary, requested_by
  ) values (
    d.operator_id, d.id, p_type::public.change_request_type, p_depart, p_arrive, p_boat,
    btrim(p_reason), impact, auth.uid()
  ) returning id into v_id;
  perform public.write_audit('submit_change', 'departure_change_requests', v_id, d.operator_id, null, impact);
  return v_id;
end
$$;

create or replace function public.review_change_request(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.departure_change_requests;
  b record;
begin
  if not public.is_platform_admin() then
    raise exception 'perubahan pada booking aktif diputuskan admin platform';
  end if;
  select * into req from public.departure_change_requests where id = p_id for update;
  if req.id is null or req.status <> 'pending' then
    raise exception 'pengajuan tidak menunggu keputusan';
  end if;
  if not p_approve then
    update public.departure_change_requests
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
    where id = req.id;
    return;
  end if;

  perform set_config('bikintour.allow_manifest_change', 'on', true);
  if req.request_type = 'departure_cancel' then
    update public.departures set status = 'cancelled' where id = req.departure_id;
    update public.booking_items
    set refund_required = true
    where departure_id = req.departure_id and ticket_status in ('pending', 'issued', 'checked_in');
  else
    if req.proposed_depart_at is null or req.proposed_arrive_at is null then
      raise exception 'jadwal baru wajib diisi';
    end if;
    update public.departures
    set depart_at = req.proposed_depart_at,
        arrive_at = req.proposed_arrive_at,
        boat_id = coalesce(req.proposed_boat_id, boat_id),
        booking_cutoff_at = req.proposed_depart_at - interval '2 hours'
    where id = req.departure_id;
  end if;

  for b in
    select distinct bk.id, bk.customer_id, bk.contact_email, bk.code
    from public.booking_items bi
    join public.bookings bk on bk.id = bi.booking_id
    where bi.departure_id = req.departure_id
      and bi.ticket_status in ('pending', 'issued', 'checked_in', 'refunded')
  loop
    insert into public.notifications (user_id, email, booking_id, title, body)
    values (
      b.customer_id,
      b.contact_email,
      b.id,
      case when req.request_type = 'departure_cancel' then 'Keberangkatan dibatalkan' else 'Jadwal keberangkatan berubah' end,
      'Pesanan ' || b.code || ' terdampak. ' || coalesce(p_note, req.reason)
    );
  end loop;

  update public.departure_change_requests
  set status = 'applied', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
  where id = req.id;
  perform public.write_audit(
    'apply_change', 'departure_change_requests', req.id, req.operator_id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'applied', 'type', req.request_type, 'note', p_note)
  );
end
$$;

create or replace function public.build_settlement(p_operator uuid, p_start date, p_end date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_sales integer := 0;
  v_commission integer := 0;
  v_fee integer := 0;
  v_adjust integer := 0;
  v_count integer := 0;
begin
  if not public.is_platform_admin() then
    raise exception 'settlement dibuat admin platform';
  end if;
  if p_end < p_start then raise exception 'periode tidak valid'; end if;
  if exists (
    select 1 from public.settlements
    where operator_id = p_operator and period_start = p_start and period_end = p_end and status <> 'void'
  ) then
    raise exception 'periode settlement ini sudah ada';
  end if;

  select
    coalesce(sum(bi.base_price_idr), 0),
    coalesce(sum(bi.commission_idr), 0),
    coalesce(sum(bi.service_fee_idr), 0),
    count(*)
  into v_sales, v_commission, v_fee, v_count
  from public.booking_items bi
  join public.bookings bk on bk.id = bi.booking_id
  where bi.operator_id = p_operator
    and bk.payment_status in ('paid', 'partially_refunded', 'refunded')
    and bk.paid_at::date between p_start and p_end
    and bi.ticket_status in ('issued', 'checked_in', 'no_show')
    and not exists (select 1 from public.settlement_items si where si.booking_item_id = bi.id);

  select coalesce(sum(amount_idr), 0) into v_adjust
  from public.settlement_adjustments
  where operator_id = p_operator and settlement_id is null;

  if v_count = 0 and v_adjust = 0 then
    raise exception 'tidak ada transaksi yang memenuhi syarat';
  end if;

  insert into public.settlements (
    id, operator_id, period_start, period_end, sales_idr, commission_idr,
    service_fee_idr, adjustment_idr, payable_idr, status, created_by
  ) values (
    v_id, p_operator, p_start, p_end, v_sales, v_commission, v_fee, v_adjust,
    v_sales - v_commission + v_adjust, 'ready', auth.uid()
  );

  insert into public.settlement_items (settlement_id, booking_item_id, base_price_idr, commission_idr, operator_payable_idr)
  select v_id, bi.id, bi.base_price_idr, bi.commission_idr, bi.operator_payable_idr
  from public.booking_items bi
  join public.bookings bk on bk.id = bi.booking_id
  where bi.operator_id = p_operator
    and bk.payment_status in ('paid', 'partially_refunded', 'refunded')
    and bk.paid_at::date between p_start and p_end
    and bi.ticket_status in ('issued', 'checked_in', 'no_show')
    and not exists (select 1 from public.settlement_items si where si.booking_item_id = bi.id);

  update public.settlement_adjustments
  set settlement_id = v_id
  where operator_id = p_operator and settlement_id is null;

  perform public.write_audit(
    'build_settlement', 'settlements', v_id, p_operator, null,
    jsonb_build_object('sales_idr', v_sales, 'commission_idr', v_commission, 'service_fee_idr', v_fee, 'adjustment_idr', v_adjust, 'payable_idr', v_sales - v_commission + v_adjust)
  );
  return v_id;
end
$$;

create or replace function public.mark_settlement_paid(p_id uuid, p_reference text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.settlements;
begin
  if not public.is_platform_admin() then
    raise exception 'pencairan dicatat admin platform';
  end if;
  if p_reference is null or char_length(btrim(p_reference)) < 4 then
    raise exception 'referensi transfer wajib';
  end if;
  select * into s from public.settlements where id = p_id for update;
  if s.id is null or s.status not in ('ready', 'draft') then
    raise exception 'settlement tidak dapat ditandai lunas';
  end if;
  update public.settlements
  set status = 'paid',
      transfer_reference = btrim(p_reference),
      paid_at = now(),
      paid_by = auth.uid(),
      notes = coalesce(p_note, notes)
  where id = s.id;
end
$$;

create or replace function public.attach_settlement_proof(p_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'bukti transfer diunggah admin platform';
  end if;
  update public.settlements set proof_storage_path = p_path where id = p_id;
end
$$;

create or replace function public.review_document(p_id uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  doc public.operator_documents;
begin
  if not public.is_platform_admin() then
    raise exception 'dokumen diperiksa admin platform';
  end if;
  if p_status not in ('under_review', 'verified', 'rejected') then
    raise exception 'status dokumen tidak valid';
  end if;
  if p_status = 'rejected' and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'penolakan dokumen wajib berisi alasan';
  end if;
  select * into doc from public.operator_documents where id = p_id;
  if doc.id is null then raise exception 'dokumen tidak ditemukan'; end if;
  perform set_config('bikintour.allow_document_review', 'on', true);
  update public.operator_documents
  set status = p_status::public.document_status,
      review_note = p_note,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_id;
  perform public.write_audit(
    'review_document', 'operator_documents', p_id, doc.operator_id,
    jsonb_build_object('status', doc.status),
    jsonb_build_object('status', p_status, 'note', p_note)
  );
end
$$;

create or replace function public.review_port_request(p_id uuid, p_approve boolean, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.port_requests;
  v_port uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'master pelabuhan dikelola admin platform';
  end if;
  select * into req from public.port_requests where id = p_id for update;
  if req.id is null or req.status <> 'pending' then
    raise exception 'pengajuan pelabuhan tidak menunggu';
  end if;
  if not p_approve then
    update public.port_requests
    set status = 'rejected', review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
    where id = req.id;
    return null;
  end if;
  select id into v_port
  from public.ports
  where lower(name) = lower(req.name) and lower(city) = lower(req.city);
  if v_port is null then
    insert into public.ports (name, city, province, is_active)
    values (btrim(req.name), btrim(req.city), req.province, true)
    returning id into v_port;
  end if;
  update public.port_requests
  set status = 'approved', resulting_port_id = v_port, review_note = p_note,
      reviewed_by = auth.uid(), reviewed_at = now()
  where id = req.id;
  return v_port;
end
$$;

create or replace function public.register_operator(
  p_legal text,
  p_brand text,
  p_phone text,
  p_email text,
  p_description text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_slug text;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  if exists (
    select 1 from public.operator_memberships m
    join public.operators o on o.id = m.operator_id
    where m.user_id = auth.uid() and m.role = 'operator_owner'
      and o.status in ('draft', 'pending_review')
  ) then
    raise exception 'pengajuan operator Anda masih berjalan';
  end if;
  v_slug := trim(both '-' from regexp_replace(lower(coalesce(p_brand, '')), '[^a-z0-9]+', '-', 'g'));
  if v_slug is null or char_length(v_slug) < 2 then v_slug := 'operator'; end if;
  while exists (select 1 from public.operators where slug = v_slug) loop
    v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end loop;
  insert into public.operators (id, legal_name, brand_name, slug, status, email, phone, description, created_by)
  values (v_id, btrim(p_legal), btrim(p_brand), v_slug, 'pending_review', p_email, p_phone, p_description, auth.uid());
  insert into public.operator_memberships (operator_id, user_id, role)
  values (v_id, auth.uid(), 'operator_owner');
  insert into public.operator_applications (operator_id, applicant_user_id, payload, status)
  values (v_id, auth.uid(), jsonb_build_object('legal_name', p_legal, 'brand_name', p_brand, 'phone', p_phone, 'email', p_email), 'pending');
  return v_id;
end
$$;

create or replace function public.create_operator_invite(p_operator uuid, p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_role public.operator_role;
begin
  if not (public.is_platform_admin() or public.has_operator_access(p_operator, 'team')) then
    raise exception 'tidak berwenang mengundang anggota';
  end if;
  if p_role not in ('operator_owner', 'operator_staff') then
    raise exception 'peran undangan tidak valid';
  end if;
  v_role := p_role::public.operator_role;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.operator_invitations (operator_id, email, role, token_hash, expires_at, created_by, permissions)
  values (
    p_operator,
    lower(btrim(p_email)),
    v_role,
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    now() + interval '7 days',
    auth.uid(),
    case when v_role = 'operator_staff' then
      '{"boats":false,"routes":false,"schedules":true,"fares":false,"orders":true,"checkin":true,"changes":false,"finance":false,"team":false,"profile":false}'::jsonb
    else '{}'::jsonb end
  );
  return v_token;
end
$$;

create or replace function public.accept_operator_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  inv public.operator_invitations;
  v_email text;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into inv from public.operator_invitations where token_hash = v_hash for update;
  if inv.id is null or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'undangan tidak berlaku';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from lower(inv.email) then
    raise exception 'undangan ini untuk email lain';
  end if;
  insert into public.operator_memberships (operator_id, user_id, role, permissions)
  values (inv.operator_id, auth.uid(), inv.role, inv.permissions)
  on conflict (operator_id, user_id) do update
    set role = excluded.role,
        permissions = excluded.permissions;
  update public.operator_invitations set accepted_at = now() where id = inv.id;
  perform public.write_audit('accept_invite', 'operator_memberships', inv.id, inv.operator_id, null, jsonb_build_object('email', inv.email, 'role', inv.role));
  return inv.operator_id;
end
$$;

create or replace function public.claim_first_platform_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  if exists (select 1 from public.platform_roles where role = 'platform_admin') then
    raise exception 'admin platform sudah ada';
  end if;
  insert into public.platform_roles (user_id, role) values (auth.uid(), 'platform_admin');
end
$$;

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
    'can_claim_admin', auth.uid() is not null and not exists (select 1 from public.platform_roles where role = 'platform_admin'),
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

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'phone'
  )
  on conflict (id) do nothing;
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.auto_confirm_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end
$$;

drop trigger if exists on_auth_user_autoconfirm on auth.users;
create trigger on_auth_user_autoconfirm
before insert on auth.users
for each row execute function public.auto_confirm_user();
