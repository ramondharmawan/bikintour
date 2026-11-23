-- Pastikan tidak ada simulasi pembayaran pelanggan dan klaim admin publik.

-- Samakan metode pembayaran lama ke manual, lalu kunci constraint.
update public.payments set method = 'platform_manual' where method is distinct from 'platform_manual';
alter table public.payments drop constraint if exists payments_method;
alter table public.payments
  add constraint payments_method check (method in ('platform_manual'));

create or replace function public.session_context()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'platform_role', (select role from public.platform_roles where user_id = auth.uid()),
    'full_name', (select full_name from public.profiles where id = auth.uid()),
    'can_claim_admin', false,
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'operator_id', m.operator_id,
        'role', m.role,
        'brand_name', o.brand_name,
        'status', o.status,
        'permissions', public.operator_permissions(m.operator_id)
      ) order by o.brand_name)
      from public.operator_memberships m
      join public.operators o on o.id = m.operator_id
      where m.user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;

-- --- merged from 20261123220100_confirm_payment_admin_only.sql ---
-- Pembayaran lunas hanya dicatat admin platform (tanpa metode simulasi pelanggan).

create or replace function public.confirm_booking_payment(
  p_booking uuid,
  p_method text,
  p_reference text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'pesanan tidak ditemukan'; end if;
  if b.status <> 'pending_payment' or b.payment_status not in ('unpaid', 'pending') then
    raise exception 'pesanan tidak menunggu pembayaran';
  end if;
  if p_method <> 'platform_manual' then
    raise exception 'metode pembayaran tidak dikenal';
  end if;
  if not public.is_platform_admin() then
    raise exception 'pembayaran hanya dapat dicatat admin platform';
  end if;
  if p_reference is null or char_length(btrim(p_reference)) < 3 then
    raise exception 'referensi pembayaran wajib';
  end if;

  update public.bookings
  set status = 'paid', payment_status = 'paid', paid_at = now()
  where id = b.id;
  update public.booking_items
  set ticket_status = 'issued'
  where booking_id = b.id and ticket_status = 'pending';
  insert into public.payments (booking_id, amount_idr, status, method, reference, recorded_by)
  values (b.id, b.total_idr, 'paid', p_method, btrim(p_reference), auth.uid());
  perform public.write_audit(
    'confirm_payment', 'bookings', b.id, null, null,
    jsonb_build_object('method', p_method, 'reference', btrim(p_reference), 'amount_idr', b.total_idr)
  );
end
$$;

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
