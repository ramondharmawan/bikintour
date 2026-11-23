-- Quote/booking security updates

create or replace function public.quote_departure(
  p_departure uuid,
  p_adults integer,
  p_children integer,
  p_infants integer
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  d public.departures;
  f public.fare_rules;
  c public.commission_rules;
  v_on date;
  subtotal integer;
  fee integer;
  seats integer;
  op_status public.operator_status;
begin
  if coalesce(p_adults, 0) < 0 or coalesce(p_children, 0) < 0 or coalesce(p_infants, 0) < 0 then
    raise exception 'jumlah penumpang tidak valid';
  end if;
  select * into d from public.departures where id = p_departure;
  if d.id is null or d.status <> 'published' then
    raise exception 'keberangkatan tidak ditemukan';
  end if;
  select status into op_status from public.operators where id = d.operator_id;
  if op_status is distinct from 'approved' then
    raise exception 'keberangkatan tidak ditemukan';
  end if;
  v_on := (d.depart_at at time zone 'Asia/Makassar')::date;
  select * into f from public.resolve_fare(d.route_id, v_on);
  if f.id is null then
    raise exception 'harga untuk rute dan tanggal ini belum diatur';
  end if;
  select * into c from public.resolve_commission(d.operator_id, v_on);
  if c.id is null then
    raise exception 'aturan komisi belum diatur';
  end if;
  if p_infants > p_adults * f.max_infants_per_adult then
    raise exception 'jumlah bayi melebihi kebijakan kursi bayi';
  end if;
  subtotal := p_adults * f.adult_price_idr + p_children * f.child_price_idr + p_infants * f.infant_price_idr;
  fee := public.rupiah_mul_bps(p_adults * f.adult_price_idr, c.service_fee_bps)
    + public.rupiah_mul_bps(p_children * f.child_price_idr, c.service_fee_bps)
    + public.rupiah_mul_bps(p_infants * f.infant_price_idr, c.service_fee_bps);
  if subtotal > 0 then
    fee := fee + c.service_fee_flat_idr;
  end if;
  seats := p_adults + p_children + case when f.infant_consumes_seat then p_infants else 0 end;
  return jsonb_build_object(
    'departure_id', d.id,
    'seats', seats,
    'remaining', d.sell_quota - d.seats_sold,
    'adults', p_adults,
    'children', p_children,
    'infants', p_infants,
    'adult_price_idr', f.adult_price_idr,
    'child_price_idr', f.child_price_idr,
    'infant_price_idr', f.infant_price_idr,
    'subtotal_idr', subtotal,
    'service_fee_idr', fee,
    'service_fee_bps', c.service_fee_bps,
    'service_fee_flat_idr', case when subtotal > 0 then c.service_fee_flat_idr else 0 end,
    'total_idr', subtotal + fee,
    'infant_consumes_seat', f.infant_consumes_seat,
    'infant_policy', f.infant_policy,
    'cancel_policy', f.cancel_policy,
    'reschedule_policy', f.reschedule_policy,
    'currency', 'IDR'
  );
end
$$;

create or replace function public.create_booking(
  p_legs jsonb,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_expected_total integer default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid;
  v_booking uuid := gen_random_uuid();
  v_code text;
  leg jsonb;
  pax jsonb;
  dep_ids uuid[];
  d public.departures;
  f public.fare_rules;
  c public.commission_rules;
  v_on date;
  v_type text;
  v_name text;
  v_base integer;
  v_consumes boolean;
  v_seats integer;
  v_subtotal integer := 0;
  v_fee integer := 0;
  v_commission integer;
  v_fee_line integer;
  v_flat integer := 0;
  v_first_item uuid;
  v_item uuid;
  v_brand text;
  v_boat text;
  v_route text;
  pending_count integer;
  recent_count integer;
begin
  perform public.expire_unpaid_bookings();

  if coalesce(current_setting('bikintour.admin_booking', true), '') = 'on' then
    if not public.is_platform_staff() then
      raise exception 'bukan staf platform';
    end if;
    v_customer := nullif(current_setting('bikintour.booking_customer_id', true), '')::uuid;
  else
    v_customer := auth.uid();
    if v_customer is null then
      raise exception 'masuk terlebih dahulu';
    end if;
    select count(*) into pending_count
    from public.bookings
    where customer_id = v_customer and status = 'pending_payment';
    if pending_count >= 2 then
      raise exception 'selesaikan atau tunggu kedaluwarsa pesanan menunggu bayar terlebih dahulu';
    end if;
    select count(*) into recent_count
    from public.bookings
    where customer_id = v_customer and created_at > now() - interval '2 minutes';
    if recent_count >= 1 then
      raise exception 'tunggu sebentar sebelum membuat pesanan baru';
    end if;
  end if;

  if p_contact_name is null or char_length(btrim(p_contact_name)) < 2 then
    raise exception 'nama kontak wajib';
  end if;
  if p_contact_email is null or position('@' in p_contact_email) = 0 then
    raise exception 'email kontak wajib';
  end if;
  if p_contact_phone is null or char_length(btrim(p_contact_phone)) < 8 then
    raise exception 'telepon kontak wajib';
  end if;
  if jsonb_typeof(p_legs) <> 'array' or jsonb_array_length(p_legs) < 1 or jsonb_array_length(p_legs) > 4 then
    raise exception 'perjalanan tidak valid';
  end if;

  select array_agg(distinct (value->>'departure_id')::uuid)
  into dep_ids
  from jsonb_array_elements(p_legs);
  if dep_ids is null or array_length(dep_ids, 1) <> jsonb_array_length(p_legs) then
    raise exception 'keberangkatan duplikat atau tidak valid';
  end if;

  perform 1 from public.departures where id = any (dep_ids) order by id for update;
  if (select count(*) from public.departures where id = any (dep_ids)) <> array_length(dep_ids, 1) then
    raise exception 'keberangkatan tidak ditemukan';
  end if;

  v_code := 'BT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.bookings (
    id, code, customer_id, contact_name, contact_email, contact_phone,
    status, payment_status, subtotal_idr, service_fee_idr, total_idr
  ) values (
    v_booking, v_code, v_customer, btrim(p_contact_name), btrim(p_contact_email), btrim(p_contact_phone),
    'pending_payment', 'unpaid', 0, 0, 0
  );

  for leg in select value from jsonb_array_elements(p_legs)
  loop
    select * into d from public.departures where id = (leg->>'departure_id')::uuid;
    if d.status <> 'published' then
      raise exception 'keberangkatan tidak dibuka';
    end if;
    if d.booking_cutoff_at <= now() then
      raise exception 'batas pemesanan sudah lewat';
    end if;
    if not exists (select 1 from public.operators o where o.id = d.operator_id and o.status = 'approved') then
      raise exception 'operator tidak aktif';
    end if;
    v_on := (d.depart_at at time zone 'Asia/Makassar')::date;
    select * into f from public.resolve_fare(d.route_id, v_on);
    if f.id is null then raise exception 'harga belum tersedia'; end if;
    select * into c from public.resolve_commission(d.operator_id, v_on);
    if c.id is null then raise exception 'komisi belum diatur'; end if;
    select o.brand_name, b.name, r.name into v_brand, v_boat, v_route
    from public.operators o
    join public.boats b on b.id = d.boat_id
    join public.routes r on r.id = d.route_id
    where o.id = d.operator_id;
    if jsonb_typeof(leg->'passengers') <> 'array'
       or jsonb_array_length(leg->'passengers') < 1
       or jsonb_array_length(leg->'passengers') > 20 then
      raise exception 'daftar penumpang tidak valid';
    end if;
    if (select count(*) from jsonb_array_elements(leg->'passengers') p where p->>'type' = 'adult') < 1 then
      raise exception 'minimal satu penumpang dewasa';
    end if;
    if (select count(*) from jsonb_array_elements(leg->'passengers') p where p->>'type' = 'infant')
       > (select count(*) from jsonb_array_elements(leg->'passengers') p where p->>'type' = 'adult') * f.max_infants_per_adult then
      raise exception 'jumlah bayi melebihi kebijakan';
    end if;

    v_seats := 0;
    for pax in select value from jsonb_array_elements(leg->'passengers')
    loop
      v_type := pax->>'type';
      v_name := btrim(pax->>'name');
      if v_name is null or char_length(v_name) < 2 then
        raise exception 'nama penumpang wajib';
      end if;
      if v_type = 'adult' then
        v_base := f.adult_price_idr; v_consumes := true;
      elsif v_type = 'child' then
        v_base := f.child_price_idr; v_consumes := true;
      elsif v_type = 'infant' then
        v_base := f.infant_price_idr; v_consumes := f.infant_consumes_seat;
      else
        raise exception 'jenis penumpang tidak valid';
      end if;
      v_commission := public.rupiah_mul_bps(v_base, c.commission_bps);
      v_fee_line := public.rupiah_mul_bps(v_base, c.service_fee_bps);
      v_subtotal := v_subtotal + v_base;
      v_fee := v_fee + v_fee_line;
      if v_consumes then v_seats := v_seats + 1; end if;
      insert into public.booking_items (
        booking_id, operator_id, departure_id, route_id, boat_id,
        passenger_name, passenger_type, operator_brand, consumes_seat,
        base_price_idr, commission_bps, commission_idr, service_fee_idr,
        operator_payable_idr, customer_charge_idr,
        fare_rule_id, commission_rule_id,
        cancel_policy_snapshot, reschedule_policy_snapshot, infant_policy_snapshot,
        ticket_code, ticket_status
      ) values (
        v_booking, d.operator_id, d.id, d.route_id, d.boat_id,
        v_name, v_type::public.passenger_type, v_brand, v_consumes,
        v_base, c.commission_bps, v_commission, v_fee_line,
        v_base - v_commission, v_base + v_fee_line,
        f.id, c.id,
        f.cancel_policy, f.reschedule_policy, f.infant_policy,
        'T' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
        'pending'
      ) returning id into v_item;
      if v_first_item is null then v_first_item := v_item; end if;
    end loop;

    if d.seats_sold + v_seats > d.sell_quota then
      raise exception 'kuota tidak cukup';
    end if;
    perform set_config('bikintour.allow_quota_change', 'on', true);
    update public.departures set seats_sold = seats_sold + v_seats where id = d.id;
    v_flat := v_flat + c.service_fee_flat_idr;
  end loop;

  if v_subtotal > 0 and v_first_item is not null and v_flat > 0 then
    v_fee := v_fee + v_flat;
    perform set_config('bikintour.allow_item_mutation', 'on', true);
    update public.booking_items
    set service_fee_idr = service_fee_idr + v_flat,
        customer_charge_idr = customer_charge_idr + v_flat
    where id = v_first_item;
  end if;

  if p_expected_total is not null and p_expected_total <> v_subtotal + v_fee then
    raise exception 'harga berubah, muat ulang sebelum memesan';
  end if;

  update public.bookings
  set subtotal_idr = v_subtotal,
      service_fee_idr = v_fee,
      total_idr = v_subtotal + v_fee
  where id = v_booking;

  perform public.write_audit(
    'create_booking', 'bookings', v_booking, null,
    null,
    jsonb_build_object('code', v_code, 'subtotal_idr', v_subtotal, 'service_fee_idr', v_fee, 'total_idr', v_subtotal + v_fee)
  );
  return v_booking;
end
$$;
