alter table public.payments add column idempotency_key text;
create unique index payments_idempotency_key_unique on public.payments(idempotency_key) where idempotency_key is not null;
update public.payments p set idempotency_key = o.idempotency_key from public.orders o where p.order_id = o.id and p.idempotency_key is null;
