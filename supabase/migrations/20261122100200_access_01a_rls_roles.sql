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
