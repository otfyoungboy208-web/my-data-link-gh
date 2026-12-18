alter table public.payments add column paystack_access_code text;
alter table public.payments add column paystack_authorization_url text;

create or replace function public.confirm_paystack_payment(
  p_reference text, p_status text, p_gateway_response jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_payment public.payments%rowtype;
declare v_order public.orders%rowtype;
begin
  select * into v_payment from public.payments where reference = p_reference for update;
  if v_payment.id is null then raise exception 'Payment not found'; end if;
  if v_payment.status = 'success' then
    return jsonb_build_object('status', 'success', 'purpose', v_payment.purpose, 'orderId', v_payment.order_id, 'duplicate', true);
  end if;
  if p_status not in ('success', 'failed', 'cancelled') then raise exception 'Unsupported payment status'; end if;
  update public.payments set status = p_status::public.payment_status, gateway_response = p_gateway_response,
    verified_at = case when p_status = 'success' then now() else verified_at end where id = v_payment.id;
  if p_status = 'success' and v_payment.purpose = 'wallet_funding' then
    perform public.apply_wallet_credit(v_payment.user_id, v_payment.amount_pesewas, 'PAYSTACK-' || p_reference, 'Wallet funding via Paystack', 'credit');
    insert into public.notifications (user_id, title, message, kind)
    values (v_payment.user_id, 'Wallet funded', 'Your Paystack wallet funding has been verified and credited.', 'payment');
  elsif v_payment.order_id is not null then
    update public.orders set payment_status = p_status::public.payment_status,
      status = case when p_status = 'success' then 'PROCESSING'::public.order_status else 'FAILED'::public.order_status end,
      failure_reason = case when p_status = 'success' then null else 'Payment was not completed' end
    where id = v_payment.order_id returning * into v_order;
    if v_order.user_id is not null then
      insert into public.notifications (user_id, title, message, kind) values (
        v_order.user_id,
        case when p_status = 'success' then 'Payment verified' else 'Payment not completed' end,
        'Order ' || v_order.reference || case when p_status = 'success' then ' is now being processed.' else ' was not charged as a completed order.' end,
        'payment'
      );
    end if;
  end if;
  return jsonb_build_object('status', p_status, 'purpose', v_payment.purpose, 'orderId', v_payment.order_id, 'duplicate', false);
end;
$$;

create or replace function public.get_admin_analytics()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare result jsonb;
begin
  if not public.has_role((select auth.uid()), 'admin') then raise exception 'Administrator access required'; end if;
  select jsonb_build_object(
    'totalCustomers', (select count(*) from public.profiles),
    'totalOrders', (select count(*) from public.orders),
    'totalRevenue', (select coalesce(sum(amount_pesewas), 0) from public.payments where status = 'success'),
    'totalPayments', (select count(*) from public.payments where status = 'success'),
    'walletBalances', (select coalesce(sum(balance_pesewas), 0) from public.wallets),
    'pendingOrders', (select count(*) from public.orders where status in ('PENDING', 'PROCESSING')),
    'completedOrders', (select count(*) from public.orders where status = 'COMPLETED'),
    'failedOrders', (select count(*) from public.orders where status = 'FAILED'),
    'openTickets', (select count(*) from public.support_tickets where status in ('open', 'pending')),
    'dailySales', (select coalesce(jsonb_agg(jsonb_build_object('date', day, 'revenue', revenue, 'orders', orders) order by day), '[]'::jsonb) from (
      select date_trunc('day', created_at)::date as day, sum(amount_pesewas) as revenue, count(*) as orders
      from public.payments where status = 'success' and created_at >= current_date - interval '13 days'
      group by 1
    ) sales)
  ) into result;
  return result;
end;
$$;
revoke execute on function public.get_admin_analytics() from public, anon;
grant execute on function public.get_admin_analytics() to authenticated, service_role;
