-- Tutup celah: pengunjung tidak boleh mengklaim operator tanpa pemilik lewat RLS.
-- Pemilik pertama hanya lewat register_operator (SECURITY DEFINER, bypass RLS).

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

-- Guard: jangan izinkan INSERT self-as-owner kecuali lewat jalur pendaftaran mitra
-- (pemilik pertama + user_id = auth.uid()), yang hanya dipanggil dari register_operator.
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
      -- Hanya pendaftaran mitra: diri sendiri sebagai pemilik pertama, dan operator harus draft/pending buatan sendiri.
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
