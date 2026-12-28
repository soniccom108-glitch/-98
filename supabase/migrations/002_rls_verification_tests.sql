-- Dinati 2.0 — RLS & Authorization Verification Script
-- Run manually in the Supabase SQL Editor inside a transaction (rolled back automatically).

begin;

-- 1. Confirm RLS is enabled on every application table
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles',
    'app_settings',
    'subscriptions',
    'currencies',
    'customers',
    'transactions',
    'cloud_backups',
    'admin_activity_logs'
  ] loop
    if not exists (
      select 1
      from pg_tables
      where schemaname = 'public' and tablename = t and rowsecurity = true
    ) then
      raise exception 'RLS is NOT enabled on public.%', t;
    end if;
  end loop;
end $$;

-- 2. Confirm lifetime non-expiration constraint exists
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'lifetime_never_expires'
  ) then
    raise exception 'Missing lifetime_never_expires constraint on public.subscriptions';
  end if;
end $$;

-- 3. Confirm anonymous role cannot invoke admin functions without owner role
do $$
begin
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000099', true);
  begin
    perform * from public.admin_list_accounts('');
    raise exception 'SECURITY FAILURE: non-owner was allowed to call admin_list_accounts!';
  exception when others then
    if sqlerrm like '%Unauthorized%' then
      raise notice 'PASS: non-owner blocked from admin_list_accounts';
    else
      raise;
    end if;
  end;
end $$;

rollback;
