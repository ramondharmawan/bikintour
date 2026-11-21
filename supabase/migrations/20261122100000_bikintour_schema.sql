-- BikinTour: arsipkan katalog dummy lama (tanpa menyentuh auth.users), lalu buat skema marketplace.

create schema if not exists archive;

create table if not exists archive.operators as select * from public.operators;
create table if not exists archive.boats as select * from public.boats;
create table if not exists archive.routes as select * from public.routes;
create table if not exists archive.schedules as select * from public.schedules;
create table if not exists archive.fares as select * from public.fares;
create table if not exists archive.booking_requests as select * from public.booking_requests;
create table if not exists archive.admin_members as select * from public.admin_members;

comment on schema archive is 'Salinan katalog dummy sebelum skema BikinTour. Bukan data operasional.';

drop view if exists public.trip_routes;
drop view if exists public.trip_search;
drop table if exists public.booking_requests;
drop table if exists public.fares;
drop table if exists public.schedules;
drop table if exists public.boats;
drop table if exists public.routes;
drop table if exists public.operators;
drop table if exists public.admin_members;

revoke all on schema archive from public, anon, authenticated;

create extension if not exists btree_gist;

-- Pembulatan setengah ke atas untuk rupiah non-negatif: (amount * bps + 5000) / 10000.
create or replace function public.rupiah_mul_bps(amount integer, bps integer)
returns integer
language sql
immutable
as $$
  select case
    when amount is null or bps is null or amount < 0 or bps < 0 then 0
    else ((amount::bigint * bps::bigint + 5000) / 10000)::integer
  end
$$;

create type public.operator_status as enum ('draft', 'pending_review', 'approved', 'rejected', 'suspended');
create type public.document_status as enum ('uploaded', 'under_review', 'verified', 'rejected');
create type public.departure_status as enum ('draft', 'published', 'boarding', 'departed', 'completed', 'cancelled', 'rescheduled');
create type public.booking_status as enum ('pending_payment', 'paid', 'cancelled', 'refunded', 'expired');
create type public.payment_status as enum ('unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded');
create type public.ticket_status as enum ('pending', 'issued', 'checked_in', 'cancelled', 'refunded', 'no_show');
create type public.passenger_type as enum ('adult', 'child', 'infant');
create type public.settlement_status as enum ('draft', 'ready', 'paid', 'void');
create type public.change_request_status as enum ('pending', 'approved', 'rejected', 'applied');
create type public.change_request_type as enum ('schedule_change', 'departure_cancel');
create type public.port_request_status as enum ('pending', 'approved', 'rejected');
create type public.platform_role as enum ('platform_staff', 'platform_admin');
create type public.operator_role as enum ('operator_owner', 'operator_staff');

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_name_len check (char_length(full_name) <= 120)
);

create table public.platform_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.platform_role not null,
  created_at timestamptz not null default now()
);

create table public.operators (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  brand_name text not null,
  slug text not null unique,
  status public.operator_status not null default 'draft',
  status_reason text,
  email text,
  phone text,
  whatsapp text,
  address text,
  description text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint operators_names check (
    char_length(btrim(legal_name)) >= 2 and char_length(btrim(brand_name)) >= 2
  )
);

create table public.operator_memberships (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.operator_role not null,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (operator_id, user_id)
);

create table public.operator_applications (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid references public.operators (id) on delete cascade,
  applicant_user_id uuid references auth.users (id),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  review_note text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.operator_invitations (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  email text not null,
  role public.operator_role not null,
  permissions jsonb not null default '{}'::jsonb,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.boats (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete restrict,
  name text not null,
  description text,
  passenger_capacity integer not null,
  facilities text[] not null default '{}',
  baggage_policy text,
  safety_info text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boats_capacity check (passenger_capacity between 1 and 2000),
  constraint boats_name check (char_length(btrim(name)) >= 2)
);

create table public.boat_images (
  id uuid primary key default gen_random_uuid(),
  boat_id uuid not null references public.boats (id) on delete cascade,
  operator_id uuid not null references public.operators (id) on delete cascade,
  storage_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.operator_documents (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  boat_id uuid references public.boats (id) on delete cascade,
  doc_type text not null,
  storage_path text not null,
  file_name text not null,
  status public.document_status not null default 'uploaded',
  review_note text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  uploaded_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.ports (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  province text,
  code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index ports_name_city_unique on public.ports (lower(name), lower(city));

create table public.port_requests (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  name text not null,
  city text not null,
  province text,
  note text,
  status public.port_request_status not null default 'pending',
  resulting_port_id uuid references public.ports (id),
  reviewed_by uuid references auth.users (id),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete restrict,
  origin_port_id uuid not null references public.ports (id),
  destination_port_id uuid not null references public.ports (id),
  name text not null,
  duration_minutes integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint routes_distinct_ports check (origin_port_id <> destination_port_id),
  constraint routes_duration check (duration_minutes is null or duration_minutes between 1 and 10080)
);

create table public.schedule_templates (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  boat_id uuid not null references public.boats (id) on delete restrict,
  route_id uuid not null references public.routes (id) on delete restrict,
  weekday smallint not null,
  depart_time time not null,
  arrive_offset_minutes integer not null,
  sell_quota integer not null,
  booking_cutoff_minutes integer not null default 120,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint templates_weekday check (weekday between 0 and 6),
  constraint templates_quota check (sell_quota > 0),
  constraint templates_offset check (arrive_offset_minutes > 0)
);

create table public.departures (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete restrict,
  boat_id uuid not null references public.boats (id) on delete restrict,
  route_id uuid not null references public.routes (id) on delete restrict,
  depart_at timestamptz not null,
  arrive_at timestamptz not null,
  capacity integer not null,
  sell_quota integer not null,
  seats_sold integer not null default 0,
  booking_cutoff_at timestamptz not null,
  status public.departure_status not null default 'draft',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departures_capacity check (capacity > 0 and sell_quota > 0 and sell_quota <= capacity),
  constraint departures_sold check (seats_sold >= 0 and seats_sold <= sell_quota),
  constraint departures_window check (arrive_at > depart_at)
);

alter table public.departures
  add constraint departures_boat_no_overlap
  exclude using gist (
    boat_id with =,
    tstzrange(depart_at, arrive_at, '[)') with &&
  ) where (status <> 'cancelled');

create table public.fare_rules (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  route_id uuid not null references public.routes (id) on delete cascade,
  valid_from date not null,
  valid_to date,
  adult_price_idr integer not null,
  child_price_idr integer not null,
  infant_price_idr integer not null,
  infant_policy text not null,
  infant_consumes_seat boolean not null default false,
  max_infants_per_adult integer not null default 1,
  cancel_policy text not null,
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
  constraint payments_method check (method in ('platform_manual', 'platform_simulation')),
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

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete restrict,
  period_start date not null,
  period_end date not null,
  sales_idr integer not null default 0,
  commission_idr integer not null default 0,
  service_fee_idr integer not null default 0,
  adjustment_idr integer not null default 0,
  payable_idr integer not null default 0,
  status public.settlement_status not null default 'ready',
  transfer_reference text,
  paid_at timestamptz,
  paid_by uuid references auth.users (id),
  proof_storage_path text,
  notes text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint settlements_period check (period_end >= period_start),
  constraint settlements_paid_ref check (
    status <> 'paid' or (transfer_reference is not null and char_length(btrim(transfer_reference)) >= 4 and paid_at is not null)
  )
);

comment on table public.settlements is
  'Pembayaran ke operator dicatat manual. sales_idr adalah harga dasar, commission_idr potongan platform, service_fee_idr biaya pelanggan yang bukan hak operator, payable_idr = sales - commission + adjustment.';

create unique index settlements_open_period_unique
  on public.settlements (operator_id, period_start, period_end)
  where status <> 'void';

create table public.settlement_items (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.settlements (id) on delete cascade,
  booking_item_id uuid not null unique references public.booking_items (id) on delete restrict,
  base_price_idr integer not null,
  commission_idr integer not null,
  operator_payable_idr integer not null,
  created_at timestamptz not null default now()
);

create table public.settlement_adjustments (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid references public.settlements (id) on delete set null,
  operator_id uuid not null references public.operators (id) on delete restrict,
  related_booking_item_id uuid references public.booking_items (id),
  original_settlement_id uuid references public.settlements (id),
  amount_idr integer not null,
  reason text not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id),
  actor_role text,
  operator_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create table public.tour_packages (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid references public.operators (id) on delete set null,
  title text not null,
  slug text not null unique,
  summary text,
  description text,
  price_idr integer not null,
  duration_label text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint packages_price check (price_idr >= 0)
);

create index departures_lookup_idx on public.departures (status, depart_at);
create index departures_operator_idx on public.departures (operator_id, depart_at);
create index booking_items_operator_idx on public.booking_items (operator_id, departure_id);
create index booking_items_booking_idx on public.booking_items (booking_id);
create index booking_items_ticket_idx on public.booking_items (ticket_code);
create index routes_ports_idx on public.routes (origin_port_id, destination_port_id);
create index fare_rules_lookup_idx on public.fare_rules (route_id, valid_from desc);
create index memberships_user_idx on public.operator_memberships (user_id);
create index audit_operator_idx on public.audit_logs (operator_id, created_at desc);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create trigger profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();
create trigger operators_touch before update on public.operators
for each row execute function public.touch_updated_at();
create trigger boats_touch before update on public.boats
for each row execute function public.touch_updated_at();
create trigger ports_touch before update on public.ports
for each row execute function public.touch_updated_at();
create trigger routes_touch before update on public.routes
for each row execute function public.touch_updated_at();
create trigger departures_touch before update on public.departures
for each row execute function public.touch_updated_at();
create trigger packages_touch before update on public.tour_packages
for each row execute function public.touch_updated_at();
