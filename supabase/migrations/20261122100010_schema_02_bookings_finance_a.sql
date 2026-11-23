-- Bookings, payments, settlements, packages

xt not null,
  reschedule_policy text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint fares_money check (
    adult_price_idr >= 0 and child_price_idr >= 0 and infant_price_idr >= 0
  ),
  constraint fares_infant_ratio check (max_infants_per_adult between 0 and 4),
  constraint fares_period check (valid_to is null or valid_to >= valid_from)
);

create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid references public.operators (id) on delete cascade,
  commission_bps integer not null,
  service_fee_bps integer not null default 0,
  service_fee_flat_idr integer not null default 0,
  valid_from date not null default current_date,
  valid_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint commission_bps_range check (
    commission_bps between 0 and 10000
    and service_fee_bps between 0 and 10000
    and service_fee_flat_idr >= 0
  ),
  constraint commission_period check (valid_to is null or valid_to >= valid_from)
);

comment on table public.commission_rules is
  'Komisi dipotong dari harga dasar operator. Biaya layanan ditambahkan di checkout dan menjadi pendapatan platform, bukan hak operator.';

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  customer_id uuid references auth.users (id),
  contact_name text not null,
  contact_email text not null,
  contact_phone text not null,
  status public.booking_status not null default 'pending_payment',
  payment_status public.payment_status not null default 'unpaid',
  currency text not null default 'IDR',
  subtotal_idr integer not null default 0,
  service_fee_idr integer not null default 0,
  total_idr integer not null default 0,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint bookings_money check (subtotal_idr >= 0 and service_fee_idr >= 0 and total_idr >= 0)
);

create table public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  operator_id uuid not null references public.operators (id) on delete restrict,
  departure_id uuid not null references public.departures (id) on delete restrict,
  route_id uuid not null references public.routes (id),
  boat_id uuid not null references public.boats (id),
  passenger_name text not null,
  passenger_type public.passenger_type not null,
  operator_brand text not null,
  consumes_seat boolean not null default true,
  base_price_idr integer not null,
  commission_bps integer not null,
  commission_idr integer not null,
  service_fee_idr integer not null,
  operator_payable_idr integer not null,
  customer_charge_idr integer not null,
  fare_rule_id uuid references public.fare_rules (id),
  commission_rule_id uuid references public.commission_rules (id),
  cancel_policy_snapshot text not null,
  reschedule_policy_snapshot text not null,
  infant_policy_snapshot text,
  ticket_code text not null unique,
  ticket_status public.ticket_status not null default 'pending',
  refund_required boolean not null default false,
  created_at timestamptz not null default now(),
  constraint items_money check (
    base_price_idr >= 0
    and commission_idr >= 0
    and service_fee_idr >= 0
    and operator_payable_idr >= 0
    and customer_charge_idr >= 0
    and operator_payable_idr = base_price_idr - commission_idr
  )
);

comment on column public.booking_items.base_price_idr is 'Harga jual dasar operator, snapshot saat booking.';
comment on column public.booking_items.commission_idr is 'Komisi platform yang dipotong dari harga dasar, bukan tambahan di tagihan.';
comment on column public.booking_items.service_fee_idr is 'Biaya layanan pelanggan untuk item ini. Flat fee pesanan ditambahkan ke item pertama.';
comment on column public.booking_items.operator_payable_idr is 'Hak pembayaran operator = harga dasar - komisi. Bukan omzet platform.';

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  amount_idr integer not null,
  status public.payment_status not null,
  method text not null,
  reference text,
  recorded_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint payments_method check (method in ('platform_manual')),
  constraint payments_amount check (amount_idr >= 0)
);

create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  booking_item_id uuid not null unique references public.booking_items (id) on delete restrict,
  departure_id uuid not null references public.departures (id) on delete restrict,
  operator_id uuid not null references public.operators (id) on delete restrict,
  checked_in_by uuid not null references auth.users (id),
  method text not null,
  created_at timestamptz not null default now(),
  constraint checkins_method check (method in ('qr', 'code'))
);

create table public.departure_change_requests (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  departure_id uuid not null references public.departures (id) on delete restrict,
  request_type public.change_request_type not null,
  proposed_depart_at timestamptz,
  proposed_arrive_at timestamptz,
  proposed_boat_id uuid references public.boats (id),
  reason text not null,
  impact_summary jsonb not null default '{}'::jsonb,
  status public.change_request_status not null default 'pending',
  requested_by uuid not null references auth.users (id),
  reviewed_by uuid references auth.users (id),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  email text,
  booking_id uuid references public.bookings (id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
