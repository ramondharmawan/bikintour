-- Kunci claim_rate_limit dari pemanggilan publik, dan sempitkan insert keanggotaan.

-- (definisi akhir public.claim_rate_limit(p_buckettext,p_limitinteger,p_window_secondsintegerdefault3600) sudah di migrasi lebih awal)

revoke all on function public.claim_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.claim_rate_limit(text, integer, integer) to service_role;

-- Insert keanggotaan langsung hanya admin platform atau pemilik operator.
-- Staff berizin "team" tidak lagi bisa insert lewat RLS (undangan tetap lewat SECURITY DEFINER).
drop policy if exists memberships_insert on public.operator_memberships;
create policy memberships_insert on public.operator_memberships for insert to authenticated
with check (
  public.is_platform_admin()
  or (
    user_id <> auth.uid()
    and role in ('operator_staff', 'operator_owner')
    and exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
  )
);

-- --- merged from 20261123150000_require_verified_email_invite.sql ---
-- Terima undangan hanya jika email akun sudah terverifikasi.

-- (definisi akhir public.accept_operator_invite(p_tokentext) sudah di migrasi lebih awal)

revoke all on function public.accept_operator_invite(text) from public, anon;
grant execute on function public.accept_operator_invite(text) to authenticated;

-- --- merged from 20261123151000_email_verification_send_cap.sql ---
-- Batasi permintaan verifikasi per email; hanya service role (server app).

-- (definisi akhir public.request_email_verification(p_useruuid,p_emailtext,p_token_hashtext) sudah di migrasi lebih awal)

revoke all on function public.request_email_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.request_email_verification(uuid, text, text) to service_role;
