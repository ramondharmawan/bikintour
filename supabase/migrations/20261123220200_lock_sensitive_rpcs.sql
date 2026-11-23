-- RPC sensitif: service_role saja atau dinonaktifkan dari klien.

revoke all on function public.claim_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_rate_limit(text, integer, integer) to service_role;

revoke all on function public.claim_signup_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_signup_rate_limit(text, integer, integer) to service_role;

revoke all on function public.claim_ai_global_rate_limit(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_ai_global_rate_limit(integer, integer) to service_role;

revoke all on function public.request_email_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_email_verification(uuid, text, text) to service_role;

revoke all on function public.expire_unpaid_bookings() from public, anon, authenticated;
grant execute on function public.expire_unpaid_bookings() to service_role;

revoke all on function public.resolve_fare(uuid, date) from public, anon, authenticated;
revoke all on function public.resolve_commission(uuid, date) from public, anon, authenticated;

create or replace function public.claim_first_platform_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'admin platform hanya ditambahkan oleh pengelola sistem';
end
$$;

revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;
