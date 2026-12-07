-- Nozari Exchange: shared Supabase schema
-- Run this file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone text,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_code text not null unique default ('NZ-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
  request_type text not null check (request_type in ('remit','topup')),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null default 'GBP',
  country text,
  recipient text,
  recipient_phone text,
  payout_method text,
  operator text,
  notes text,
  status text not null default 'در انتظار بررسی'
    check (status in ('در انتظار بررسی','در حال بررسی','تکمیل شد','رد شد')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists requests_owner_created_idx on public.requests(owner_id, created_at desc);
create index if not exists requests_status_created_idx on public.requests(status, created_at desc);

-- SECURITY DEFINER avoids recursive RLS checks when policies verify admin role.
create or replace function public.is_nozari_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_nozari_admin() from public;
grant execute on function public.is_nozari_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.requests enable row level security;

drop policy if exists "profile read self or admin" on public.profiles;
drop policy if exists "customer reads own requests or admin reads all" on public.requests;
drop policy if exists "customer creates own requests" on public.requests;
drop policy if exists "admin updates requests" on public.requests;

-- A customer can read their own profile; admins can read all profiles.
drop policy if exists "profile read self or admin" on public.profiles;
create policy "profile read self or admin" on public.profiles
for select to authenticated
using (id = auth.uid() or public.is_nozari_admin());

-- A customer can only read and create requests owned by their own auth account.
drop policy if exists "customer reads own requests or admin reads all" on public.requests;
create policy "customer reads own requests or admin reads all" on public.requests
for select to authenticated
using (owner_id = auth.uid() or public.is_nozari_admin());

drop policy if exists "customer creates own requests" on public.requests;
create policy "customer creates own requests" on public.requests
for insert to authenticated
with check (owner_id = auth.uid());

-- Only an authenticated admin can change request status/details.
drop policy if exists "admin updates requests" on public.requests;
create policy "admin updates requests" on public.requests
for update to authenticated
using (public.is_nozari_admin())
with check (public.is_nozari_admin());

-- Create a customer profile automatically after sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (new.id, new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'phone')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- IMPORTANT: Do not expose the service_role key in either frontend.
-- Promote the first admin manually in SQL Editor after creating their account:
-- update public.profiles set role = 'admin' where id = '<AUTH_USER_UUID>';
