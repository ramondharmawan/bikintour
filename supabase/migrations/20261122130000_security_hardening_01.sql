-- Hardening: audit RPC, owner invites, rate limits, AI quota reservation.

-- write_audit tetap SECURITY DEFINER untuk trigger/fungsi internal.
-- Hak EXECUTE dicabut dari anon/authenticated agar tidak bisa dipanggil sebagai RPC.
revoke all on function public.write_audit(text, text, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

-- (definisi akhir public.register_operator(p_legaltext,p_brandtext,p_phonetext,p_emailtext,p_descriptiontext) sudah di migrasi lebih awal)

revoke all on function public.register_operator(text, text, text, text, text) from public, anon;
grant execute on function public.register_operator(text, text, text, text, text) to authenticated;

-- (definisi akhir public.create_operator_invite(p_operatoruuid,p_emailtext,p_roletext) sudah di migrasi lebih awal)

revoke all on function public.create_operator_invite(uuid, text, text) from public, anon;
grant execute on function public.create_operator_invite(uuid, text, text) to authenticated;

-- (definisi akhir public.memberships_guard() sudah di migrasi lebih awal)

-- Pemilik pertama dibuat lewat register_operator (SECURITY DEFINER), bukan lewat RLS self-insert.
drop policy if exists memberships_insert on public.operator_memberships;
create policy memberships_insert on public.operator_memberships for insert to authenticated
with check (
  public.is_platform_admin()
  or (
    user_id <> auth.uid()
    and role = 'operator_staff'
    and public.has_operator_access(operator_id, 'team')
  )
  or (
    user_id <> auth.uid()
    and role = 'operator_owner'
    and exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
  )
);

create table if not exists public.abuse_buckets (
  bucket_key text primary key,
  hits integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.abuse_buckets enable row level security;
revoke all on public.abuse_buckets from public, anon, authenticated;
