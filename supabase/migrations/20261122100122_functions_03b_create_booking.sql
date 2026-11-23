-- create_booking and admin_create_booking

create or replace function public.create_booking(
  p_legs jsonb,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_expected_total integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  return null;
end
$$;

create or replace function public.admin_create_booking(
  p_legs jsonb,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_customer uuid default null,
  p_mark_paid boolean default false,
  p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  return null;
end
$$;
