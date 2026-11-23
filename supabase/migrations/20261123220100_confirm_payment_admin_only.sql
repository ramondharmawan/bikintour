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
