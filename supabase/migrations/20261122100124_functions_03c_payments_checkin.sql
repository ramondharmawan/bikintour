-- Payments, check-in, refunds, change requests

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
  if p_method = 'platform_simulation' then
    if b.customer_id is distinct from auth.uid() and not public.is_platform_admin() then
      raise exception 'simulasi pembayaran hanya untuk pemesan';
    end if;
  elsif p_method = 'platform_manual' then
    if not public.is_platform_admin() then
      raise exception 'operator tidak dapat menetapkan pembayaran menjadi lunas';
    end if;
  else
    raise exception 'metode pembayaran tidak dikenal';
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

create or replace function public.check_in_ticket(p_code text, p_departure uuid, p_method text default 'code')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  item public.booking_items;
  b public.bookings;
  d public.departures;
  v_id uuid;
  updated_id uuid;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  if p_method not in ('qr', 'code') then raise exception 'metode check-in tidak valid'; end if;
  select * into item from public.booking_items where ticket_code = upper(btrim(p_code)) for update;
  if item.id is null then raise exception 'tiket tidak ditemukan'; end if;
  if not public.has_operator_access(item.operator_id, 'checkin') then
    raise exception 'tidak berwenang memeriksa tiket operator ini';
  end if;
  if item.departure_id is distinct from p_departure then
    raise exception 'tiket bukan untuk keberangkatan ini';
  end if;
  select * into b from public.bookings where id = item.booking_id;
  select * into d from public.departures where id = item.departure_id;
  if b.payment_status <> 'paid' or item.ticket_status <> 'issued' then
    raise exception 'tiket belum terbit atau tidak dapat dipakai';
  end if;
  if d.status in ('cancelled', 'draft') then
    raise exception 'keberangkatan tidak menerima check-in';
  end if;
  update public.booking_items
  set ticket_status = 'checked_in'
  where id = item.id and ticket_status = 'issued'
  returning id into updated_id;
  if updated_id is null then
    raise exception 'tiket sudah digunakan';
  end if;
  insert into public.check_ins (booking_item_id, departure_id, operator_id, checked_in_by, method)
  values (item.id, item.departure_id, item.operator_id, auth.uid(), p_method)
  returning id into v_id;
  perform public.write_audit(
    'check_in', 'check_ins', v_id, item.operator_id, null,
    jsonb_build_object('ticket_code', item.ticket_code, 'departure_id', item.departure_id, 'method', p_method)
  );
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

create or replace function public.submit_change_request(
  p_departure uuid,
  p_type text,
  p_depart timestamptz,
  p_arrive timestamptz,
  p_boat uuid,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.departures;
  v_id uuid;
  impact jsonb;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  select * into d from public.departures where id = p_departure;
  if d.id is null then raise exception 'keberangkatan tidak ditemukan'; end if;
  if not (public.has_operator_access(d.operator_id, 'changes') or public.is_platform_staff()) then
    raise exception 'tidak berwenang mengajukan perubahan';
  end if;
  if p_type not in ('schedule_change', 'departure_cancel') then
    raise exception 'jenis perubahan tidak valid';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'alasan wajib diisi';
  end if;
  select jsonb_build_object(
    'active_items', count(*),
    'active_bookings', count(distinct booking_id),
    'passengers', coalesce(jsonb_agg(distinct passenger_name), '[]'::jsonb)
  ) into impact
  from public.booking_items
  where departure_id = d.id and ticket_status in ('pending', 'issued', 'checked_in');

  insert into public.departure_change_requests (
    operator_id, departure_id, request_type, proposed_depart_at, proposed_arrive_at,
    proposed_boat_id, reason, impact_summary, requested_by
  ) values (
    d.operator_id, d.id, p_type::public.change_request_type, p_depart, p_arrive, p_boat,
    btrim(p_reason), impact, auth.uid()
  ) returning id into v_id;
  perform public.write_audit('submit_change', 'departure_change_requests', v_id, d.operator_id, null, impact);
  return v_id;
end
$$;

create or replace function public.review_change_request(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.departure_change_requests;
  b record;
begin
  if not public.is_platform_admin() then
    raise exception 'perubahan pada booking aktif diputuskan admin platform';
  end if;
  select * into req from public.departure_change_requests where id = p_id for update;
  if req.id is null or req.status <> 'pending' then
    raise exception 'pengajuan tidak menunggu keputusan';
  end if;
  if not p_approve then
    update public.departure_change_requests
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
    where id = req.id;
    return;
  end if;

  perform set_config('bikintour.allow_manifest_change', 'on', true);
  if req.request_type = 'departure_cancel' then
    update public.departures set status = 'cancelled' where id = req.departure_id;
    update public.booking_items
    set refund_required = true
    where departure_id = req.departure_id and ticket_status in ('pending', 'issued', 'checked_in');
  else
    if req.proposed_depart_at is null or req.proposed_arrive_at is null then
      raise exception 'jadwal baru wajib diisi';
    end if;
    update public.departures
    set depart_at = req.proposed_depart_at,
        arrive_at = req.proposed_arrive_at,
        boat_id = coalesce(req.proposed_boat_id, boat_id),
        booking_cutoff_at = req.proposed_depart_at - interval '2 hours'
    where id = req.departure_id;
  end if;

  for b in
    select distinct bk.id, bk.customer_id, bk.contact_email, bk.code
    from public.booking_items bi
    join public.bookings bk on bk.id = bi.booking_id
    where bi.departure_id = req.departure_id
      and bi.ticket_status in ('pending', 'issued', 'checked_in', 'refunded')
  loop
    insert into public.notifications (user_id, email, booking_id, title, body)
    values (
      b.customer_id,
      b.contact_email,
      b.id,
      case when req.request_type = 'departure_cancel' then 'Keberangkatan dibatalkan' else 'Jadwal keberangkatan berubah' end,
      'Pesanan ' || b.code || ' terdampak. ' || coalesce(p_note, req.reason)
    );
  end loop;

  update public.departure_change_requests
  set status = 'applied', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
  where id = req.id;
  perform public.write_audit(
    'apply_change', 'departure_change_requests', req.id, req.operator_id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'applied', 'type', req.request_type, 'note', p_note)
  );
end
$$;
