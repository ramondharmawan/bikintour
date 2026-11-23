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
grant execute on function public.operator_permissions(uuid) to authenticated;
grant execute on function public.has_operator_access(uuid, text) to authenticated;
grant execute on function public.rupiah_mul_bps(integer, integer) to anon, authenticated;
grant execute on function public.quote_departure(uuid, integer, integer, integer) to anon, authenticated;
grant execute on function public.session_context() to authenticated;
grant execute on function public.create_booking(jsonb, text, text, text, integer) to authenticated;
grant execute on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) to authenticated;
grant execute on function public.confirm_booking_payment(uuid, text, text) to authenticated;
grant execute on function public.check_in_ticket(text, uuid, text) to authenticated;
-- expire_unpaid_bookings hanya service_role / cron (bukan pengunjung).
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
revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;
