-- lanjutan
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
