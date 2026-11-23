-- Auth helpers, audit, and row guards

-- Fungsi keamanan, harga, booking, check-in, settlement. Sumber kebenaran pembulatan: rupiah_mul_bps.

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.platform_roles
    where user_id = auth.uid() and role = 'platform_admin'
  );
$$;

create or replace function public.is_platform_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.platform_roles
    where user_id = auth.uid() and role in ('platform_staff', 'platform_admin')
  );
$$;

create or replace function public.operator_permissions(op uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_platform_staff() then
      '{"boats":true,"routes":true,"schedules":true,"fares":true,"orders":true,"checkin":true,"changes":true,"finance":true,"team":true,"profile":true}'::jsonb
    else coalesce((
      select case
        when m.role = 'operator_owner' then
          '{"boats":true,"routes":true,"schedules":true,"fares":true,"orders":true,"checkin":true,"changes":true,"finance":true,"team":true,"profile":true}'::jsonb
        else m.permissions
      end
      from public.operator_memberships m
      where m.operator_id = op and m.user_id = auth.uid()
    ), '{}'::jsonb)
  end;
$$;

create or replace function public.has_operator_access(op uuid, perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((public.operator_permissions(op) ->> perm)::boolean, false);
$$;

create or replace function public.current_actor_label()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_platform_admin() then 'platform_admin'
    when public.is_platform_staff() then 'platform_staff'
    else coalesce(
      (select role::text from public.operator_memberships where user_id = auth.uid() limit 1),
      case when auth.uid() is null then 'system' else 'customer' end
    )
  end;
$$;

create or replace function public.write_audit(
  p_action text,
  p_entity text,
  p_entity_id uuid,
  p_operator uuid,
  p_before jsonb,
  p_after jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('bikintour.skip_audit', true), '') = 'on' then
    return;
  end if;
  insert into public.audit_logs (actor_id, actor_role, operator_id, action, entity_type, entity_id, before_data, after_data)
  values (auth.uid(), public.current_actor_label(), p_operator, p_action, p_entity, p_entity_id, p_before, p_after);
end
$$;

create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_j jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  old_j jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  op uuid;
begin
  if coalesce(current_setting('bikintour.skip_audit', true), '') = 'on' then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'departures' and tg_op = 'UPDATE'
     and (new_j - 'seats_sold' - 'updated_at') = (old_j - 'seats_sold' - 'updated_at') then
    return new;
  end if;
  if tg_table_name = 'operators' then
    op := coalesce((new_j->>'id')::uuid, (old_j->>'id')::uuid);
  else
    op := coalesce((new_j->>'operator_id')::uuid, (old_j->>'operator_id')::uuid);
  end if;
  perform public.write_audit(tg_op, tg_table_name, coalesce((new_j->>'id')::uuid, (old_j->>'id')::uuid), op, old_j, new_j);
  return coalesce(new, old);
end
$$;

create or replace function public.operators_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if not public.is_platform_admin() then
      if not (
        old.status in ('draft', 'rejected')
        and new.status = 'pending_review'
        and public.has_operator_access(old.id, 'profile')
      ) then
        raise exception 'status operator hanya dapat diubah admin platform';
      end if;
    end if;
    if new.status in ('rejected', 'suspended') and char_length(btrim(coalesce(new.status_reason, ''))) < 3 then
      raise exception 'penolakan dan penangguhan wajib menyertakan alasan';
    end if;
  end if;
  return new;
end
$$;

create or replace function public.block_operator_move()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;
  return new;
end
$$;

create or replace function public.documents_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'uploaded';
    new.reviewed_by := null;
    new.reviewed_at := null;
  elsif new.status is distinct from old.status or new.reviewed_by is distinct from old.reviewed_by then
    if coalesce(current_setting('bikintour.allow_document_review', true), '') <> 'on' then
      raise exception 'status dokumen hanya berubah setelah admin memeriksanya';
    end if;
  end if;
  return new;
end
$$;

create or replace function public.same_operator_boat_route()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  boat_op uuid;
  route_op uuid;
begin
  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;
  select operator_id into boat_op from public.boats where id = new.boat_id;
  select operator_id into route_op from public.routes where id = new.route_id;
  if boat_op is null or route_op is null or boat_op <> new.operator_id or route_op <> new.operator_id then
    raise exception 'boat dan rute harus milik operator yang sama';
  end if;
  return new;
end
$$;

create or replace function public.fare_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  route_op uuid;
begin
  if tg_op = 'UPDATE' and new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id tidak boleh diubah';
  end if;
  select operator_id into route_op from public.routes where id = new.route_id;
  if route_op is distinct from new.operator_id then
    raise exception 'harga harus pada rute operator yang sama';
  end if;
  return new;
end
$$;

create or replace function public.boat_image_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  boat_op uuid;
begin
  select operator_id into boat_op from public.boats where id = new.boat_id;
  if boat_op is distinct from new.operator_id then
    raise exception 'foto tidak sesuai operator boat';
  end if;
  return new;
end
$$;
