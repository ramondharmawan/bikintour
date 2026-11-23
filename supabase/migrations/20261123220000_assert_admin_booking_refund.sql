-- Penegasan tinjauan: admin booking & refund hanya staf/admin platform.

create or replace function public.admin_create_booking(
  p_legs jsonb,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_customer uuid default null,
  p_mark_paid boolean default false,
  p_reference text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_platform_staff() then
    raise exception 'bukan staf platform';
  end if;
  if p_mark_paid and not public.is_platform_admin() then
    raise exception 'hanya admin platform yang dapat menandai pembayaran lunas';
  end if;
  perform set_config('bikintour.admin_booking', 'on', true);
  perform set_config('bikintour.booking_customer_id', coalesce(p_customer::text, ''), true);
  v_id := public.create_booking(p_legs, p_contact_name, p_contact_email, p_contact_phone, null);
  if p_mark_paid then
    perform public.confirm_booking_payment(v_id, 'platform_manual', coalesce(nullif(btrim(p_reference), ''), 'manual-admin'));
  end if;
  return v_id;
end
$$;

create or replace function public.refund_booking_item(p_item uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.booking_items;
  b public.bookings;
  remaining integer;
begin
  if not public.is_platform_admin() then
    raise exception 'refund diproses admin platform';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'alasan refund wajib';
  end if;
  select * into item from public.booking_items where id = p_item for update;
  if item.id is null then raise exception 'item tidak ditemukan'; end if;
  if item.ticket_status = 'refunded' then raise exception 'item sudah direfund'; end if;
  if item.ticket_status not in ('pending', 'issued', 'checked_in') then
    raise exception 'status tiket tidak dapat direfund';
  end if;
  select * into b from public.bookings where id = item.booking_id for update;

  if item.consumes_seat and item.ticket_status in ('pending', 'issued', 'checked_in') then
    perform set_config('bikintour.allow_quota_change', 'on', true);
    update public.departures
    set seats_sold = greatest(seats_sold - 1, 0)
    where id = item.departure_id;
  end if;

  update public.booking_items
  set ticket_status = 'refunded', refund_required = false
  where id = item.id;

  if exists (select 1 from public.settlement_items si where si.booking_item_id = item.id) then
    insert into public.settlement_adjustments (
      operator_id, related_booking_item_id, original_settlement_id, amount_idr, reason, created_by
    )
    select item.operator_id, item.id, si.settlement_id, -item.operator_payable_idr, btrim(p_reason), auth.uid()
    from public.settlement_items si
    where si.booking_item_id = item.id;
  end if;

  select count(*) into remaining
  from public.booking_items
  where booking_id = b.id and ticket_status in ('pending', 'issued', 'checked_in');

  update public.bookings
  set status = case when remaining = 0 then 'refunded' else status end,
      payment_status = case
        when b.payment_status = 'paid' and remaining = 0 then 'refunded'
        when b.payment_status = 'paid' then 'partially_refunded'
        else payment_status
      end
  where id = b.id;

  insert into public.notifications (user_id, email, booking_id, title, body)
  values (
    b.customer_id, b.contact_email, b.id,
    'Refund diproses',
    'Item tiket ' || item.ticket_code || ' direfund. ' || btrim(p_reason)
  );
  perform public.write_audit(
    'refund_item', 'booking_items', item.id, item.operator_id,
    jsonb_build_object('ticket_status', item.ticket_status, 'payable', item.operator_payable_idr),
    jsonb_build_object('ticket_status', 'refunded', 'reason', btrim(p_reason))
  );
end
$$;

revoke all on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) from public, anon;
revoke all on function public.refund_booking_item(uuid, text) from public, anon;
grant execute on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) to authenticated;
grant execute on function public.refund_booking_item(uuid, text) to authenticated;
