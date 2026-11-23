-- Pembersihan keamanan: helper harga/komisi internal, RPC berbahaya, quote tanpa kebocoran.

revoke all on function public.resolve_fare(uuid, date) from public, anon, authenticated;
revoke all on function public.resolve_commission(uuid, date) from public, anon, authenticated;

-- Helper tetap SECURITY DEFINER untuk dipakai quote/booking; tanpa GRANT ke klien.
revoke all on function public.resolve_fare(uuid, date) from public, anon, authenticated;
revoke all on function public.resolve_commission(uuid, date) from public, anon, authenticated;

-- Pastikan quote publik tidak mengembalikan komisi platform.
-- (definisi akhir public.quote_departure(p_departureuuid,p_adultsinteger,p_childreninteger,p_infantsinteger) sudah di migrasi lebih awal)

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
