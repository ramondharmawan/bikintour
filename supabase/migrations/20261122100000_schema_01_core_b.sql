-- lanjutan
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
  cancel_policy te
