-- Assert postur keamanan akhir (mudah ditinjau penuh).
-- RPC internal/service-only; klien tidak punya EXECUTE.

revoke all on function public.write_audit(text, text, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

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

revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;

-- Pembayaran: hanya staf platform (bukan simulasi pelanggan).
revoke all on function public.confirm_booking_payment(uuid, text, text) from public, anon;
grant execute on function public.confirm_booking_payment(uuid, text, text) to authenticated;
