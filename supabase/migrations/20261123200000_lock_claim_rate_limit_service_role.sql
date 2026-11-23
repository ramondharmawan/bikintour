-- Batas laju hanya dari server aplikasi (service_role), bukan klien terautentikasi.
revoke all on function public.claim_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_rate_limit(text, integer, integer) to service_role;
