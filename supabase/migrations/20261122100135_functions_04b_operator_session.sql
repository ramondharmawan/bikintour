-- Operator registration, invites, session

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

create or replace function public.accept_operator_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  inv public.operator_invitations;
  v_email text;
  v_confirmed timestamptz;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;

  select lower(email), email_confirmed_at into v_email, v_confirmed
  from auth.users
  where id = auth.uid();

  if v_confirmed is null then
    raise exception 'verifikasi email dulu sebelum menerima undangan';
  end if;

  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into inv from public.operator_invitations where token_hash = v_hash for update;
  if inv.id is null or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'undangan tidak berlaku';
  end if;
  if v_email is distinct from lower(inv.email) then
    raise exception 'undangan ini untuk email lain';
  end if;
  insert into public.operator_memberships (operator_id, user_id, role, permissions)
  values (inv.operator_id, auth.uid(), inv.role, inv.permissions)
  on conflict (operator_id, user_id) do update
    set role = excluded.role,
        permissions = excluded.permissions;
  update public.operator_invitations set accepted_at = now() where id = inv.id;
  perform public.write_audit(
    'accept_invite',
    'operator_memberships',
    inv.id,
    inv.operator_id,
    null,
    jsonb_build_object('email', inv.email, 'role', inv.role)
  );
  return inv.operator_id;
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

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'phone'
  )
  on conflict (id) do nothing;
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
