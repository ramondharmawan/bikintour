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
  if p_method <> 'platform_manual' then
    raise exception 'metode pembayaran tidak dikenal';
  end if;
  if not public.is_platform_admin() then
    raise exception 'pembayaran hanya dapat dicatat admin platform';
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

create or replace function public.claim_first_platform_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'admin platform hanya ditambahkan oleh pengelola sistem';
end
$$;

revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;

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
    'can_claim_admin', false,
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
  if tg_op = 'UPDATE' and old.role = 'operator_owner' and new.role is distinct from old.role
     and not public.is_platform_admin() then
    raise exception 'peran pemilik operator hanya dapat diubah admin platform';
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
