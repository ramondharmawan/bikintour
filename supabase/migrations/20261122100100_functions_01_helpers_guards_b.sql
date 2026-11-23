-- lanjutan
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
  return new;
end
$$;
