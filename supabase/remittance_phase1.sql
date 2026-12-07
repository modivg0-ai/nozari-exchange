-- Nozari Exchange: phase 1 remittance foundation
-- This migration does NOT move money or connect to any payment provider.
-- Keep every corridor disabled until legal/compliance and provider approvals are recorded.

create table if not exists public.remittance_corridors (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  origin_country_code char(2) not null,
  source_currency char(3) not null,
  payout_country_code char(2) not null default 'AF',
  payout_currency char(3) not null default 'AFN',
  payout_method text not null check (payout_method in ('cash_pickup','bank_deposit','licensed_wallet')),
  provider_name text,
  is_enabled boolean not null default false,
  min_source_amount numeric(18,2) not null default 1 check (min_source_amount > 0),
  max_source_amount numeric(18,2),
  fee_fixed numeric(18,2) not null default 0 check (fee_fixed >= 0),
  fee_percent numeric(7,4) not null default 0 check (fee_percent >= 0),
  payout_rate numeric(24,10),
  legal_approval_reference text,
  provider_contract_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_source_amount is null or max_source_amount >= min_source_amount),
  check (payout_rate is null or payout_rate > 0)
);

create table if not exists public.remittance_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique default ('NZR-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  sender_id uuid not null references auth.users(id) on delete restrict,
  corridor_id uuid not null references public.remittance_corridors(id) on delete restrict,
  source_amount numeric(18,2) not null check (source_amount > 0),
  source_currency char(3) not null,
  fee_amount numeric(18,2) not null check (fee_amount >= 0),
  quoted_rate numeric(24,10) not null check (quoted_rate > 0),
  payout_amount numeric(18,2) not null check (payout_amount > 0),
  payout_currency char(3) not null,
  recipient_full_name text not null,
  recipient_phone text,
  recipient_city text,
  payout_method text not null check (payout_method in ('cash_pickup','bank_deposit','licensed_wallet')),
  status text not null default 'submitted'
    check (status in ('submitted','under_review','needs_information','approved','rejected','awaiting_funding','funded','payout_pending','paid','failed','cancelled','refunded')),
  compliance_status text not null default 'pending'
    check (compliance_status in ('pending','in_review','cleared','rejected')),
  provider_reference text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists remittance_orders_sender_created_idx
  on public.remittance_orders(sender_id, created_at desc);
create index if not exists remittance_orders_status_created_idx
  on public.remittance_orders(status, created_at desc);

create table if not exists public.remittance_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.remittance_orders(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  old_status text,
  new_status text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists remittance_order_events_order_idx
  on public.remittance_order_events(order_id, created_at);

alter table public.remittance_corridors enable row level security;
alter table public.remittance_orders enable row level security;
alter table public.remittance_order_events enable row level security;

-- Customers can only see active corridors. Only administrators can configure corridors.
drop policy if exists "active corridors visible to authenticated users" on public.remittance_corridors;
create policy "active corridors visible to authenticated users"
on public.remittance_corridors for select to authenticated
using (is_enabled = true or public.is_nozari_admin());

drop policy if exists "admins manage corridors" on public.remittance_corridors;
create policy "admins manage corridors"
on public.remittance_corridors for all to authenticated
using (public.is_nozari_admin())
with check (public.is_nozari_admin());

drop policy if exists "senders read own remittance orders or admin reads all" on public.remittance_orders;
create policy "senders read own remittance orders or admin reads all"
on public.remittance_orders for select to authenticated
using (sender_id = auth.uid() or public.is_nozari_admin());

drop policy if exists "admins update remittance orders" on public.remittance_orders;
create policy "admins update remittance orders"
on public.remittance_orders for update to authenticated
using (public.is_nozari_admin())
with check (public.is_nozari_admin());

drop policy if exists "senders read own order events or admin reads all" on public.remittance_order_events;
create policy "senders read own order events or admin reads all"
on public.remittance_order_events for select to authenticated
using (
  public.is_nozari_admin()
  or exists (
    select 1 from public.remittance_orders o
    where o.id = order_id and o.sender_id = auth.uid()
  )
);

-- Do not allow clients to insert or alter orders directly. Creation will be through
-- a validated server-side RPC after corridor, limits and compliance checks are ready.
revoke insert, delete on public.remittance_orders from anon, authenticated;
grant update on public.remittance_orders to authenticated;
revoke insert, update, delete on public.remittance_order_events from anon, authenticated;
revoke insert, update, delete on public.remittance_corridors from anon, authenticated;

grant select on public.remittance_corridors, public.remittance_orders, public.remittance_order_events to authenticated;
grant insert, update, delete on public.remittance_corridors to authenticated;

-- Log every order change for traceability. This is an audit trail, not a substitute
-- for immutable external logging or a two-person approval workflow.
create or replace function public.log_remittance_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.remittance_order_events
    (order_id, actor_id, event_type, old_status, new_status, note)
  values
    (new.id, auth.uid(), case when tg_op = 'INSERT' then 'created' else 'updated' end,
     case when tg_op = 'INSERT' then null else old.status end,
     new.status, null);
  return new;
end;
$$;

drop trigger if exists remittance_order_audit on public.remittance_orders;
create trigger remittance_order_audit
after insert or update on public.remittance_orders
for each row execute procedure public.log_remittance_order_change();

-- No payment API, customer funding, payout, or automatic "paid" transition is
-- enabled by this migration. Those require a separately reviewed server integration.
