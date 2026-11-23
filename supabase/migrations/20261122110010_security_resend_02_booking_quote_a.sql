-- Quote/booking security updates

create or replace function public.quote_departure(
  p_departure uuid,
  p_adults integer,
  p_children integer,
  p_infants integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return '{}'::jsonb;
end
$$;
