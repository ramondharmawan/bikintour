-- Checkout dan pembayaran untuk tiket boat, paket tour, tour AI, dan produk shop jual langsung.
-- Metode: PayPal (ditagih dalam USD dengan kurs dari admin) atau transfer bank manual dengan bukti.
-- Paket tour dan tour AI boleh DP 20%; sisa dilunasi setelah tour selesai.

-- 1. Pengaturan pembayaran (satu baris).
create table public.payment_settings (
  id boolean primary key default true check (id),
  idr_per_usd numeric(12, 2) not null default 16500 check (idr_per_usd > 0),
  paypal_enabled boolean not null default true,
  transfer_enabled boolean not null default true,
  bank_name text not null default '' check (char_length(bank_name) <= 80),
  bank_account_number text not null default '' check (char_length(bank_account_number) <= 40),
  bank_account_name text not null default '' check (char_length(bank_account_name) <= 120),
  transfer_note text not null default '' check (char_length(transfer_note) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);
insert into public.payment_settings (id) values (true);
alter table public.payment_settings enable row level security;
grant select on public.payment_settings to anon, authenticated;
grant update (idr_per_usd, paypal_enabled, transfer_enabled, bank_name, bank_account_number, bank_account_name, transfer_note, updated_at, updated_by)
  on public.payment_settings to authenticated;
create policy payment_settings_read on public.payment_settings for select to anon, authenticated using (true);
create policy payment_settings_admin_update on public.payment_settings for update to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- 2. Produk shop: mode jual langsung di BikinTour.
alter table public.shop_products
  add column sale_mode text not null default 'external' check (sale_mode in ('external', 'direct')),
  add column stock integer check (stock is null or stock >= 0),
  add column shipping_flat_idr integer not null default 0 check (shipping_flat_idr >= 0);
alter table public.shop_products alter column source_url drop not null;
alter table public.shop_products add constraint shop_sale_mode_check check (
  (sale_mode = 'external' and source_url is not null)
  or (sale_mode = 'direct' and not is_referral and currency = 'IDR' and price_amount is not null)
);

-- 3. Pesanan non-boat.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  customer_id uuid not null references auth.users (id),
  kind text not null check (kind in ('tour_package', 'ai_tour', 'shop')),
  tour_package_id uuid references public.tour_packages (id) on delete set null,
  ai_tour_plan_id uuid references public.ai_tour_plans (id) on delete set null,
  shop_product_id uuid references public.shop_products (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  travel_date date,
  participants integer not null default 1 check (participants between 1 and 50),
  quantity integer not null default 1 check (quantity between 1 and 20),
  unit_price_idr integer not null check (unit_price_idr >= 0),
  shipping_idr integer not null default 0 check (shipping_idr >= 0),
  total_idr integer not null check (total_idr > 0),
  payment_plan text not null check (payment_plan in ('full', 'deposit')),
  deposit_idr integer not null default 0 check (deposit_idr >= 0),
  paid_idr integer not null default 0,
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'deposit_paid', 'paid', 'completed', 'cancelled')),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  contact_email text not null check (char_length(contact_email) between 3 and 160),
  contact_phone text not null check (char_length(contact_phone) between 6 and 40),
  shipping_address text check (shipping_address is null or char_length(shipping_address) <= 600),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_paid_range check (paid_idr between 0 and total_idr),
  constraint orders_deposit_kind check (payment_plan = 'full' or kind in ('tour_package', 'ai_tour')),
  constraint orders_deposit_amount check (
    (payment_plan = 'full' and deposit_idr = 0) or (payment_plan = 'deposit' and deposit_idr > 0 and deposit_idr < total_idr)
  ),
  constraint orders_shop_address check (kind <> 'shop' or shipping_address is not null),
  constraint orders_tour_date check (kind = 'shop' or travel_date is not null)
);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();
alter table public.orders enable row level security;
grant select on public.orders to authenticated;
create policy orders_read on public.orders for select to authenticated
  using (customer_id = auth.uid() or public.is_platform_staff());

-- 4. Upaya pembayaran (PayPal / transfer / manual admin).
create table public.checkout_payments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id),
  booking_id uuid references public.bookings (id) on delete restrict,
  order_id uuid references public.orders (id) on delete restrict,
  purpose text not null check (purpose in ('full', 'deposit', 'balance')),
  method text not null check (method in ('paypal', 'bank_transfer', 'cash')),
  amount_idr integer not null check (amount_idr > 0),
  amount_usd numeric(12, 2) check (amount_usd is null or amount_usd > 0),
  idr_per_usd numeric(12, 2),
  status text not null default 'pending'
    check (status in ('pending', 'awaiting_verification', 'paid', 'rejected', 'cancelled', 'needs_review')),
  paypal_order_id text unique,
  paypal_capture_id text unique,
  proof_path text,
  sender_name text check (sender_name is null or char_length(sender_name) <= 120),
  reference text check (reference is null or char_length(reference) <= 200),
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint checkout_one_target check ((booking_id is null) <> (order_id is null)),
  constraint checkout_paypal_usd check (method <> 'paypal' or (amount_usd is not null and idr_per_usd is not null))
);
-- Satu upaya terbuka per pesanan.
create unique index checkout_open_payment_unique on public.checkout_payments (coalesce(booking_id, order_id))
  where status in ('pending', 'awaiting_verification', 'needs_review');
create index checkout_status_idx on public.checkout_payments (status, created_at desc);
alter table public.checkout_payments enable row level security;
grant select on public.checkout_payments to authenticated;
create policy checkout_read on public.checkout_payments for select to authenticated
  using (customer_id = auth.uid() or public.is_platform_staff());

alter table public.payments drop constraint if exists payments_method;
alter table public.payments add constraint payments_method
  check (method in ('platform_manual', 'paypal', 'bank_transfer', 'cash'));

-- Bukti transfer: bucket privat, hanya diakses server (service role).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- 5. Pesanan boat yang buktinya sedang diperiksa tidak kedaluwarsa.
create or replace function public.expire_unpaid_bookings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  n integer := 0;
begin
  for b in
    select * from public.bookings bk
    where bk.status = 'pending_payment' and bk.created_at < now() - interval '30 minutes'
      and not exists (
        select 1 from public.checkout_payments cp
        where cp.booking_id = bk.id and cp.status in ('awaiting_verification', 'needs_review')
      )
    for update
  loop
    perform set_config('bikintour.allow_quota_change', 'on', true);
    update public.departures d
    set seats_sold = greatest(d.seats_sold - src.seats, 0)
    from (
      select departure_id, count(*)::integer as seats
      from public.booking_items
      where booking_id = b.id and ticket_status = 'pending' and consumes_seat
      group by departure_id
    ) src
    where d.id = src.departure_id;
    update public.booking_items set ticket_status = 'cancelled' where booking_id = b.id and ticket_status = 'pending';
    update public.bookings set status = 'expired' where id = b.id;
    update public.checkout_payments set status = 'cancelled' where booking_id = b.id and status = 'pending';
    n := n + 1;
  end loop;
  return n;
end
$$;

-- 6. Membuat pesanan non-boat. Harga selalu dihitung dari katalog di sini.
create or replace function public.create_order(
  p_kind text,
  p_ref uuid,
  p_travel_date date,
  p_participants integer,
  p_quantity integer,
  p_payment_plan text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_shipping_address text,
  p_notes text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_title text;
  v_unit bigint;
  v_total bigint;
  v_shipping bigint := 0;
  v_participants integer := 1;
  v_quantity integer := 1;
  v_deposit bigint := 0;
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Makassar')::date;
  pkg public.tour_packages;
  plan public.ai_tour_plans;
  prod public.shop_products;
begin
  if v_uid is null then raise exception 'masuk terlebih dahulu'; end if;
  if (select count(*) from public.orders where customer_id = v_uid and status = 'pending_payment') >= 3 then
    raise exception 'selesaikan atau batalkan pesanan yang menunggu pembayaran terlebih dahulu';
  end if;
  if exists (select 1 from public.orders where customer_id = v_uid and created_at > now() - interval '30 seconds') then
    raise exception 'tunggu sebentar sebelum membuat pesanan baru';
  end if;
  if p_contact_name is null or char_length(btrim(p_contact_name)) < 2 then raise exception 'nama kontak wajib'; end if;
  if p_contact_email is null or p_contact_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email kontak tidak valid'; end if;
  if p_contact_phone is null or char_length(btrim(p_contact_phone)) < 6 then raise exception 'nomor telepon wajib'; end if;
  if p_payment_plan not in ('full', 'deposit') then raise exception 'pilihan pembayaran tidak valid'; end if;

  if p_kind = 'tour_package' then
    select * into pkg from public.tour_packages where id = p_ref and is_published;
    if pkg.id is null then raise exception 'paket tidak tersedia'; end if;
    if p_travel_date is null or p_travel_date <= v_today then raise exception 'pilih tanggal tour mulai besok'; end if;
    v_participants := coalesce(p_participants, 0);
    if v_participants not between 1 and 50 then raise exception 'jumlah peserta 1 sampai 50'; end if;
    v_title := pkg.title;
    v_unit := pkg.price_idr;
    v_total := v_unit * v_participants;
  elsif p_kind = 'ai_tour' then
    select * into plan from public.ai_tour_plans where id = p_ref and user_id = v_uid;
    if plan.id is null then raise exception 'rencana tour tidak ditemukan'; end if;
    if p_travel_date is null or p_travel_date <= v_today then raise exception 'pilih tanggal tour mulai besok'; end if;
    v_participants := plan.travelers;
    v_title := left(coalesce(plan.plan ->> 'title', 'Tour AI'), 200);
    v_total := coalesce((plan.plan ->> 'estimated_total_idr')::bigint, 0);
    v_unit := v_total;
  elsif p_kind = 'shop' then
    select * into prod from public.shop_products where id = p_ref and is_published and sale_mode = 'direct';
    if prod.id is null then raise exception 'produk tidak dijual langsung'; end if;
    if p_payment_plan <> 'full' then raise exception 'produk shop dibayar penuh'; end if;
    v_quantity := coalesce(p_quantity, 0);
    if v_quantity not between 1 and 20 then raise exception 'jumlah 1 sampai 20'; end if;
    if prod.stock is not null and prod.stock < v_quantity then raise exception 'stok tidak mencukupi'; end if;
    if p_shipping_address is null or char_length(btrim(p_shipping_address)) < 10 then raise exception 'alamat pengiriman wajib diisi lengkap'; end if;
    v_title := prod.title;
    v_unit := round(prod.price_amount)::bigint;
    v_shipping := prod.shipping_flat_idr;
    v_total := v_unit * v_quantity + v_shipping;
  else
    raise exception 'jenis pesanan tidak dikenal';
  end if;

  if v_total <= 0 or v_total > 500000000 then raise exception 'total pesanan tidak valid'; end if;
  if p_payment_plan = 'deposit' then
    v_deposit := (v_total * 20 + 99) / 100; -- DP 20%, dibulatkan ke atas
    if v_deposit >= v_total then raise exception 'nominal terlalu kecil untuk DP'; end if;
  end if;

  insert into public.orders (
    code, customer_id, kind, tour_package_id, ai_tour_plan_id, shop_product_id, title, travel_date,
    participants, quantity, unit_price_idr, shipping_idr, total_idr, payment_plan, deposit_idr,
    contact_name, contact_email, contact_phone, shipping_address, notes
  ) values (
    'OR' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), v_uid, p_kind,
    pkg.id, plan.id, prod.id, v_title, case when p_kind = 'shop' then null else p_travel_date end,
    v_participants, v_quantity, v_unit, v_shipping, v_total, p_payment_plan, v_deposit,
    btrim(p_contact_name), lower(btrim(p_contact_email)), btrim(p_contact_phone),
    nullif(btrim(coalesce(p_shipping_address, '')), ''), nullif(left(btrim(coalesce(p_notes, '')), 1000), '')
  ) returning id into v_id;
  perform public.write_audit('create_order', 'orders', v_id, null, null,
    jsonb_build_object('kind', p_kind, 'total_idr', v_total, 'payment_plan', p_payment_plan, 'deposit_idr', v_deposit));
  return v_id;
end
$$;

-- 7. Memulai pembayaran: nominal yang jatuh tempo dihitung di database.
create or replace function public.start_checkout_payment(p_booking uuid, p_order uuid, p_method text)
returns public.checkout_payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.payment_settings;
  b public.bookings;
  o public.orders;
  prod public.shop_products;
  v_purpose text;
  v_amount integer;
  v_usd numeric(12, 2);
  row public.checkout_payments;
begin
  if v_uid is null then raise exception 'masuk terlebih dahulu'; end if;
  if (p_booking is null) = (p_order is null) then raise exception 'pesanan tidak valid'; end if;
  select * into s from public.payment_settings where id;
  if p_method = 'paypal' and not s.paypal_enabled then raise exception 'PayPal sedang tidak tersedia'; end if;
  if p_method = 'bank_transfer' and (not s.transfer_enabled or s.bank_account_number = '') then raise exception 'transfer bank sedang tidak tersedia'; end if;
  if p_method not in ('paypal', 'bank_transfer') then raise exception 'metode pembayaran tidak dikenal'; end if;

  if p_booking is not null then
    perform public.expire_unpaid_bookings();
    select * into b from public.bookings where id = p_booking and customer_id = v_uid for update;
    if b.id is null then raise exception 'pesanan tidak ditemukan'; end if;
    if b.status <> 'pending_payment' or b.payment_status not in ('unpaid', 'pending') then
      raise exception 'pesanan tidak menunggu pembayaran (mungkin sudah kedaluwarsa)';
    end if;
    v_purpose := 'full';
    v_amount := b.total_idr;
  else
    select * into o from public.orders where id = p_order and customer_id = v_uid for update;
    if o.id is null then raise exception 'pesanan tidak ditemukan'; end if;
    if o.status = 'pending_payment' then
      v_purpose := o.payment_plan;
      v_amount := case when o.payment_plan = 'deposit' then o.deposit_idr else o.total_idr end;
    elsif o.status = 'deposit_paid' then
      v_purpose := 'balance';
      v_amount := o.total_idr - o.paid_idr;
    else
      raise exception 'pesanan tidak menunggu pembayaran';
    end if;
    if o.kind = 'shop' then
      select * into prod from public.shop_products where id = o.shop_product_id;
      if prod.id is null or not prod.is_published or (prod.stock is not null and prod.stock < o.quantity) then
        raise exception 'produk tidak tersedia atau stok habis';
      end if;
    end if;
  end if;
  if v_amount is null or v_amount <= 0 then raise exception 'tidak ada tagihan'; end if;

  if exists (
    select 1 from public.checkout_payments
    where coalesce(booking_id, order_id) = coalesce(p_booking, p_order) and status in ('awaiting_verification', 'needs_review')
  ) then
    raise exception 'pembayaran sebelumnya sedang diverifikasi admin';
  end if;
  update public.checkout_payments set status = 'cancelled'
  where coalesce(booking_id, order_id) = coalesce(p_booking, p_order) and status = 'pending';

  if p_method = 'paypal' then
    v_usd := ceil(v_amount / s.idr_per_usd * 100) / 100;
  end if;
  insert into public.checkout_payments (customer_id, booking_id, order_id, purpose, method, amount_idr, amount_usd, idr_per_usd)
  values (v_uid, p_booking, p_order, v_purpose, p_method, v_amount, v_usd, case when p_method = 'paypal' then s.idr_per_usd end)
  returning * into row;
  return row;
end
$$;

-- 8. Inti pelunasan (tidak dapat dipanggil klien).
create or replace function public.apply_checkout_payment(p_payment uuid, p_reference text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.checkout_payments;
  b public.bookings;
  o public.orders;
  v_due integer;
  v_updated uuid;
begin
  select * into p from public.checkout_payments where id = p_payment for update;
  if p.id is null then raise exception 'pembayaran tidak ditemukan'; end if;
  if p.status not in ('pending', 'awaiting_verification', 'needs_review') then raise exception 'pembayaran sudah diproses'; end if;

  if p.booking_id is not null then
    select * into b from public.bookings where id = p.booking_id for update;
    if b.status <> 'pending_payment' or b.payment_status not in ('unpaid', 'pending') then
      raise exception 'pesanan boat tidak lagi menunggu pembayaran';
    end if;
    if p.amount_idr <> b.total_idr then raise exception 'nominal tidak sesuai tagihan'; end if;
    update public.bookings set status = 'paid', payment_status = 'paid', paid_at = now() where id = b.id;
    update public.booking_items set ticket_status = 'issued' where booking_id = b.id and ticket_status = 'pending';
    insert into public.payments (booking_id, amount_idr, status, method, reference, recorded_by)
    values (b.id, p.amount_idr, 'paid', p.method, left(coalesce(p_reference, p.id::text), 200), auth.uid());
  else
    select * into o from public.orders where id = p.order_id for update;
    v_due := case
      when o.status = 'pending_payment' and p.purpose = o.payment_plan then
        case when o.payment_plan = 'deposit' then o.deposit_idr else o.total_idr end
      when o.status = 'deposit_paid' and p.purpose = 'balance' then o.total_idr - o.paid_idr
    end;
    if v_due is null then raise exception 'status pesanan tidak sesuai pembayaran'; end if;
    if p.amount_idr <> v_due then raise exception 'nominal tidak sesuai tagihan'; end if;
    if o.kind = 'shop' then
      update public.shop_products set stock = stock - o.quantity
      where id = o.shop_product_id and stock is not null and stock >= o.quantity
      returning id into v_updated;
      if v_updated is null and exists (select 1 from public.shop_products where id = o.shop_product_id and stock is not null) then
        raise exception 'stok produk tidak mencukupi';
      end if;
    end if;
    update public.orders
    set paid_idr = paid_idr + p.amount_idr,
        status = case when paid_idr + p.amount_idr >= total_idr then 'paid' else 'deposit_paid' end
    where id = o.id;
  end if;

  update public.checkout_payments
  set status = 'paid', paid_at = now(), reference = left(coalesce(p_reference, reference), 200)
  where id = p.id;
  perform public.write_audit('checkout_paid', 'checkout_payments', p.id, null, null,
    jsonb_build_object('method', p.method, 'amount_idr', p.amount_idr, 'purpose', p.purpose,
      'booking_id', p.booking_id, 'order_id', p.order_id, 'reference', p_reference));
end
$$;

-- 9. PayPal (server/service role saja).
create or replace function public.attach_paypal_order(p_payment uuid, p_paypal_order text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.checkout_payments set paypal_order_id = p_paypal_order
  where id = p_payment and method = 'paypal' and status = 'pending' and paypal_order_id is null;
  if not found then raise exception 'pembayaran PayPal tidak valid'; end if;
end
$$;

create or replace function public.settle_paypal_payment(p_payment uuid, p_capture_id text, p_amount_usd numeric)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.checkout_payments;
begin
  select * into p from public.checkout_payments where id = p_payment for update;
  if p.id is null or p.method <> 'paypal' then raise exception 'pembayaran PayPal tidak ditemukan'; end if;
  if p.status = 'paid' and p.paypal_capture_id = p_capture_id then return true; end if;
  update public.checkout_payments set paypal_capture_id = p_capture_id where id = p.id;
  if p.amount_usd <> p_amount_usd then
    update public.checkout_payments set status = 'needs_review', review_note = 'Nominal capture PayPal berbeda' where id = p.id;
    return false;
  end if;
  begin
    perform public.apply_checkout_payment(p.id, 'paypal:' || p_capture_id);
  exception when others then
    -- Uang sudah tertangkap di PayPal: tandai untuk ditinjau / direfund admin.
    update public.checkout_payments set status = 'needs_review', review_note = left('Capture berhasil, pelunasan gagal: ' || sqlerrm, 500)
    where id = p.id;
    return false;
  end;
  return true;
end
$$;

-- 10. Transfer manual.
create or replace function public.submit_transfer_proof(p_payment uuid, p_path text, p_sender text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.checkout_payments;
begin
  if auth.uid() is null then raise exception 'masuk terlebih dahulu'; end if;
  if p_path is null or p_path !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$') then raise exception 'berkas bukti tidak valid'; end if;
  if p_sender is null or char_length(btrim(p_sender)) < 2 then raise exception 'nama pengirim wajib'; end if;
  perform public.expire_unpaid_bookings();
  select * into p from public.checkout_payments where id = p_payment and customer_id = auth.uid() for update;
  if p.id is null or p.method <> 'bank_transfer' or p.status <> 'pending' then raise exception 'pembayaran tidak menunggu bukti transfer'; end if;
  if p.booking_id is not null and not exists (select 1 from public.bookings where id = p.booking_id and status = 'pending_payment') then
    raise exception 'pesanan sudah kedaluwarsa; buat pesanan baru';
  end if;
  update public.checkout_payments
  set status = 'awaiting_verification', proof_path = p_path, sender_name = left(btrim(p_sender), 120)
  where id = p.id;
  if p.booking_id is not null then
    update public.bookings set payment_status = 'pending' where id = p.booking_id and payment_status = 'unpaid';
  end if;
end
$$;

create or replace function public.review_checkout_payment(p_payment uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.checkout_payments;
begin
  if not public.is_platform_admin() then raise exception 'hanya admin platform'; end if;
  select * into p from public.checkout_payments where id = p_payment for update;
  if p.id is null or p.status not in ('awaiting_verification', 'needs_review') then raise exception 'pembayaran tidak menunggu tinjauan'; end if;
  if p_approve then
    perform public.apply_checkout_payment(p.id, coalesce(nullif(btrim(p_note), ''), p.reference, p.method || ':' || p.id::text));
  else
    if p_note is null or char_length(btrim(p_note)) < 3 then raise exception 'alasan penolakan wajib'; end if;
    update public.checkout_payments set status = 'rejected', review_note = left(btrim(p_note), 500) where id = p.id;
    if p.booking_id is not null then
      update public.bookings set payment_status = 'unpaid' where id = p.booking_id and payment_status = 'pending';
    end if;
  end if;
  update public.checkout_payments set reviewed_by = auth.uid(), reviewed_at = now() where id = p.id;
  perform public.write_audit(case when p_approve then 'approve_payment' else 'reject_payment' end, 'checkout_payments', p.id, null, null,
    jsonb_build_object('note', p_note));
end
$$;

-- 11. Admin mencatat pembayaran di luar sistem (mis. pelunasan tunai setelah tour).
create or replace function public.admin_record_payment(p_booking uuid, p_order uuid, p_method text, p_reference text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  o public.orders;
  v_purpose text;
  v_amount integer;
  v_customer uuid;
  v_id uuid;
begin
  if not public.is_platform_admin() then raise exception 'hanya admin platform'; end if;
  if p_method not in ('bank_transfer', 'cash') then raise exception 'metode tidak valid'; end if;
  if p_reference is null or char_length(btrim(p_reference)) < 3 then raise exception 'referensi pembayaran wajib'; end if;
  if (p_booking is null) = (p_order is null) then raise exception 'pesanan tidak valid'; end if;
  if p_booking is not null then
    select * into b from public.bookings where id = p_booking;
    if b.id is null or b.status <> 'pending_payment' then raise exception 'pesanan boat tidak menunggu pembayaran'; end if;
    v_purpose := 'full'; v_amount := b.total_idr; v_customer := b.customer_id;
  else
    select * into o from public.orders where id = p_order;
    if o.id is null then raise exception 'pesanan tidak ditemukan'; end if;
    if o.status = 'pending_payment' then
      v_purpose := o.payment_plan; v_amount := case when o.payment_plan = 'deposit' then o.deposit_idr else o.total_idr end;
    elsif o.status = 'deposit_paid' then
      v_purpose := 'balance'; v_amount := o.total_idr - o.paid_idr;
    else
      raise exception 'pesanan tidak menunggu pembayaran';
    end if;
    v_customer := o.customer_id;
  end if;
  if v_customer is null then raise exception 'pesanan tanpa akun pelanggan'; end if;
  update public.checkout_payments set status = 'cancelled'
  where coalesce(booking_id, order_id) = coalesce(p_booking, p_order) and status = 'pending';
  if exists (select 1 from public.checkout_payments where coalesce(booking_id, order_id) = coalesce(p_booking, p_order) and status in ('awaiting_verification', 'needs_review')) then
    raise exception 'tinjau dulu bukti pembayaran yang sedang menunggu';
  end if;
  insert into public.checkout_payments (customer_id, booking_id, order_id, purpose, method, amount_idr, reference, reviewed_by, reviewed_at)
  values (v_customer, p_booking, p_order, v_purpose, p_method, v_amount, left(btrim(p_reference), 200), auth.uid(), now())
  returning id into v_id;
  perform public.apply_checkout_payment(v_id, btrim(p_reference));
end
$$;

create or replace function public.admin_set_order_status(p_order uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders;
begin
  if not public.is_platform_admin() then raise exception 'hanya admin platform'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'pesanan tidak ditemukan'; end if;
  if p_status = 'completed' then
    if o.status not in ('paid', 'deposit_paid') then raise exception 'pesanan belum dibayar'; end if;
  elsif p_status = 'cancelled' then
    if o.status = 'completed' then raise exception 'pesanan selesai tidak dapat dibatalkan'; end if;
    update public.checkout_payments set status = 'cancelled' where order_id = o.id and status = 'pending';
  else
    raise exception 'status tidak valid';
  end if;
  update public.orders set status = p_status where id = o.id;
  perform public.write_audit('order_status', 'orders', o.id, null, jsonb_build_object('status', o.status), jsonb_build_object('status', p_status));
end
$$;

-- Pelanggan membatalkan pesanannya sendiri yang belum dibayar.
create or replace function public.cancel_own_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.checkout_payments where order_id = p_order and status in ('awaiting_verification', 'needs_review')) then
    raise exception 'pembayaran sedang diverifikasi';
  end if;
  update public.orders set status = 'cancelled'
  where id = p_order and customer_id = auth.uid() and status = 'pending_payment';
  if not found then raise exception 'pesanan tidak dapat dibatalkan'; end if;
  update public.checkout_payments set status = 'cancelled' where order_id = p_order and status = 'pending';
end
$$;

-- 12. Hak eksekusi.
revoke all on function public.create_order(text, uuid, date, integer, integer, text, text, text, text, text, text) from public, anon;
revoke all on function public.start_checkout_payment(uuid, uuid, text) from public, anon;
revoke all on function public.apply_checkout_payment(uuid, text) from public, anon, authenticated;
revoke all on function public.attach_paypal_order(uuid, text) from public, anon, authenticated;
revoke all on function public.settle_paypal_payment(uuid, text, numeric) from public, anon, authenticated;
revoke all on function public.submit_transfer_proof(uuid, text, text) from public, anon;
revoke all on function public.review_checkout_payment(uuid, boolean, text) from public, anon;
revoke all on function public.admin_record_payment(uuid, uuid, text, text) from public, anon;
revoke all on function public.admin_set_order_status(uuid, text) from public, anon;
revoke all on function public.cancel_own_order(uuid) from public, anon;
revoke all on function public.expire_unpaid_bookings() from public, anon, authenticated;

grant execute on function public.create_order(text, uuid, date, integer, integer, text, text, text, text, text, text) to authenticated;
grant execute on function public.start_checkout_payment(uuid, uuid, text) to authenticated;
grant execute on function public.submit_transfer_proof(uuid, text, text) to authenticated;
grant execute on function public.review_checkout_payment(uuid, boolean, text) to authenticated;
grant execute on function public.admin_record_payment(uuid, uuid, text, text) to authenticated;
grant execute on function public.admin_set_order_status(uuid, text) to authenticated;
grant execute on function public.cancel_own_order(uuid) to authenticated;
grant execute on function public.attach_paypal_order(uuid, text) to service_role;
grant execute on function public.settle_paypal_payment(uuid, text, numeric) to service_role;
grant execute on function public.expire_unpaid_bookings() to service_role;
