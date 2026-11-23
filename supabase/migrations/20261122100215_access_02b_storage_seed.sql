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

-- Akun admin yang sudah ada tetap platform admin. Tidak ada password baru.
insert into public.profiles (id, full_name)
select id, 'Admin BikinTour' from auth.users where email = 'bikintour@gmail.com'
on conflict (id) do nothing;

insert into public.platform_roles (user_id, role)
select id, 'platform_admin' from auth.users where email = 'bikintour@gmail.com'
on conflict (user_id) do nothing;

select set_config('bikintour.skip_audit', 'on', true);

insert into public.ports (name, city, province, code) values
  ('Pelabuhan Sanur', 'Denpasar', 'Bali', 'DPS-SANUR'),
  ('Pelabuhan Sampalan', 'Nusa Penida', 'Bali', 'NUS-SAMP'),
  ('Pelabuhan Padangbai', 'Karangasem', 'Bali', 'KRS-PAD'),
  ('Pelabuhan Gili Trawangan', 'Lombok Utara', 'Nusa Tenggara Barat', 'LOM-GILI'),
  ('Pelabuhan Labuan Bajo', 'Manggarai Barat', 'Nusa Tenggara Timur', 'LBJ'),
  ('Pulau Komodo', 'Manggarai Barat', 'Nusa Tenggara Timur', 'KOMODO'),
  ('Pelabuhan Paotere', 'Makassar', 'Sulawesi Selatan', 'UPG-PAO'),
  ('Dermaga Samalona', 'Makassar', 'Sulawesi Selatan', 'UPG-SAM'),
  ('Batam Centre', 'Batam', 'Kepulauan Riau', 'BTH-CTR'),
  ('Harbour Bay', 'Batam', 'Kepulauan Riau', 'BTH-HBY'),
  ('Pelabuhan Sorong', 'Sorong', 'Papua Barat Daya', 'SOQ'),
  ('Pelabuhan Waisai', 'Raja Ampat', 'Papua Barat Daya', 'RJI');

insert into public.commission_rules (operator_id, commission_bps, service_fee_bps, service_fee_flat_idr, valid_from)
values (null, 1000, 500, 2500, date '2026-01-01');

insert into public.operators (legal_name, brand_name, slug, status, email, phone, description)
values
  (
    'PT Samudera Kencana Contoh',
    'Samudera Kencana',
    'samudera-kencana',
    'approved',
    'contoh-kencana@bikintour.invalid',
    '081100000001',
    'Contoh katalog pengembangan. Dokumen operasional belum diunggah dan belum diperiksa admin.'
  ),
  (
    'PT Cinta Bahari Contoh',
    'Cinta Bahari',
    'cinta-bahari',
    'approved',
    'contoh-bahari@bikintour.invalid',
    '081100000002',
    'Contoh operator kedua agar pesanan pulang-pergi bisa terpisah. Dokumen belum diperiksa.'
  );

insert into public.boats (operator_id, name, description, passenger_capacity, facilities, baggage_policy, safety_info)
select o.id, 'KM Kencana', 'Kapal penyeberangan contoh, 80 kursi.', 80,
  array['jaket pelampung','toilet','area berteduh'],
  'Satu tas kabin per penumpang. Koper besar mengikuti kuota bagasi di pelabuhan.',
  'Kenakan pelampung saat diminta kru. Ini teks informasi, bukan pernyataan bahwa dokumen kapal sudah diverifikasi.'
from public.operators o where o.slug = 'samudera-kencana';

insert into public.boats (operator_id, name, description, passenger_capacity, facilities, baggage_policy, safety_info)
select o.id, 'KM Layar Senja', 'Kapal contoh untuk pulang dari Nusa Penida.', 48,
  array['jaket pelampung','kanopi'],
  'Bagasi kabin saja pada jam sibuk.',
  'Ikuti arahan kru. Dokumen operasional kapal ini belum diunggah.'
from public.operators o where o.slug = 'cinta-bahari';

insert into public.routes (operator_id, origin_port_id, destination_port_id, name, duration_minutes)
select o.id, a.id, b.id, 'Sanur → Nusa Penida', 50
from public.operators o
join public.ports a on a.code = 'DPS-SANUR'
join public.ports b on b.code = 'NUS-SAMP'
where o.slug = 'samudera-kencana';

insert into public.routes (operator_id, origin_port_id, destination_port_id, name, duration_minutes)
select o.id, a.id, b.id, 'Nusa Penida → Sanur', 50
from public.operators o
join public.ports a on a.code = 'NUS-SAMP'
join public.ports b on b.code = 'DPS-SANUR'
where o.slug = 'cinta-bahari';

insert into public.fare_rules (
  operator_id, route_id, valid_from, adult_price_idr, child_price_idr, infant_price_idr,
  infant_policy, infant_consumes_seat, max_infants_per_adult, cancel_policy, reschedule_policy
)
select o.id, r.id, date '2026-01-01', 150000, 100000, 0,
  'Bayi di bawah 2 tahun duduk di pangkuan dewasa dan tidak memakan kuota kursi. Maksimal satu bayi per dewasa.',
  false, 1,
  'Pembatalan oleh pelanggan diproses admin platform. Operator tidak menandai pembayaran.',
  'Perubahan jadwal yang sudah dipesan diajukan operator dan diputuskan admin.'
from public.operators o
join public.routes r on r.operator_id = o.id
where o.slug = 'samudera-kencana';

insert into public.fare_rules (
  operator_id, route_id, valid_from, adult_price_idr, child_price_idr, infant_price_idr,
  infant_policy, infant_consumes_seat, max_infants_per_adult, cancel_policy, reschedule_policy
)
select o.id, r.id, date '2026-01-01', 175000, 120000, 0,
  'Bayi di pangkuan, tidak memakan kursi, maksimal satu per dewasa.',
  false, 1,
  'Refund mengikuti workflow pembayaran platform.',
  'Reschedule hanya setelah admin menyetujui dampaknya pada penumpang.'
from public.operators o
join public.routes r on r.operator_id = o.id
where o.slug = 'cinta-bahari';

do $$
declare
  d date := (timezone('Asia/Makassar', now()))::date + 1;
  last_d date := d + 9;
  op_a uuid; op_b uuid; boat_a uuid; boat_b uuid; route_a uuid; route_b uuid;
  depart_at timestamptz; arrive_at timestamptz;
begin
  select id into op_a from public.operators where slug = 'samudera-kencana';
  select id into op_b from public.operators where slug = 'cinta-bahari';
  select id into boat_a from public.boats where operator_id = op_a;
  select id into boat_b from public.boats where operator_id = op_b;
  select id into route_a from public.routes where operator_id = op_a;
  select id into route_b from public.routes where operator_id = op_b;
  while d <= last_d loop
    depart_at := (d::timestamp + time '08:30') at time zone 'Asia/Makassar';
    arrive_at := (d::timestamp + time '09:20') at time zone 'Asia/Makassar';
    insert into public.departures (
      operator_id, boat_id, route_id, depart_at, arrive_at, capacity, sell_quota, booking_cutoff_at, status, notes
    ) values (
      op_a, boat_a, route_a, depart_at, arrive_at, 80, 60, depart_at - interval '2 hours', 'published',
      'Jadwal contoh katalog.'
    );
    depart_at := (d::timestamp + time '15:30') at time zone 'Asia/Makassar';
    arrive_at := (d::timestamp + time '16:20') at time zone 'Asia/Makassar';
    insert into public.departures (
      operator_id, boat_id, route_id, depart_at, arrive_at, capacity, sell_quota, booking_cutoff_at, status, notes
    ) values (
      op_b, boat_b, route_b, depart_at, arrive_at, 48, 40, depart_at - interval '2 hours', 'published',
      'Jadwal contoh katalog, operator berbeda.'
    );
    d := d + 1;
  end loop;
end $$;

insert into public.tour_packages (operator_id, title, slug, summary, description, price_idr, duration_label, is_published)
select o.id, 'Sehari di Nusa Penida', 'sehari-nusa-penida',
  'Penyeberangan Sanur plus waktu di pantai. Contoh paket, bukan voucher terbit.',
  'Paket contoh untuk katalog publik. Harga tiket boat tetap dipesan terpisah lewat jadwal. Konten ini dikelola admin dan muncul di situs.',
  650000, '1 hari', true
from public.operators o where o.slug = 'samudera-kencana';

insert into public.tour_packages (operator_id, title, slug, summary, description, price_idr, duration_label, is_published)
select null, 'Senja di Samalona', 'senja-samalona',
  'Ide perjalanan sore dari Paotere. Jadwal boat menyusul dari operator Makassar.',
  'Paket platform tanpa operator pemilik. Belum termasuk tiket boat sampai ada keberangkatan yang diterbitkan.',
  275000, 'Setengah hari', true;
