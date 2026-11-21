-- RLS, tampilan publik, storage, dan data awal. Semua pembatasan ada di server.

create or replace view public.public_departures
with (security_invoker = false, security_barrier = true) as
select
  d.id,
  d.depart_at,
  d.arrive_at,
  d.sell_quota,
  d.seats_sold,
  (d.sell_quota - d.seats_sold) as seats_left,
  d.booking_cutoff_at,
  d.operator_id,
  o.brand_name,
  o.slug as operator_slug,
  d.boat_id,
  b.name as boat_name,
  b.description as boat_description,
  b.passenger_capacity,
  b.facilities,
  b.baggage_policy,
  b.safety_info,
  d.route_id,
  r.name as route_name,
  r.duration_minutes,
  po.id as origin_port_id,
  po.name as origin_name,
  po.city as origin_city,
  pd.id as destination_port_id,
  pd.name as destination_name,
  pd.city as destination_city,
  (
    select f.adult_price_idr
    from public.fare_rules f
    where f.route_id = d.route_id
      and f.is_active
      and f.valid_from <= (d.depart_at at time zone 'Asia/Makassar')::date
      and (f.valid_to is null or f.valid_to >= (d.depart_at at time zone 'Asia/Makassar')::date)
    order by f.valid_from desc
    limit 1
  ) as adult_price_idr
from public.departures d
join public.operators o on o.id = d.operator_id and o.status = 'approved'
join public.boats b on b.id = d.boat_id and b.is_active
join public.routes r on r.id = d.route_id and r.is_active
join public.ports po on po.id = r.origin_port_id
join public.ports pd on pd.id = r.destination_port_id
where d.status = 'published';

create or replace view public.public_boat_images
with (security_invoker = false, security_barrier = true) as
select i.id, i.boat_id, i.storage_path, i.sort_order
from public.boat_images i
join public.boats b on b.id = i.boat_id and b.is_active
join public.operators o on o.id = b.operator_id and o.status = 'approved';

alter table public.profiles enable row level security;
alter table public.platform_roles enable row level security;
alter table public.operators enable row level security;
alter table public.operator_memberships enable row level security;
alter table public.operator_applications enable row level security;
alter table public.operator_invitations enable row level security;
alter table public.operator_documents enable row level security;
alter table public.boats enable row level security;
alter table public.boat_images enable row level security;
alter table public.ports enable row level security;
alter table public.port_requests enable row level security;
alter table public.routes enable row level security;
alter table public.schedule_templates enable row level security;
alter table public.departures enable row level security;
alter table public.fare_rules enable row level security;
alter table public.commission_rules enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_items enable row level security;
alter table public.payments enable row level security;
alter table public.check_ins enable row level security;
alter table public.departure_change_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.settlements enable row level security;
alter table public.settlement_items enable row level security;
alter table public.settlement_adjustments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.tour_packages enable row level security;

grant usage on schema public to anon, authenticated;

grant select on public.public_departures, public.public_boat_images to anon, authenticated;
grant select, insert, update, delete on
  public.profiles, public.platform_roles, public.operators, public.operator_memberships,
  public.operator_applications, public.operator_invitations, public.operator_documents,
  public.boats, public.boat_images, public.ports, public.port_requests, public.routes,
  public.schedule_templates, public.departures, public.fare_rules, public.commission_rules,
  public.bookings, public.booking_items, public.payments, public.check_ins,
  public.departure_change_requests, public.notifications, public.settlements,
  public.settlement_items, public.settlement_adjustments, public.audit_logs, public.tour_packages
to authenticated;

grant select on public.ports, public.tour_packages to anon;

revoke insert, update, delete on public.bookings, public.booking_items, public.payments,
  public.check_ins, public.settlements, public.settlement_items, public.settlement_adjustments,
  public.audit_logs, public.operator_invitations
from authenticated;

revoke update on public.departures from authenticated;
grant update (
  boat_id, route_id, depart_at, arrive_at, capacity, sell_quota, booking_cutoff_at, status, notes
) on public.departures to authenticated;

revoke update on public.boats from authenticated;
grant update (
  name, description, passenger_capacity, facilities, baggage_policy, safety_info, is_active
) on public.boats to authenticated;

revoke update on public.routes from authenticated;
grant update (origin_port_id, destination_port_id, name, duration_minutes, is_active)
on public.routes to authenticated;

revoke update on public.fare_rules from authenticated;
grant update (
  route_id, valid_from, valid_to, adult_price_idr, child_price_idr, infant_price_idr,
  infant_policy, infant_consumes_seat, max_infants_per_adult, cancel_policy, reschedule_policy, is_active
) on public.fare_rules to authenticated;

-- profiles & platform roles
create policy profiles_select on public.profiles for select to authenticated
using (id = auth.uid() or public.is_platform_staff());
create policy profiles_update on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());

create policy platform_roles_select on public.platform_roles for select to authenticated
using (user_id = auth.uid() or public.is_platform_admin());
create policy platform_roles_write on public.platform_roles for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

-- operators
create policy operators_select on public.operators for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(id, 'profile') or public.operator_permissions(id) <> '{}'::jsonb);
create policy operators_insert on public.operators for insert to authenticated
with check (public.is_platform_staff());
create policy operators_update on public.operators for update to authenticated
using (public.is_platform_admin() or public.has_operator_access(id, 'profile'))
with check (public.is_platform_admin() or public.has_operator_access(id, 'profile'));

create policy memberships_select on public.operator_memberships for select to authenticated
using (
  user_id = auth.uid()
  or public.is_platform_staff()
  or public.has_operator_access(operator_id, 'team')
);
create policy memberships_insert on public.operator_memberships for insert to authenticated
with check (
  public.is_platform_admin()
  or (public.has_operator_access(operator_id, 'team') and user_id <> auth.uid())
);
create policy memberships_update on public.operator_memberships for update to authenticated
using (
  public.is_platform_admin()
  or (public.has_operator_access(operator_id, 'team') and user_id <> auth.uid())
)
with check (
  public.is_platform_admin()
  or (public.has_operator_access(operator_id, 'team') and user_id <> auth.uid())
);
create policy memberships_delete on public.operator_memberships for delete to authenticated
using (
  public.is_platform_admin()
  or (public.has_operator_access(operator_id, 'team') and user_id <> auth.uid())
);

create policy applications_select on public.operator_applications for select to authenticated
using (applicant_user_id = auth.uid() or public.is_platform_staff() or public.has_operator_access(operator_id, 'profile'));
create policy applications_update on public.operator_applications for update to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy invitations_select on public.operator_invitations for select to authenticated
using (public.is_platform_admin() or public.has_operator_access(operator_id, 'team'));

create policy documents_select on public.operator_documents for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'profile') or public.has_operator_access(operator_id, 'boats'));
create policy documents_insert on public.operator_documents for insert to authenticated
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'profile') or public.has_operator_access(operator_id, 'boats'));

create policy boats_select on public.boats for select to authenticated
using (public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);
create policy boats_insert on public.boats for insert to authenticated
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'boats'));
create policy boats_update on public.boats for update to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'boats'))
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'boats'));

create policy boat_images_select on public.boat_images for select to authenticated
using (public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);
create policy boat_images_write on public.boat_images for all to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'boats'))
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'boats'));

create policy ports_read on public.ports for select to anon, authenticated
using (is_active or public.is_platform_staff());
create policy ports_write on public.ports for all to authenticated
using (public.is_platform_staff()) with check (public.is_platform_staff());

create policy port_requests_select on public.port_requests for select to authenticated
using (public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);
create policy port_requests_insert on public.port_requests for insert to authenticated
with check (public.has_operator_access(operator_id, 'routes') or public.is_platform_staff());

create policy routes_select on public.routes for select to authenticated
using (public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);
create policy routes_insert on public.routes for insert to authenticated
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'routes'));
create policy routes_update on public.routes for update to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'routes'))
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'routes'));

create policy templates_all on public.schedule_templates for all to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'schedules'))
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'schedules'));
create policy templates_read on public.schedule_templates for select to authenticated
using (public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);

create policy departures_booked on public.departures for select to authenticated
using (exists (
  select 1 from public.booking_items bi
  join public.bookings b on b.id = bi.booking_id
  where bi.departure_id = departures.id and b.customer_id = auth.uid()
));
create policy routes_booked on public.routes for select to authenticated
using (exists (
  select 1 from public.booking_items bi
  join public.bookings b on b.id = bi.booking_id
  where bi.route_id = routes.id and b.customer_id = auth.uid()
));
create policy boats_booked on public.boats for select to authenticated
using (exists (
  select 1 from public.booking_items bi
  join public.bookings b on b.id = bi.booking_id
  where bi.boat_id = boats.id and b.customer_id = auth.uid()
));

create policy departures_select on public.departures for select to authenticated
using (public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);
create policy departures_insert on public.departures for insert to authenticated
with check (
  public.is_platform_staff()
  or (
    public.has_operator_access(operator_id, 'schedules')
    and exists (select 1 from public.operators o where o.id = operator_id and o.status = 'approved')
  )
);
create policy departures_update on public.departures for update to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'schedules'))
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'schedules'));

create policy fares_select on public.fare_rules for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'fares') or public.has_operator_access(operator_id, 'schedules'));
create policy fares_insert on public.fare_rules for insert to authenticated
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'fares'));
create policy fares_update on public.fare_rules for update to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'fares'))
with check (public.is_platform_staff() or public.has_operator_access(operator_id, 'fares'));

create policy commission_select on public.commission_rules for select to authenticated
using (
  public.is_platform_staff()
  or (operator_id is not null and public.has_operator_access(operator_id, 'finance'))
  or (operator_id is null and exists (
    select 1 from public.operator_memberships m
    where m.user_id = auth.uid() and m.role = 'operator_owner'
  ))
);
create policy commission_write on public.commission_rules for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy bookings_select on public.bookings for select to authenticated
using (customer_id = auth.uid() or public.is_platform_staff());

create policy items_select on public.booking_items for select to authenticated
using (
  public.is_platform_staff()
  or public.has_operator_access(operator_id, 'orders')
  or public.has_operator_access(operator_id, 'checkin')
  or exists (select 1 from public.bookings b where b.id = booking_id and b.customer_id = auth.uid())
);

create policy payments_select on public.payments for select to authenticated
using (
  public.is_platform_staff()
  or exists (select 1 from public.bookings b where b.id = booking_id and b.customer_id = auth.uid())
);

create policy checkins_select on public.check_ins for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'checkin') or public.has_operator_access(operator_id, 'orders'));

create policy changes_select on public.departure_change_requests for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'changes') or public.has_operator_access(operator_id, 'orders'));

create policy notifications_select on public.notifications for select to authenticated
using (user_id = auth.uid() or public.is_platform_staff());
create policy notifications_update on public.notifications for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy settlements_select on public.settlements for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'finance'));
create policy settlement_items_select on public.settlement_items for select to authenticated
using (
  public.is_platform_staff()
  or exists (
    select 1 from public.settlements s
    where s.id = settlement_id and public.has_operator_access(s.operator_id, 'finance')
  )
);
create policy settlement_adjust_select on public.settlement_adjustments for select to authenticated
using (public.is_platform_staff() or public.has_operator_access(operator_id, 'finance'));

create policy audit_select on public.audit_logs for select to authenticated
using (
  public.is_platform_staff()
  or (
    operator_id is not null and exists (
      select 1 from public.operator_memberships m
      where m.user_id = auth.uid() and m.operator_id = audit_logs.operator_id and m.role = 'operator_owner'
    )
  )
);

create policy packages_read on public.tour_packages for select to anon, authenticated
using (is_published or public.is_platform_staff() or public.operator_permissions(operator_id) <> '{}'::jsonb);
create policy packages_write on public.tour_packages for all to authenticated
using (public.is_platform_staff()) with check (public.is_platform_staff());

-- Fungsi: cabut eksekusi publik, lalu beri hanya yang diperlukan.
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname not in ('rls_auto_enable', 'catalog_touch_updated_at')
  loop
    execute format('revoke all on function %s from public', r.sig);
  end loop;
end $$;

grant execute on function public.is_platform_admin() to anon, authenticated;
grant execute on function public.is_platform_staff() to anon, authenticated;
grant execute on function public.operator_permissions(uuid) to anon, authenticated;
grant execute on function public.has_operator_access(uuid, text) to anon, authenticated;
grant execute on function public.rupiah_mul_bps(integer, integer) to anon, authenticated;
grant execute on function public.quote_departure(uuid, integer, integer, integer) to anon, authenticated;
grant execute on function public.session_context() to authenticated;
grant execute on function public.create_booking(jsonb, text, text, text, integer) to authenticated;
grant execute on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) to authenticated;
grant execute on function public.confirm_booking_payment(uuid, text, text) to authenticated;
grant execute on function public.check_in_ticket(text, uuid, text) to authenticated;
grant execute on function public.expire_unpaid_bookings() to authenticated;
grant execute on function public.refund_booking_item(uuid, text) to authenticated;
grant execute on function public.submit_change_request(uuid, text, timestamptz, timestamptz, uuid, text) to authenticated;
grant execute on function public.review_change_request(uuid, boolean, text) to authenticated;
grant execute on function public.build_settlement(uuid, date, date) to authenticated;
grant execute on function public.mark_settlement_paid(uuid, text, text) to authenticated;
grant execute on function public.attach_settlement_proof(uuid, text) to authenticated;
grant execute on function public.review_document(uuid, text, text) to authenticated;
grant execute on function public.review_port_request(uuid, boolean, text) to authenticated;
grant execute on function public.register_operator(text, text, text, text, text) to authenticated;
grant execute on function public.create_operator_invite(uuid, text, text) to authenticated;
grant execute on function public.accept_operator_invite(text) to authenticated;
grant execute on function public.claim_first_platform_admin() to authenticated;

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
