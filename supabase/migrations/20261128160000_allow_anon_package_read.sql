-- Pengunjung anonim membaca paket terbit. Kebijakan memakai operator_permissions,
-- dan peran anon belum boleh mengeksekusi fungsi itu, jadi halaman paket gagal diam-diam.

grant execute on function public.operator_permissions(uuid) to anon;

drop policy if exists packages_read on public.tour_packages;
create policy packages_read on public.tour_packages
for select to anon, authenticated
using (
  is_published
  or public.is_platform_staff()
  or (auth.uid() is not null and public.operator_permissions(operator_id) <> '{}'::jsonb)
);
