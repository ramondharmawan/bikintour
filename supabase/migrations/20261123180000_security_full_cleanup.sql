-- Pembersihan keamanan: helper harga/komisi internal, RPC berbahaya, quote tanpa kebocoran.

revoke all on function public.resolve_fare(uuid, date) from public, anon, authenticated;
revoke all on function public.resolve_commission(uuid, date) from public, anon, authenticated;

-- Helper tetap SECURITY DEFINER untuk dipakai quote/booking; tanpa GRANT ke klien.
revoke all on function public.resolve_fare(uuid, date) from public, anon, authenticated;
revoke all on function public.resolve_commission(uuid, date) from public, anon, authenticated;

-- Pastikan quote publik tidak mengembalikan komisi platform.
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

-- Jangan biarkan pengunjung memicu kedaluwarsa massal.
revoke all on function public.expire_unpaid_bookings() from public, anon, authenticated;
grant execute on function public.expire_unpaid_bookings() to service_role;

-- Batas global AI berbayar (service role).
create or replace function public.claim_ai_global_rate_limit(
  p_limit integer default 60,
  p_window_seconds integer default 3600
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
  v_start timestamptz;
  v_bucket text := 'ai:global:openrouter';
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if v_role is distinct from 'service_role' then
    raise exception 'batas AI global hanya dari server aplikasi';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'batas tidak valid';
  end if;
  if p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'jendela batas tidak valid';
  end if;

  insert into public.abuse_buckets (bucket_key, hits, window_start)
  values (v_bucket, 0, now())
  on conflict (bucket_key) do nothing;

  select hits, window_start into v_hits, v_start
  from public.abuse_buckets
  where bucket_key = v_bucket
  for update;

  if v_start < now() - make_interval(secs => p_window_seconds) then
    update public.abuse_buckets set hits = 1, window_start = now() where bucket_key = v_bucket;
    return true;
  end if;
  if v_hits >= p_limit then
    return false;
  end if;
  update public.abuse_buckets set hits = hits + 1 where bucket_key = v_bucket;
  return true;
end
$$;

revoke all on function public.claim_ai_global_rate_limit(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_ai_global_rate_limit(integer, integer) to service_role;
