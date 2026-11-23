-- Booking/finance RLS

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
using (is_published or public.is_platform_staff() or (auth.uid() is not null and public.operator_permissions(operator_id) <> '{}'::jsonb));
create policy packages_write on public.tour_packages for all to authenticated
using (public.is_platform_staff()) with check (public.is_platform_staff());
