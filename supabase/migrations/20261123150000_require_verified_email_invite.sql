-- Terima undangan hanya jika email akun sudah terverifikasi.

create or replace function public.accept_operator_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  inv public.operator_invitations;
  v_email text;
  v_confirmed timestamptz;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;

  select lower(email), email_confirmed_at into v_email, v_confirmed
  from auth.users
  where id = auth.uid();

  if v_confirmed is null then
    raise exception 'verifikasi email dulu sebelum menerima undangan';
  end if;

  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into inv from public.operator_invitations where token_hash = v_hash for update;
  if inv.id is null or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'undangan tidak berlaku';
  end if;
  if v_email is distinct from lower(inv.email) then
    raise exception 'undangan ini untuk email lain';
  end if;
  insert into public.operator_memberships (operator_id, user_id, role, permissions)
  values (inv.operator_id, auth.uid(), inv.role, inv.permissions)
  on conflict (operator_id, user_id) do update
    set role = excluded.role,
        permissions = excluded.permissions;
  update public.operator_invitations set accepted_at = now() where id = inv.id;
  perform public.write_audit(
    'accept_invite',
    'operator_memberships',
    inv.id,
    inv.operator_id,
    null,
    jsonb_build_object('email', inv.email, 'role', inv.role)
  );
  return inv.operator_id;
end
$$;

revoke all on function public.accept_operator_invite(text) from public, anon;
grant execute on function public.accept_operator_invite(text) to authenticated;
