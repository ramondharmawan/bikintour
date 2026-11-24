-- Matriks otorisasi ringkas untuk tinjauan keamanan (idempotent).
-- RLS tetap di migrasi access_*; ini menegaskan grant RPC akhir.

-- Service role saja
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

-- Internal pricing helpers: tidak dieksekusi klien
revoke all on function public.resolve_fare(uuid, date) from public, anon, authenticated;
revoke all on function public.resolve_commission(uuid, date) from public, anon, authenticated;

-- Admin claim publik dinonaktifkan
revoke all on function public.claim_first_platform_admin() from public, anon, authenticated;

-- Pembayaran: authenticated boleh EXECUTE, fungsi menolak non-admin + non platform_manual
revoke all on function public.confirm_booking_payment(uuid, text, text) from public, anon;
grant execute on function public.confirm_booking_payment(uuid, text, text) to authenticated;

-- Booking pelanggan / admin staf (cek role di dalam fungsi)
grant execute on function public.create_booking(jsonb, text, text, text, integer) to authenticated;
grant execute on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) to authenticated;
grant execute on function public.refund_booking_item(uuid, text) to authenticated;
grant execute on function public.session_context() to authenticated;
grant execute on function public.quote_departure(uuid, integer, integer, integer) to anon, authenticated;

comment on function public.confirm_booking_payment(uuid, text, text) is
  'SECURITY DEFINER: hanya platform_admin; method hanya platform_manual.';
comment on function public.claim_rate_limit(text, integer, integer) is
  'SECURITY DEFINER: service_role saja; dipakai server untuk batas login/booking/AI.';
comment on function public.create_booking(jsonb, text, text, text, integer) is
  'SECURITY DEFINER: pelanggan terautentikasi; kuota dan harga dari jadwal terbit.';
