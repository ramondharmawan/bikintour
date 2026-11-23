-- Rate limit, AI reserve, email verification hardening

create or replace function public.claim_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer default 3600
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
  v_start timestamptz;
begin
  if p_bucket is null or char_length(p_bucket) < 4 or char_length(p_bucket) > 200 then
    raise exception 'kunci batas tidak valid';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'batas tidak valid';
  end if;
  if p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'jendela batas tidak valid';
  end if;

  insert into public.abuse_buckets (bucket_key, hits, window_start)
  values (p_bucket, 0, now())
  on conflict (bucket_key) do nothing;

  select hits, window_start into v_hits, v_start
  from public.abuse_buckets
  where bucket_key = p_bucket
  for update;

  if v_start < now() - make_interval(secs => p_window_seconds) then
    update public.abuse_buckets
    set hits = 1, window_start = now()
    where bucket_key = p_bucket;
    return true;
  end if;

  if v_hits >= p_limit then
    return false;
  end if;

  update public.abuse_buckets
  set hits = hits + 1
  where bucket_key = p_bucket;
  return true;
end
$$;

revoke all on function public.claim_rate_limit(text, integer, integer) from public;
revoke all on function public.claim_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.claim_rate_limit(text, integer, integer) to authenticated;

create or replace function public.reserve_ai_tour_plan(
  p_origin text,
  p_destination text,
  p_days integer,
  p_travelers integer,
  p_budget integer,
  p_interests text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Harus masuk untuk membuat paket AI.';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then
    raise exception 'Verifikasi email dulu sebelum memakai paket AI.';
  end if;
  if not public.can_generate_ai_tour() then
    raise exception 'Batas 5 paket AI per jam. Coba lagi nanti.';
  end if;
  if p_days < 1 or p_days > 14 then
    raise exception 'Durasi harus 1–14 hari.';
  end if;
  if p_travelers < 1 or p_travelers > 20 then
    raise exception 'Jumlah penumpang harus 1–20.';
  end if;

  insert into public.ai_tour_plans (
    user_id, origin_city, destination_city, days, travelers,
    budget_idr, interests, plan, model
  ) values (
    auth.uid(),
    nullif(trim(p_origin), ''),
    nullif(trim(p_destination), ''),
    p_days,
    p_travelers,
    nullif(p_budget, 0),
    nullif(trim(coalesce(p_interests, '')), ''),
    jsonb_build_object('status', 'pending'),
    'pending'
  )
  returning id into plan_id;

  return plan_id;
end
$$;

create or replace function public.finalize_ai_tour_plan(
  p_id uuid,
  p_plan jsonb,
  p_model text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Harus masuk.';
  end if;
  update public.ai_tour_plans
  set plan = p_plan,
      model = p_model
  where id = p_id
    and user_id = auth.uid()
    and model = 'pending';
  if not found then
    raise exception 'Reservasi paket AI tidak ditemukan.';
  end if;
end
$$;

create or replace function public.release_ai_tour_plan(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Harus masuk.';
  end if;
  delete from public.ai_tour_plans
  where id = p_id
    and user_id = auth.uid()
    and model = 'pending';
end
$$;

revoke all on function public.reserve_ai_tour_plan(text, text, integer, integer, integer, text) from public, anon;
revoke all on function public.finalize_ai_tour_plan(uuid, jsonb, text) from public, anon;
revoke all on function public.release_ai_tour_plan(uuid) from public, anon;
grant execute on function public.reserve_ai_tour_plan(text, text, integer, integer, integer, text) to authenticated;
grant execute on function public.finalize_ai_tour_plan(uuid, jsonb, text) to authenticated;
grant execute on function public.release_ai_tour_plan(uuid) to authenticated;

-- Batasi request_email_verification: max 3 per email / jam di dalam fungsi.
create or replace function public.request_email_verification(p_user uuid, p_email text, p_token_hash text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recent integer;
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if v_role is distinct from 'service_role' then
    raise exception 'verifikasi email hanya dari server aplikasi';
  end if;
  if p_user is null or p_token_hash is null or char_length(p_token_hash) < 32 then
    raise exception 'permintaan verifikasi tidak valid';
  end if;
  if p_email is null or position('@' in p_email) = 0 then
    raise exception 'email tidak valid';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_user
      and lower(u.email) = lower(btrim(p_email))
      and u.email_confirmed_at is null
  ) then
    raise exception 'akun belum siap diverifikasi';
  end if;
  select count(*) into v_recent
  from public.email_verifications
  where lower(email) = lower(btrim(p_email))
    and created_at > now() - interval '1 hour';
  if v_recent >= 2 then
    raise exception 'terlalu banyak permintaan verifikasi untuk email ini';
  end if;
  delete from public.email_verifications
  where user_id = p_user and consumed_at is null;
  insert into public.email_verifications (user_id, email, token_hash, expires_at)
  values (p_user, lower(btrim(p_email)), p_token_hash, now() + interval '24 hours');
end
$$;

revoke all on function public.request_email_verification(uuid, text, text) from public;
revoke all on function public.request_email_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_email_verification(uuid, text, text) to service_role;
