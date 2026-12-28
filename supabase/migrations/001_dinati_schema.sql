-- Dinati 2.0 — Complete Supabase Schema, Row Level Security (RLS), and Server-Enforced Admin RPCs
-- Run this migration in the Supabase SQL Editor or via `supabase db push`.
-- Note: Never expose the Supabase service_role key in client applications.

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Tables
-- =============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  store_name text not null default '',
  owner_name text not null default '',
  phone text not null default '',
  role text not null default 'merchant' check (role in ('merchant', 'owner')),
  default_currency_code text not null default 'SYP',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id smallint primary key default 1 check (id = 1),
  support_phone text not null default '',
  app_version text not null default '2.0.0',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, support_phone, app_version)
values (1, '', '2.0.0')
on conflict (id) do nothing;

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('trial', 'weekly', 'monthly', 'annual', 'lifetime')),
  price_usd numeric(10, 2) not null check (price_usd >= 0),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  activated_by uuid references auth.users(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lifetime_never_expires check (plan <> 'lifetime' or expires_at is null)
);

create index if not exists idx_subscriptions_user_status on public.subscriptions(user_id, status, expires_at);

create table if not exists public.currencies (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  symbol text not null,
  rate_to_base numeric(18, 6) not null check (rate_to_base > 0),
  is_default boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, code)
);

create index if not exists idx_currencies_user_updated on public.currencies(user_id, updated_at);

create table if not exists public.customers (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text not null default '',
  address text not null default '',
  notes text not null default '',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_user_updated on public.customers(user_id, updated_at);

create table if not exists public.transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_id text not null references public.customers(id) on delete cascade,
  type text not null check (type in ('debt', 'payment')),
  items jsonb not null default '[]'::jsonb,
  note text not null default '',
  amount numeric(18, 2) not null check (amount > 0),
  currency_code text not null,
  currency_symbol text not null,
  exchange_rate_snapshot numeric(18, 6) not null check (exchange_rate_snapshot > 0),
  base_amount numeric(18, 2) not null check (base_amount >= 0),
  tx_date date not null,
  tx_time text not null default '00:00',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_updated on public.transactions(user_id, updated_at);
create index if not exists idx_transactions_customer on public.transactions(user_id, customer_id, tx_date);

create table if not exists public.cloud_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'نسخة سحابية',
  app_version text not null default '2.0.0',
  customer_count integer not null default 0,
  transaction_count integer not null default 0,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_cloud_backups_user_created on public.cloud_backups(user_id, created_at desc);

create table if not exists public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_logs_created on public.admin_activity_logs(created_at desc);

-- =============================================================================
-- 2. Security & Integrity Helpers
-- =============================================================================

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'owner'
  );
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.prevent_role_self_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_owner() then
    raise exception 'Permission denied: only owner accounts may change roles.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_no_role_escalation on public.profiles;
create trigger trg_profiles_no_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_self_escalation();

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_subscriptions_touch on public.subscriptions;
create trigger trg_subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_currencies_touch on public.currencies;
create trigger trg_currencies_touch before update on public.currencies
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_customers_touch on public.customers;
create trigger trg_customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_transactions_touch on public.transactions;
create trigger trg_transactions_touch before update on public.transactions
  for each row execute function public.touch_updated_at();

-- Auto-bootstrap new Auth users with profile, default currencies, and 7-day trial
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, store_name, owner_name, phone, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data->>'store_name'), ''), 'متجر جديد'),
    coalesce(nullif(trim(new.raw_user_meta_data->>'owner_name'), ''), ''),
    coalesce(nullif(trim(new.raw_user_meta_data->>'phone'), ''), ''),
    'merchant'
  )
  on conflict (id) do nothing;

  insert into public.currencies (id, user_id, code, name, symbol, rate_to_base, is_default)
  values
    (new.id::text || '_SYP', new.id, 'SYP', 'الليرة السورية', 'ل.س', 1, true),
    (new.id::text || '_USD', new.id, 'USD', 'الدولار الأمريكي', '$', 14500, false)
  on conflict (user_id, code) do nothing;

  insert into public.subscriptions (user_id, plan, price_usd, status, starts_at, expires_at, notes)
  values (new.id, 'trial', 0, 'active', now(), now() + interval '7 days', 'فترة تجريبية تلقائية');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 3. Row Level Security (RLS)
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.subscriptions enable row level security;
alter table public.currencies enable row level security;
alter table public.customers enable row level security;
alter table public.transactions enable row level security;
alter table public.cloud_backups enable row level security;
alter table public.admin_activity_logs enable row level security;

-- profiles
drop policy if exists "profiles_select_own_or_owner" on public.profiles;
create policy "profiles_select_own_or_owner" on public.profiles
  for select using (auth.uid() = id or public.is_owner());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id and role = 'merchant');

-- app_settings
drop policy if exists "app_settings_select_authenticated" on public.app_settings;
create policy "app_settings_select_authenticated" on public.app_settings
  for select using (auth.role() = 'authenticated');

drop policy if exists "app_settings_update_owner" on public.app_settings;
create policy "app_settings_update_owner" on public.app_settings
  for update using (public.is_owner()) with check (public.is_owner());

-- subscriptions (users read own; only owner mutates)
drop policy if exists "subscriptions_select_own_or_owner" on public.subscriptions;
create policy "subscriptions_select_own_or_owner" on public.subscriptions
  for select using (auth.uid() = user_id or public.is_owner());

drop policy if exists "subscriptions_owner_manage" on public.subscriptions;
create policy "subscriptions_owner_manage" on public.subscriptions
  for all using (public.is_owner()) with check (public.is_owner());

-- currencies (strict per-user isolation)
drop policy if exists "currencies_own_all" on public.currencies;
create policy "currencies_own_all" on public.currencies
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- customers (strict per-user isolation)
drop policy if exists "customers_own_all" on public.customers;
create policy "customers_own_all" on public.customers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- transactions (strict per-user isolation)
drop policy if exists "transactions_own_all" on public.transactions;
create policy "transactions_own_all" on public.transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- cloud_backups (strict per-user isolation)
drop policy if exists "cloud_backups_own_all" on public.cloud_backups;
create policy "cloud_backups_own_all" on public.cloud_backups
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- admin_activity_logs (owner only)
drop policy if exists "admin_logs_owner_only" on public.admin_activity_logs;
create policy "admin_logs_owner_only" on public.admin_activity_logs
  for all using (public.is_owner()) with check (public.is_owner());

-- =============================================================================
-- 4. Server-Enforced Owner Admin RPCs
-- =============================================================================

create or replace function public.admin_list_accounts(p_search text default '')
returns table (
  id uuid,
  email text,
  store_name text,
  owner_name text,
  phone text,
  role text,
  created_at timestamptz,
  active_subscription_id uuid,
  active_plan text,
  active_price_usd numeric,
  active_status text,
  active_expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner privileges required.';
  end if;

  return query
  select
    p.id,
    p.email,
    p.store_name,
    p.owner_name,
    p.phone,
    p.role,
    p.created_at,
    s.id as active_subscription_id,
    s.plan as active_plan,
    s.price_usd as active_price_usd,
    s.status as active_status,
    s.expires_at as active_expires_at
  from public.profiles p
  left join lateral (
    select sub.*
    from public.subscriptions sub
    where sub.user_id = p.id
    order by (sub.status = 'active') desc, sub.created_at desc
    limit 1
  ) s on true
  where (
    p_search is null
    or trim(p_search) = ''
    or p.store_name ilike '%' || trim(p_search) || '%'
    or coalesce(p.email, '') ilike '%' || trim(p_search) || '%'
    or coalesce(p.phone, '') ilike '%' || trim(p_search) || '%'
    or coalesce(p.owner_name, '') ilike '%' || trim(p_search) || '%'
  )
  order by p.created_at desc;
end;
$$;

create or replace function public.admin_activate_subscription(
  p_target_user_id uuid,
  p_plan text,
  p_notes text default ''
)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_price numeric(10, 2);
  v_expires timestamptz;
  v_sub public.subscriptions;
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner privileges required.';
  end if;

  case p_plan
    when 'weekly' then
      v_price := 13.00;
      v_expires := now() + interval '7 days';
    when 'monthly' then
      v_price := 35.00;
      v_expires := now() + interval '30 days';
    when 'annual' then
      v_price := 220.00;
      v_expires := now() + interval '365 days';
    when 'lifetime' then
      v_price := 399.00;
      v_expires := null;
    else
      raise exception 'Invalid subscription plan: %', p_plan;
  end case;

  update public.subscriptions
  set status = 'cancelled'
  where user_id = p_target_user_id
    and status = 'active';

  insert into public.subscriptions (
    user_id, plan, price_usd, status, starts_at, expires_at, activated_by, notes
  ) values (
    p_target_user_id, p_plan, v_price, 'active', now(), v_expires, auth.uid(), coalesce(p_notes, '')
  )
  returning * into v_sub;

  insert into public.admin_activity_logs (actor_id, target_user_id, action, details)
  values (
    auth.uid(),
    p_target_user_id,
    'subscription_activated',
    jsonb_build_object(
      'subscription_id', v_sub.id,
      'plan', p_plan,
      'price_usd', v_price,
      'expires_at', v_expires,
      'notes', coalesce(p_notes, '')
    )
  );

  return v_sub;
end;
$$;

create or replace function public.admin_cancel_subscription(
  p_subscription_id uuid,
  p_notes text default ''
)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.subscriptions;
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner privileges required.';
  end if;

  update public.subscriptions
  set status = 'cancelled',
      notes = case when trim(coalesce(p_notes, '')) <> '' then p_notes else notes end
  where id = p_subscription_id
  returning * into v_sub;

  if not found then
    raise exception 'Subscription not found: %', p_subscription_id;
  end if;

  insert into public.admin_activity_logs (actor_id, target_user_id, action, details)
  values (
    auth.uid(),
    v_sub.user_id,
    'subscription_cancelled',
    jsonb_build_object(
      'subscription_id', v_sub.id,
      'plan', v_sub.plan,
      'notes', coalesce(p_notes, '')
    )
  );

  return v_sub;
end;
$$;

create or replace function public.admin_list_subscription_history(p_target_user_id uuid default null)
returns table (
  id uuid,
  user_id uuid,
  store_name text,
  email text,
  plan text,
  price_usd numeric,
  status text,
  starts_at timestamptz,
  expires_at timestamptz,
  notes text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner privileges required.';
  end if;

  return query
  select
    s.id,
    s.user_id,
    coalesce(p.store_name, ''),
    coalesce(p.email, ''),
    s.plan,
    s.price_usd,
    s.status,
    s.starts_at,
    s.expires_at,
    s.notes,
    s.created_at
  from public.subscriptions s
  left join public.profiles p on p.id = s.user_id
  where p_target_user_id is null or s.user_id = p_target_user_id
  order by s.created_at desc
  limit 200;
end;
$$;

create or replace function public.admin_update_support_phone(p_phone text)
returns public.app_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_settings public.app_settings;
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner privileges required.';
  end if;

  update public.app_settings
  set support_phone = v_clean,
      updated_by = auth.uid(),
      updated_at = now()
  where id = 1
  returning * into v_settings;

  insert into public.admin_activity_logs (actor_id, action, details)
  values (
    auth.uid(),
    'support_phone_updated',
    jsonb_build_object('support_phone', v_clean)
  );

  return v_settings;
end;
$$;

create or replace function public.admin_list_activity_logs(p_limit integer default 100)
returns table (
  id uuid,
  actor_email text,
  target_store_name text,
  action text,
  details jsonb,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner privileges required.';
  end if;

  return query
  select
    l.id,
    coalesce(actor.email, ''),
    coalesce(target.store_name, ''),
    l.action,
    l.details,
    l.created_at
  from public.admin_activity_logs l
  left join public.profiles actor on actor.id = l.actor_id
  left join public.profiles target on target.id = l.target_user_id
  order by l.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

grant execute on function public.admin_list_accounts(text) to authenticated;
grant execute on function public.admin_activate_subscription(uuid, text, text) to authenticated;
grant execute on function public.admin_cancel_subscription(uuid, text) to authenticated;
grant execute on function public.admin_list_subscription_history(uuid) to authenticated;
grant execute on function public.admin_update_support_phone(text) to authenticated;
grant execute on function public.admin_list_activity_logs(integer) to authenticated;
