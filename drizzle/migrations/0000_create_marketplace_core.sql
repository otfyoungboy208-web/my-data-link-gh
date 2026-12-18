create type public.app_role as enum ('admin', 'user');
create type public.order_status as enum ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED');
create type public.payment_status as enum ('initialized', 'success', 'failed', 'cancelled', 'refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  phone text unique,
  account_status text not null default 'active' check (account_status in ('active', 'suspended')),
  preferences jsonb not null default '{"orderUpdates":true,"marketing":false}'::jsonb,
  referral_code text not null unique,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant update(full_name, phone, preferences, avatar_url, updated_at) on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null default 'user',
  created_at timestamptz not null default now(),
  unique(user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role);
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Users read own profile and admins read all" on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Users update own allowed profile fields" on public.profiles for update to authenticated
using (id = (select auth.uid()) and account_status = 'active') with check (id = (select auth.uid()));
create policy "Users read own roles and admins read all" on public.user_roles for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  balance_pesewas bigint not null default 0 check (balance_pesewas >= 0),
  currency text not null default 'GHS' check (currency = 'GHS'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.wallets to authenticated;
grant all on public.wallets to service_role;
alter table public.wallets enable row level security;
create policy "Users read own wallet and admins read all" on public.wallets for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallets(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('credit', 'debit', 'refund', 'adjustment')),
  amount_pesewas bigint not null check (amount_pesewas > 0),
  balance_after_pesewas bigint not null check (balance_after_pesewas >= 0),
  reference text not null unique,
  description text not null,
  status text not null default 'completed' check (status in ('pending', 'completed', 'failed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index wallet_transactions_user_created_idx on public.wallet_transactions(user_id, created_at desc);
create index wallet_transactions_wallet_created_idx on public.wallet_transactions(wallet_id, created_at desc);
grant select on public.wallet_transactions to authenticated;
grant all on public.wallet_transactions to service_role;
alter table public.wallet_transactions enable row level security;
create policy "Users read own wallet transactions and admins read all" on public.wallet_transactions for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.networks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  description text not null default '',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.networks to anon, authenticated;
grant all on public.networks to service_role;
alter table public.networks enable row level security;
create policy "Visitors read active networks" on public.networks for select to anon using (active = true);
create policy "Users read active networks and admins read all" on public.networks for select to authenticated
using (active = true or (select public.has_role((select auth.uid()), 'admin')));

create table public.bundles (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.networks(id) on delete restrict,
  slug text not null unique,
  name text not null,
  size_label text not null,
  capacity_mb integer not null check (capacity_mb > 0),
  price_pesewas integer not null check (price_pesewas > 0),
  compare_at_pesewas integer check (compare_at_pesewas is null or compare_at_pesewas >= price_pesewas),
  validity text not null default 'No Expiry',
  description text not null default '',
  featured boolean not null default false,
  popular boolean not null default false,
  active boolean not null default true,
  provider_sku text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bundles_network_sort_idx on public.bundles(network_id, sort_order, capacity_mb);
create index bundles_active_featured_idx on public.bundles(active, featured);
grant select on public.bundles to anon, authenticated;
grant all on public.bundles to service_role;
alter table public.bundles enable row level security;
create policy "Visitors read active bundles" on public.bundles for select to anon using (active = true);
create policy "Users read active bundles and admins read all" on public.bundles for select to authenticated
using (active = true or (select public.has_role((select auth.uid()), 'admin')));

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  customer_email text not null,
  network_id uuid not null references public.networks(id) on delete restrict,
  bundle_id uuid not null references public.bundles(id) on delete restrict,
  bundle_name text not null,
  bundle_size text not null,
  recipient_phone text not null,
  amount_pesewas integer not null check (amount_pesewas > 0),
  currency text not null default 'GHS' check (currency = 'GHS'),
  payment_method text not null check (payment_method in ('paystack', 'wallet')),
  payment_status public.payment_status not null default 'initialized',
  status public.order_status not null default 'PENDING',
  provider_reference text,
  provider_response jsonb not null default '{}'::jsonb,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_created_idx on public.orders(user_id, created_at desc);
create index orders_status_created_idx on public.orders(status, created_at desc);
create index orders_customer_email_idx on public.orders(customer_email);
grant select on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "Users read own orders and admins read all" on public.orders for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  order_id uuid references public.orders(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  customer_email text not null,
  amount_pesewas integer not null check (amount_pesewas > 0),
  currency text not null default 'GHS' check (currency = 'GHS'),
  purpose text not null check (purpose in ('order_payment', 'wallet_funding')),
  status public.payment_status not null default 'initialized',
  gateway_response jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_user_created_idx on public.payments(user_id, created_at desc);
create index payments_order_idx on public.payments(order_id);
create index payments_status_created_idx on public.payments(status, created_at desc);
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
alter table public.payments enable row level security;
create policy "Users read own payments and admins read all" on public.payments for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.provider_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider_name text not null,
  provider_reference text,
  idempotency_key text not null unique,
  request_payload jsonb not null default '{}'::jsonb,
  response_payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index provider_transactions_order_idx on public.provider_transactions(order_id);
grant select on public.provider_transactions to authenticated;
grant all on public.provider_transactions to service_role;
alter table public.provider_transactions enable row level security;
create policy "Admins read provider transactions" on public.provider_transactions for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  kind text not null default 'account' check (kind in ('account', 'order', 'payment', 'support', 'system')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications(user_id, created_at desc);
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "Users read own notifications and admins read all" on public.notifications for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Users mark own notifications read" on public.notifications for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  customer_email text not null,
  subject text not null,
  status text not null default 'open' check (status in ('open', 'pending', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_user_created_idx on public.support_tickets(user_id, created_at desc);
create index support_tickets_status_idx on public.support_tickets(status, created_at desc);
grant select on public.support_tickets to authenticated;
grant all on public.support_tickets to service_role;
alter table public.support_tickets enable row level security;
create policy "Users read own tickets and admins read all" on public.support_tickets for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text not null check (sender_role in ('customer', 'admin')),
  message text not null,
  created_at timestamptz not null default now()
);
create index support_messages_ticket_created_idx on public.support_messages(ticket_id, created_at);
create index support_messages_sender_idx on public.support_messages(sender_id);
grant select on public.support_messages to authenticated;
grant all on public.support_messages to service_role;
alter table public.support_messages enable row level security;
create policy "Users read messages on own tickets and admins read all" on public.support_messages for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')) or exists (
  select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())
));

create table public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at timestamptz not null default now()
);
create index contact_submissions_created_idx on public.contact_submissions(created_at desc);
grant select, update on public.contact_submissions to authenticated;
grant all on public.contact_submissions to service_role;
alter table public.contact_submissions enable row level security;
create policy "Admins read contact submissions" on public.contact_submissions for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update contact submissions" on public.contact_submissions for update to authenticated
using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_actor_created_idx on public.audit_logs(actor_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs(created_at desc);
grant select on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create policy "Admins read audit logs" on public.audit_logs for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create table public.website_settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_at timestamptz not null default now()
);
grant select on public.website_settings to authenticated;
grant all on public.website_settings to service_role;
alter table public.website_settings enable row level security;
create policy "Admins read website settings" on public.website_settings for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create table public.provider_configs (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  base_url text,
  secret_name text,
  active boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.provider_configs to authenticated;
grant all on public.provider_configs to service_role;
alter table public.provider_configs enable row level security;
create policy "Admins read provider configuration" on public.provider_configs for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger wallets_updated_at before update on public.wallets for each row execute function public.set_updated_at();
create trigger networks_updated_at before update on public.networks for each row execute function public.set_updated_at();
create trigger bundles_updated_at before update on public.bundles for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();
create trigger payments_updated_at before update on public.payments for each row execute function public.set_updated_at();
create trigger provider_transactions_updated_at before update on public.provider_transactions for each row execute function public.set_updated_at();
create trigger support_tickets_updated_at before update on public.support_tickets for each row execute function public.set_updated_at();
create trigger provider_configs_updated_at before update on public.provider_configs for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, phone, referral_code) values (
    new.id, new.email,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    'MDL-' || upper(substr(replace(new.id::text, '-', ''), 1, 8))
  );
  insert into public.wallets (user_id) values (new.id);
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  insert into public.notifications (user_id, title, message, kind)
  values (new.id, 'Welcome to My Data Link GH', 'Your account and wallet are ready. Browse a network to place your first order.', 'account');
  return new;
end;
$$;
create trigger on_auth_user_created_marketplace after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.grant_initial_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null and lower(new.email) = 'akangbekamal06@gmail.com' then
    insert into public.user_roles (user_id, role) values (new.id, 'admin') on conflict (user_id, role) do nothing;
  end if;
  return new;
end;
$$;
create trigger on_auth_user_created_initial_admin after insert on auth.users for each row execute function public.grant_initial_admin();
create trigger on_auth_user_verified_initial_admin after update of email_confirmed_at on auth.users for each row execute function public.grant_initial_admin();
