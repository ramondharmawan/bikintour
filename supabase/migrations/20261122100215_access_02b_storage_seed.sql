-- Storage policies and seed

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('boat-images', 'boat-images', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('tour-covers', 'tour-covers', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('operator-documents', 'operator-documents', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('settlement-proofs', 'settlement-proofs', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

create policy boat_images_public_read on storage.objects for select to public
using (bucket_id = 'boat-images');
create policy boat_images_member_write on storage.objects for insert to authenticated
with check (
  bucket_id = 'boat-images'
  and (
    public.is_platform_staff()
    or exists (
      select 1 from public.boats b
      where b.id::text = (storage.foldername(name))[1]
        and public.has_operator_access(b.operator_id, 'boats')
    )
  )
);
create policy tour_covers_public_read on storage.objects for select to public
using (bucket_id = 'tour-covers');
create policy tour_covers_admin_write on storage.objects for insert to authenticated
with check (bucket_id = 'tour-covers' and public.is_platform_staff());
create policy operator_docs_read on storage.objects for select to authenticated
using (
  bucket_id = 'operator-documents'
  and (
    public.is_platform_staff()
    or public.has_operator_access(((storage.foldername(name))[1])::uuid, 'profile')
    or public.has_operator_access(((storage.foldername(name))[1])::uuid, 'boats')
  )
);
create policy operator_docs_write on storage.objects for insert to authenticated
with check (
  bucket_id = 'operator-documents'
  and (
    public.is_platform_staff()
    or public.has_operator_access(((storage.foldername(name))[1])::uuid, 'profile')
    or public.has_operator_access(((storage.foldername(name))[1])::uuid, 'boats')
  )
);
create policy settlement_proof_read on storage.objects for select to authenticated
using (
  bucket_id = 'settlement-proofs'
  and (
    public.is_platform_staff()
    or public.has_operator_access(((storage.foldername(name))[1])::uuid, 'finance')
  )
);
create policy settlement_proof_write on storage.objects for insert to authenticated
with check (bucket_id = 'settlement-proofs' and public.is_platform_admin());
