-- Hardening: audit RPC, owner invites, rate limits, AI quota reservation.

-- write_audit tetap SECURITY DEFINER untuk trigger/fungsi internal.
-- Hak EXECUTE dicabut dari anon/authenticated agar tidak bisa dipanggil sebagai RPC.
revoke all on function public.write_audit(text, text, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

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
  v_brand text := btrim(coalesce(p_brand, ''));
  v_legal text := btrim(coalesce(p_legal, ''));
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then
    raise exception 'nama merek harus 2–80 karakter';
  end if;
  if v_brand ~ '[<>&"`]' or v_legal ~ '[<>]' then
    raise exception 'nama mengandung karakter yang tidak diizinkan';
  end if;
  if exists (
    select 1 from public.operator_memberships m
    join public.operators o on o.id = m.operator_id
    where m.user_id = auth.uid() and m.role = 'operator_owner'
      and o.status in ('draft', 'pending_review')
  ) then
    raise exception 'pengajuan operator Anda masih berjalan';
  end if;
  v_slug := trim(both '-' from regexp_replace(lower(v_brand), '[^a-z0-9]+', '-', 'g'));
  if v_slug is null or char_length(v_slug) < 2 then v_slug := 'operator'; end if;
  while exists (select 1 from public.operators where slug = v_slug) loop
    v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end loop;
  insert into public.operators (id, legal_name, brand_name, slug, status, email, phone, description, created_by)
  values (v_id, v_legal, v_brand, v_slug, 'pending_review', p_email, p_phone, left(btrim(coalesce(p_description, '')), 2000), auth.uid());
  insert into public.operator_memberships (operator_id, user_id, role)
  values (v_id, auth.uid(), 'operator_owner');
  insert into public.operator_applications (operator_id, applicant_user_id, payload, status)
  values (v_id, auth.uid(), jsonb_build_object('legal_name', v_legal, 'brand_name', v_brand, 'phone', p_phone, 'email', p_email), 'pending');
  return v_id;
end
$$;

revoke all on function public.register_operator(text, text, text, text, text) from public, anon;
grant execute on function public.register_operator(text, text, text, text, text) to authenticated;

create or replace function public.create_operator_invite(p_operator uuid, p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_role public.operator_role;
  v_is_owner boolean;
begin
  if not (public.is_platform_admin() or public.has_operator_access(p_operator, 'team')) then
    raise exception 'tidak berwenang mengundang anggota';
  end if;
  if p_role not in ('operator_owner', 'operator_staff') then
    raise exception 'peran undangan tidak valid';
  end if;
  select exists (
    select 1 from public.operator_memberships m
    where m.operator_id = p_operator
      and m.user_id = auth.uid()
      and m.role = 'operator_owner'
  ) into v_is_owner;
  if p_role = 'operator_owner' and not (public.is_platform_admin() or v_is_owner) then
    raise exception 'hanya pemilik atau admin yang dapat mengundang pemilik';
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

revoke all on function public.create_operator_invite(uuid, text, text) from public, anon;
grant execute on function public.create_operator_invite(uuid, text, text) to authenticated;

create or replace function public.memberships_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owners integer;
begin
  if tg_op = 'UPDATE' and (
    new.user_id is distinct from old.user_id or new.operator_id is distinct from old.operator_id
  ) then
    raise exception 'relasi anggota tidak boleh dipindahkan';
  end if;
  if tg_op = 'INSERT' and new.role = 'operator_owner' and not public.is_platform_admin() then
    select count(*) into owners
    from public.operator_memberships m
    where m.operator_id = new.operator_id and m.role = 'operator_owner';
    if owners = 0 then
      if new.user_id is distinct from auth.uid() then
        raise exception 'pemilik pertama harus akun pendaftar';
      end if;
      if not exists (
        select 1 from public.operators o
        where o.id = new.operator_id
          and o.created_by = auth.uid()
          and o.status in ('draft', 'pending_review')
          and o.created_at > now() - interval '5 minutes'
      ) then
        raise exception 'tidak berwenang mengklaim kepemilikan operator';
      end if;
    elsif not exists (
      select 1 from public.operator_memberships me
      where me.operator_id = new.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    ) then
      raise exception 'hanya pemilik atau admin yang dapat menambah pemilik';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.role = 'operator_owner' and new.role is distinct from old.role
     and not public.is_platform_admin() then
    raise exception 'peran pemilik operator hanya dapat diubah admin platform';
  end if;
  if tg_op = 'UPDATE' and new.role = 'operator_owner' and old.role is distinct from 'operator_owner'
     and not public.is_platform_admin()
     and not exists (
       select 1 from public.operator_memberships me
       where me.operator_id = new.operator_id
         and me.user_id = auth.uid()
         and me.role = 'operator_owner'
     ) then
    raise exception 'hanya pemilik atau admin yang dapat menaikkan ke pemilik';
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

-- Pemilik pertama dibuat lewat register_operator (SECURITY DEFINER), bukan lewat RLS self-insert.
drop policy if exists memberships_insert on public.operator_memberships;
create policy memberships_insert on public.operator_memberships for insert to authenticated
with check (
  public.is_platform_admin()
  or (
    user_id <> auth.uid()
    and role = 'operator_staff'
    and public.has_operator_access(operator_id, 'team')
  )
  or (
    user_id <> auth.uid()
    and role = 'operator_owner'
    and exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
  )
);

create table if not exists public.abuse_buckets (
  bucket_key text primary key,
  hits integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.abuse_buckets enable row level security;
revoke all on public.abuse_buckets from public, anon, authenticated;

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
grant execute on function public.claim_rate_limit(text, integer, integer) to anon, authenticated;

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
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_count integer;
begin
  if p_user is null or p_token_hash is null or char_length(p_token_hash) < 32 then
    raise exception 'permintaan verifikasi tidak valid';
  end if;
  if v_email is null or position('@' in v_email) = 0 then
    raise exception 'email tidak valid';
  end if;
  if auth.uid() is not null then
    if auth.uid() is distinct from p_user then
      raise exception 'verifikasi hanya untuk akun sendiri';
    end if;
  elsif not exists (
    select 1 from auth.users u
    where u.id = p_user
      and lower(u.email) = v_email
      and u.email_confirmed_at is null
      and u.created_at > now() - interval '30 minutes'
  ) then
    raise exception 'akun belum siap diverifikasi';
  end if;

  select count(*) into v_count
  from public.email_verifications
  where lower(email) = v_email
    and created_at > now() - interval '1 hour';
  if v_count >= 3 then
    raise exception 'Terlalu banyak permintaan verifikasi. Coba lagi nanti.';
  end if;

  delete from public.email_verifications
  where user_id = p_user and consumed_at is null;
  insert into public.email_verifications (user_id, email, token_hash, expires_at)
  values (p_user, v_email, p_token_hash, now() + interval '24 hours');
end
$$;

revoke all on function public.request_email_verification(uuid, text, text) from public;
grant execute on function public.request_email_verification(uuid, text, text) to authenticated, anon;
