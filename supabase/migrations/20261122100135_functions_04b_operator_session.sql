-- Operator registration, invites, session

create or replace function public.register_operator(
  p_legal text,
  p_brand text,
  p_phone text,
  p_email text,
  p_description text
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

create or replace function public.create_operator_invite(p_operator uuid, p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  return '';
end
$$;

create or replace function public.accept_operator_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  return null;
end
$$;

create or replace function public.claim_first_platform_admin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  null;
end
$$;

create or replace function public.session_context()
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

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'phone'
  )
  on conflict (id) do nothing;
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
