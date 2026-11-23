-- Kunci claim_rate_limit dari pemanggilan publik, dan sempitkan insert keanggotaan.

create or replace function public.claim_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer default 3600
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hits integer;
  v_start timestamptz;
  v_bucket text;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'login diperlukan untuk batas laju';
  end if;

  if p_bucket is null or char_length(p_bucket) < 4 or char_length(p_bucket) > 160 then
    raise exception 'kunci batas tidak valid';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'batas tidak valid';
  end if;
  if p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'jendela batas tidak valid';
  end if;

  -- Namespace per pengguna agar klien tidak bisa menghabiskan bucket orang lain.
  v_bucket := 'uid:' || v_uid::text || ':' || p_bucket;

  insert into public.abuse_buckets (bucket_key, hits, window_start)
  values (v_bucket, 0, now())
  on conflict (bucket_key) do nothing;

  select hits, window_start into v_hits, v_start
  from public.abuse_buckets
  where bucket_key = v_bucket
  for update;

  if v_start < now() - make_interval(secs => p_window_seconds) then
    update public.abuse_buckets
    set hits = 1, window_start = now()
    where bucket_key = v_bucket;
    return true;
  end if;

  if v_hits >= p_limit then
    return false;
  end if;

  update public.abuse_buckets
  set hits = hits + 1
  where bucket_key = v_bucket;
  return true;
end
$$;

revoke all on function public.claim_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.claim_rate_limit(text, integer, integer) to authenticated;

-- Insert keanggotaan langsung hanya admin platform atau pemilik operator.
-- Staff berizin "team" tidak lagi bisa insert lewat RLS (undangan tetap lewat SECURITY DEFINER).
drop policy if exists memberships_insert on public.operator_memberships;
create policy memberships_insert on public.operator_memberships for insert to authenticated
with check (
  public.is_platform_admin()
  or (
    user_id <> auth.uid()
    and role in ('operator_staff', 'operator_owner')
    and exists (
      select 1 from public.operator_memberships me
      where me.operator_id = operator_memberships.operator_id
        and me.user_id = auth.uid()
        and me.role = 'operator_owner'
    )
  )
);
