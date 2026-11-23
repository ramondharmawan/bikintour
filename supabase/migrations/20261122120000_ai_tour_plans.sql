create table if not exists public.ai_tour_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  origin_city text not null,
  destination_city text not null,
  days integer not null check (days between 1 and 14),
  travelers integer not null check (travelers between 1 and 20),
  budget_idr integer check (budget_idr is null or budget_idr >= 0),
  interests text,
  plan jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists ai_tour_plans_user_created_idx
  on public.ai_tour_plans (user_id, created_at desc);

alter table public.ai_tour_plans enable row level security;

drop policy if exists ai_tour_plans_select_own on public.ai_tour_plans;
create policy ai_tour_plans_select_own on public.ai_tour_plans
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

revoke all on public.ai_tour_plans from public, anon;
grant select on public.ai_tour_plans to authenticated;

create or replace function public.can_generate_ai_tour()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if auth.uid() is null then
    return false;
  end if;
  select count(*) into n
  from public.ai_tour_plans
  where user_id = auth.uid()
    and created_at > now() - interval '1 hour';
  return n < 5;
end;
$$;

create or replace function public.save_ai_tour_plan(
  p_origin text,
  p_destination text,
  p_days integer,
  p_travelers integer,
  p_budget integer,
  p_interests text,
  p_plan jsonb,
  p_model text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Harus masuk untuk membuat paket AI.';
  end if;
  if not public.can_generate_ai_tour() then
    raise exception 'Batas 5 paket AI per jam. Coba lagi nanti.';
  end if;
  if p_days < 1 or p_days > 14 then
    raise exception 'Durasi harus 1–14 hari.';
  end if;
  if p_travelers < 1 or p_travelers > 20 then
    raise exception 'Jumlah penumpang harus 1–20.';
  end if;

  insert into public.ai_tour_plans (
    user_id, origin_city, destination_city, days, travelers,
    budget_idr, interests, plan, model
  ) values (
    auth.uid(),
    nullif(trim(p_origin), ''),
    nullif(trim(p_destination), ''),
    p_days,
    p_travelers,
    nullif(p_budget, 0),
    nullif(trim(coalesce(p_interests, '')), ''),
    p_plan,
    p_model
  )
  returning id into plan_id;

  if plan_id is null then
    raise exception 'Gagal menyimpan paket AI.';
  end if;
  return plan_id;
end;
$$;

revoke all on function public.can_generate_ai_tour() from public, anon;
revoke all on function public.save_ai_tour_plan(text, text, integer, integer, integer, text, jsonb, text) from public, anon;
grant execute on function public.can_generate_ai_tour() to authenticated;
grant execute on function public.save_ai_tour_plan(text, text, integer, integer, integer, text, jsonb, text) to authenticated;
