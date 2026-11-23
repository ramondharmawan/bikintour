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
