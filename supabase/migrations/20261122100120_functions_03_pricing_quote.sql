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
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return '{}'::jsonb;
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
