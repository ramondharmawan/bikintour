-- Pricing, quote, booking, payments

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
  op_status public.operator_status;
begin
  if coalesce(p_adults, 0) < 0 or coalesce(p_children, 0) < 0 or coalesce(p_infants, 0) < 0 then
    raise exception 'jumlah penumpang tidak valid';
  end if;
  if coalesce(p_adults, 0) + coalesce(p_children, 0) + coalesce(p_infants, 0) > 20 then
    raise exception 'jumlah penumpang melebihi batas';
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
