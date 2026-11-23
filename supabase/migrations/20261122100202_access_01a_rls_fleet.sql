-- Fleet/ports/routes RLS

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
