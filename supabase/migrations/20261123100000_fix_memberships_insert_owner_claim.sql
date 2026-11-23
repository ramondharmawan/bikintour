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
-- (definisi akhir public.memberships_guard() sudah di migrasi lebih awal)

