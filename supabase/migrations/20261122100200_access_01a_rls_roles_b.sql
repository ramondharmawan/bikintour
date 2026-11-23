-- lanjutan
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
