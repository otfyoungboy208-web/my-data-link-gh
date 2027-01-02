-- MyDataLinkGH Part 4: advertisements, administrator passkeys and live support chat.
-- Additive only: it creates new tables and adds nullable/defaulted columns to support_tickets.
-- It does not touch customers, wallets, orders, payments, roles or provider data.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------------------------
-- 1. Advertisements
-- ---------------------------------------------------------------------------------------------
create table if not exists public.advertisements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 500),
  image_path text check (image_path is null or char_length(image_path) <= 300),
  destination_url text not null default '' check (char_length(destination_url) <= 500),
  placements text[] not null default '{}'
    check (placements <@ array['home', 'marketplace', 'dashboard', 'site_bottom']::text[]),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint advertisements_schedule_order check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create index if not exists advertisements_live_idx on public.advertisements(is_active, starts_at, ends_at);
create index if not exists advertisements_created_by_idx on public.advertisements(created_by);
revoke all on public.advertisements from anon, authenticated;
grant select on public.advertisements to authenticated;
grant all on public.advertisements to service_role;
alter table public.advertisements enable row level security;
drop policy if exists "Admins read advertisements" on public.advertisements;
create policy "Admins read advertisements" on public.advertisements for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
drop trigger if exists advertisements_updated_at on public.advertisements;
create trigger advertisements_updated_at before update on public.advertisements
for each row execute function public.set_updated_at();

create table if not exists public.advertisement_stats (
  advertisement_id uuid not null references public.advertisements(id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  impressions bigint not null default 0 check (impressions >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  primary key (advertisement_id, day)
);
revoke all on public.advertisement_stats from anon, authenticated;
grant select on public.advertisement_stats to authenticated;
grant all on public.advertisement_stats to service_role;
alter table public.advertisement_stats enable row level security;
drop policy if exists "Admins read advertisement stats" on public.advertisement_stats;
create policy "Admins read advertisement stats" on public.advertisement_stats for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

-- Counts one impression or click, only for an advertisement that is switched on and inside its dates.
create or replace function public.record_advertisement_event(p_advertisement_id uuid, p_kind text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('impression', 'click') then return false; end if;
  if not exists (
    select 1 from public.advertisements a
    where a.id = p_advertisement_id and a.is_active
      and (a.starts_at is null or a.starts_at <= now())
      and (a.ends_at is null or a.ends_at > now())
  ) then return false; end if;
  insert into public.advertisement_stats (advertisement_id, day, impressions, clicks)
  values (p_advertisement_id, (now() at time zone 'utc')::date,
    case when p_kind = 'impression' then 1 else 0 end, case when p_kind = 'click' then 1 else 0 end)
  on conflict (advertisement_id, day) do update set
    impressions = public.advertisement_stats.impressions + excluded.impressions,
    clicks = public.advertisement_stats.clicks + excluded.clicks;
  return true;
end;
$$;
revoke execute on function public.record_advertisement_event(uuid, text) from public, anon, authenticated;
grant execute on function public.record_advertisement_event(uuid, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. Administrator passkeys
-- ---------------------------------------------------------------------------------------------
-- Uses the existing Supabase Auth native passkey storage. No duplicate credentials/challenges table.
-- Native Auth owns WebAuthn challenge expiry, one-time consumption, credential ownership and counters.

-- ---------------------------------------------------------------------------------------------
-- 3. Live support chat. Reuses support_tickets and support_messages instead of adding new tables.
-- ---------------------------------------------------------------------------------------------
alter table public.support_tickets
  add column if not exists channel text not null default 'ticket',
  add column if not exists guest_name text,
  add column if not exists customer_last_read_at timestamptz,
  add column if not exists admin_last_read_at timestamptz,
  add column if not exists last_message_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'support_tickets_channel_check') then
    alter table public.support_tickets add constraint support_tickets_channel_check check (channel in ('ticket', 'chat'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'support_tickets_guest_name_check') then
    alter table public.support_tickets add constraint support_tickets_guest_name_check check (guest_name is null or char_length(guest_name) <= 120);
  end if;
end $$;
create index if not exists support_tickets_channel_activity_idx
  on public.support_tickets(channel, status, last_message_at desc nulls last);

-- Guest access tokens are stored hashed in their own server-only table (no policy and no grants for
-- browsers), so existing reads of support_tickets keep working unchanged.
create table if not exists public.support_chat_guests (
  ticket_id uuid primary key references public.support_tickets(id) on delete cascade,
  token_hash text not null check (char_length(token_hash) = 64),
  created_at timestamptz not null default now()
);
revoke all on public.support_chat_guests from anon, authenticated;
grant all on public.support_chat_guests to service_role;
alter table public.support_chat_guests enable row level security;

-- Live updates for signed-in customers and administrators (row level security still applies).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
       and schemaname = 'public' and tablename = 'support_messages') then
    alter publication supabase_realtime add table public.support_messages;
  end if;
end $$;
