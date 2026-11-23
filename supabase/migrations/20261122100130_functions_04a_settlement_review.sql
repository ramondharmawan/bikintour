-- Settlement, reviews, invites, session

create or replace function public.build_settlement(p_operator uuid, p_start date, p_end date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_sales integer := 0;
  v_commission integer := 0;
  v_fee integer := 0;
  v_adjust integer := 0;
  v_count integer := 0;
begin
  if not public.is_platform_admin() then
    raise exception 'settlement dibuat admin platform';
  end if;
  if p_end < p_start then raise exception 'periode tidak valid'; end if;
  if exists (
    select 1 from public.settlements
    where operator_id = p_operator and period_start = p_start and period_end = p_end and status <> 'void'
  ) then
    raise exception 'periode settlement ini sudah ada';
  end if;

  select
    coalesce(sum(bi.base_price_idr), 0),
    coalesce(sum(bi.commission_idr), 0),
    coalesce(sum(bi.service_fee_idr), 0),
    count(*)
  into v_sales, v_commission, v_fee, v_count
  from public.booking_items bi
  join public.bookings bk on bk.id = bi.booking_id
  where bi.operator_id = p_operator
    and bk.payment_status in ('paid', 'partially_refunded', 'refunded')
    and bk.paid_at::date between p_start and p_end
    and bi.ticket_status in ('issued', 'checked_in', 'no_show')
    and not exists (select 1 from public.settlement_items si where si.booking_item_id = bi.id);

  select coalesce(sum(amount_idr), 0) into v_adjust
  from public.settlement_adjustments
  where operator_id = p_operator and settlement_id is null;

  if v_count = 0 and v_adjust = 0 then
    raise exception 'tidak ada transaksi yang memenuhi syarat';
  end if;

  insert into public.settlements (
    id, operator_id, period_start, period_end, sales_idr, commission_idr,
    service_fee_idr, adjustment_idr, payable_idr, status, created_by
  ) values (
    v_id, p_operator, p_start, p_end, v_sales, v_commission, v_fee, v_adjust,
    v_sales - v_commission + v_adjust, 'ready', auth.uid()
  );

  insert into public.settlement_items (settlement_id, booking_item_id, base_price_idr, commission_idr, operator_payable_idr)
  select v_id, bi.id, bi.base_price_idr, bi.commission_idr, bi.operator_payable_idr
  from public.booking_items bi
  join public.bookings bk on bk.id = bi.booking_id
  where bi.operator_id = p_operator
    and bk.payment_status in ('paid', 'partially_refunded', 'refunded')
    and bk.paid_at::date between p_start and p_end
    and bi.ticket_status in ('issued', 'checked_in', 'no_show')
    and not exists (select 1 from public.settlement_items si where si.booking_item_id = bi.id);

  update public.settlement_adjustments
  set settlement_id = v_id
  where operator_id = p_operator and settlement_id is null;

  perform public.write_audit(
    'build_settlement', 'settlements', v_id, p_operator, null,
    jsonb_build_object('sales_idr', v_sales, 'commission_idr', v_commission, 'service_fee_idr', v_fee, 'adjustment_idr', v_adjust, 'payable_idr', v_sales - v_commission + v_adjust)
  );
  return v_id;
end
$$;

create or replace function public.mark_settlement_paid(p_id uuid, p_reference text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.settlements;
begin
  if not public.is_platform_admin() then
    raise exception 'pencairan dicatat admin platform';
  end if;
  if p_reference is null or char_length(btrim(p_reference)) < 4 then
    raise exception 'referensi transfer wajib';
  end if;
  select * into s from public.settlements where id = p_id for update;
  if s.id is null or s.status not in ('ready', 'draft') then
    raise exception 'settlement tidak dapat ditandai lunas';
  end if;
  update public.settlements
  set status = 'paid',
      transfer_reference = btrim(p_reference),
      paid_at = now(),
      paid_by = auth.uid(),
      notes = coalesce(p_note, notes)
  where id = s.id;
end
$$;

create or replace function public.attach_settlement_proof(p_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'bukti transfer diunggah admin platform';
  end if;
  update public.settlements set proof_storage_path = p_path where id = p_id;
end
$$;

create or replace function public.review_document(p_id uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  doc public.operator_documents;
begin
  if not public.is_platform_admin() then
    raise exception 'dokumen diperiksa admin platform';
  end if;
  if p_status not in ('under_review', 'verified', 'rejected') then
    raise exception 'status dokumen tidak valid';
  end if;
  if p_status = 'rejected' and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'penolakan dokumen wajib berisi alasan';
  end if;
  select * into doc from public.operator_documents where id = p_id;
  if doc.id is null then raise exception 'dokumen tidak ditemukan'; end if;
  perform set_config('bikintour.allow_document_review', 'on', true);
  update public.operator_documents
  set status = p_status::public.document_status,
      review_note = p_note,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_id;
  perform public.write_audit(
    'review_document', 'operator_documents', p_id, doc.operator_id,
    jsonb_build_object('status', doc.status),
    jsonb_build_object('status', p_status, 'note', p_note)
  );
end
$$;

create or replace function public.review_port_request(p_id uuid, p_approve boolean, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.port_requests;
  v_port uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'master pelabuhan dikelola admin platform';
  end if;
  select * into req from public.port_requests where id = p_id for update;
  if req.id is null or req.status <> 'pending' then
    raise exception 'pengajuan pelabuhan tidak menunggu';
  end if;
  if not p_approve then
    update public.port_requests
    set status = 'rejected', review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
    where id = req.id;
    return null;
  end if;
  select id into v_port
  from public.ports
  where lower(name) = lower(req.name) and lower(city) = lower(req.city);
  if v_port is null then
    insert into public.ports (name, city, province, is_active)
    values (btrim(req.name), btrim(req.city), req.province, true)
    returning id into v_port;
  end if;
  update public.port_requests
  set status = 'approved', resulting_port_id = v_port, review_note = p_note,
      reviewed_by = auth.uid(), reviewed_at = now()
  where id = req.id;
  return v_port;
end
$$;
