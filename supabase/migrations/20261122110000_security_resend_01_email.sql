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
revoke all on function public.request_email_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_email_verification(uuid, text, text) to service_role;
grant execute on function public.confirm_email_verification(text) to anon, authenticated;

-- (definisi akhir public.confirm_booking_payment(p_bookinguuid,p_methodtext,p_referencetext) sudah di migrasi lebih awal)

-- (definisi akhir public.claim_first_platform_admin() sudah di migrasi lebih awal)

revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;

-- (definisi akhir public.session_context() sudah di migrasi lebih awal)

-- (definisi akhir public.memberships_guard() sudah di migrasi lebih awal)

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
