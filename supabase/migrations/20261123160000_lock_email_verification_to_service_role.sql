-- Token verifikasi hanya boleh dibuat lewat service role (server app).
-- Anon/authenticated tidak boleh meminta atau menyetel hash token sendiri.
-- Konfirmasi tetap lewat tautan email (token acak yang dikirim Resend).

create or replace function public.request_email_verification(
  p_user uuid,
  p_email text,
  p_token_hash text
) returns void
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

revoke all on function public.request_email_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_email_verification(uuid, text, text) to service_role;

-- Konfirmasi: anon boleh (klik tautan di email). Token harus sudah ada di tabel
-- (hanya service role yang bisa membuatnya), jadi pemanggilan dengan hash sembarang gagal.
revoke all on function public.confirm_email_verification(text) from public;
grant execute on function public.confirm_email_verification(text) to anon, authenticated;

-- --- merged from 20261123170000_claim_signup_rate_limit.sql ---
-- Batas laju pendaftaran durable, hanya lewat service role (server app).

create or replace function public.claim_signup_rate_limit(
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
  v_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if v_role is distinct from 'service_role' then
    raise exception 'batas daftar hanya dari server aplikasi';
  end if;

  if p_bucket is null
     or char_length(p_bucket) < 8
     or char_length(p_bucket) > 200
     or p_bucket not like 'signup:%' then
    raise exception 'kunci batas daftar tidak valid';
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

revoke all on function public.claim_signup_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_signup_rate_limit(text, integer, integer) to service_role;

-- --- merged from 20261123200000_lock_claim_rate_limit_service_role.sql ---
-- Batas laju hanya dari server aplikasi (service_role), bukan klien terautentikasi.
revoke all on function public.claim_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_rate_limit(text, integer, integer) to service_role;
