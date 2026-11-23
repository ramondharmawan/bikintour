-- Pastikan tidak ada simulasi pembayaran pelanggan dan klaim admin publik.

-- Samakan metode pembayaran lama ke manual, lalu kunci constraint.
update public.payments set method = 'platform_manual' where method is distinct from 'platform_manual';
alter table public.payments drop constraint if exists payments_method;
alter table public.payments
  add constraint payments_method check (method in ('platform_manual'));

-- (definisi akhir public.session_context() sudah di migrasi lebih awal)

-- --- merged from 20261123220100_confirm_payment_admin_only.sql ---
-- Pembayaran lunas hanya dicatat admin platform (tanpa metode simulasi pelanggan).

-- (definisi akhir public.confirm_booking_payment(p_bookinguuid,p_methodtext,p_referencetext) sudah di migrasi lebih awal)

revoke all on function public.confirm_booking_payment(uuid, text, text) from public, anon;
grant execute on function public.confirm_booking_payment(uuid, text, text) to authenticated;

-- --- merged from 20261123220200_lock_sensitive_rpcs.sql ---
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

-- (definisi akhir public.claim_first_platform_admin() sudah di migrasi lebih awal)

revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;
