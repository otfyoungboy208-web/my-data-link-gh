create index orders_bundle_id_idx on public.orders(bundle_id);
create index orders_network_id_idx on public.orders(network_id);

create or replace function public.apply_wallet_credit(
  p_user_id uuid, p_amount bigint, p_reference text, p_description text, p_kind text default 'credit'
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_wallet public.wallets%rowtype;
declare v_existing uuid;
declare v_balance bigint;
declare v_id uuid;
begin
  if p_amount <= 0 then raise exception 'Credit amount must be positive'; end if;
  select id into v_existing from public.wallet_transactions where reference = p_reference;
  if v_existing is not null then return v_existing; end if;
  select * into v_wallet from public.wallets where user_id = p_user_id for update;
  if v_wallet.id is null then raise exception 'Wallet not found'; end if;
  v_balance := v_wallet.balance_pesewas + p_amount;
  update public.wallets set balance_pesewas = v_balance where id = v_wallet.id;
  insert into public.wallet_transactions (wallet_id, user_id, kind, amount_pesewas, balance_after_pesewas, reference, description)
  values (v_wallet.id, p_user_id, p_kind, p_amount, v_balance, p_reference, p_description) returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.apply_wallet_credit(uuid, bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_wallet_credit(uuid, bigint, text, text, text) to service_role;

create or replace function public.apply_wallet_debit(
  p_user_id uuid, p_amount bigint, p_reference text, p_description text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_wallet public.wallets%rowtype;
declare v_existing uuid;
declare v_balance bigint;
declare v_id uuid;
begin
  if p_amount <= 0 then raise exception 'Debit amount must be positive'; end if;
  select id into v_existing from public.wallet_transactions where reference = p_reference;
  if v_existing is not null then return v_existing; end if;
  select * into v_wallet from public.wallets where user_id = p_user_id for update;
  if v_wallet.id is null then raise exception 'Wallet not found'; end if;
  if v_wallet.balance_pesewas < p_amount then raise exception 'Insufficient wallet balance'; end if;
  v_balance := v_wallet.balance_pesewas - p_amount;
  update public.wallets set balance_pesewas = v_balance where id = v_wallet.id;
  insert into public.wallet_transactions (wallet_id, user_id, kind, amount_pesewas, balance_after_pesewas, reference, description)
  values (v_wallet.id, p_user_id, 'debit', p_amount, v_balance, p_reference, p_description) returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.apply_wallet_debit(uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.apply_wallet_debit(uuid, bigint, text, text) to service_role;

create or replace function public.create_wallet_order(
  p_bundle_id uuid, p_recipient_phone text, p_reference text, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_user_id uuid := (select auth.uid());
declare v_profile public.profiles%rowtype;
declare v_bundle public.bundles%rowtype;
declare v_order_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select id into v_order_id from public.orders where idempotency_key = p_idempotency_key and user_id = v_user_id;
  if v_order_id is not null then return v_order_id; end if;
  select * into v_profile from public.profiles where id = v_user_id and account_status = 'active';
  if v_profile.id is null then raise exception 'Active customer profile required'; end if;
  if p_recipient_phone !~ '^0[0-9]{9}$' then raise exception 'Enter a valid 10-digit Ghanaian phone number'; end if;
  select * into v_bundle from public.bundles where id = p_bundle_id and active = true;
  if v_bundle.id is null then raise exception 'Bundle is unavailable'; end if;
  perform public.apply_wallet_debit(v_user_id, v_bundle.price_pesewas, 'WALLET-' || p_reference, 'Purchase of ' || v_bundle.name);
  insert into public.orders (reference, idempotency_key, user_id, customer_email, network_id, bundle_id, bundle_name, bundle_size, recipient_phone, amount_pesewas, payment_method, payment_status, status)
  values (p_reference, p_idempotency_key, v_user_id, v_profile.email, v_bundle.network_id, v_bundle.id, v_bundle.name, v_bundle.size_label, p_recipient_phone, v_bundle.price_pesewas, 'wallet', 'success', 'PROCESSING') returning id into v_order_id;
  insert into public.payments (reference, order_id, user_id, customer_email, amount_pesewas, purpose, status, verified_at)
  values (p_reference, v_order_id, v_user_id, v_profile.email, v_bundle.price_pesewas, 'order_payment', 'success', now());
  insert into public.notifications (user_id, title, message, kind)
  values (v_user_id, 'Order received', 'Your ' || v_bundle.name || ' order ' || p_reference || ' is being processed.', 'order');
  return v_order_id;
end;
$$;
revoke execute on function public.create_wallet_order(uuid, text, text, text) from public, anon;
grant execute on function public.create_wallet_order(uuid, text, text, text) to authenticated, service_role;

create or replace function public.confirm_paystack_payment(
  p_reference text, p_status text, p_gateway_response jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_payment public.payments%rowtype;
declare v_order public.orders%rowtype;
begin
  select * into v_payment from public.payments where reference = p_reference for update;
  if v_payment.id is null then raise exception 'Payment not found'; end if;
  if v_payment.status = 'success' and p_status = 'success' then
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
revoke execute on function public.confirm_paystack_payment(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_paystack_payment(text, text, jsonb) to service_role;

create or replace function public.refund_wallet_order(p_order_id uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'Order not found'; end if;
  if v_order.payment_method <> 'wallet' then raise exception 'Only wallet orders use automatic wallet refunds'; end if;
  if v_order.status = 'REFUNDED' then return true; end if;
  perform public.apply_wallet_credit(v_order.user_id, v_order.amount_pesewas, 'REFUND-' || v_order.reference, 'Refund for ' || v_order.reference || ': ' || p_reason, 'refund');
  update public.orders set status = 'REFUNDED', payment_status = 'refunded', failure_reason = p_reason where id = v_order.id;
  update public.payments set status = 'refunded' where order_id = v_order.id;
  insert into public.notifications (user_id, title, message, kind)
  values (v_order.user_id, 'Order refunded', 'The wallet payment for ' || v_order.reference || ' has been returned to your wallet.', 'payment');
  return true;
end;
$$;
revoke execute on function public.refund_wallet_order(uuid, text) from public, anon, authenticated;
grant execute on function public.refund_wallet_order(uuid, text) to service_role;

insert into public.networks (id, slug, name, description, sort_order) values
('10000000-0000-0000-0000-000000000001', 'mtn', 'MTN', 'MTN Ghana non-expiry data bundles for everyday browsing and business.', 1),
('10000000-0000-0000-0000-000000000002', 'telecel', 'Telecel', 'Telecel Ghana data bundles with simple checkout and order tracking.', 2),
('10000000-0000-0000-0000-000000000003', 'airteltigo', 'AirtelTigo', 'AirtelTigo Ghana data bundles for work, study, and staying connected.', 3);

insert into public.bundles (network_id, slug, name, size_label, capacity_mb, price_pesewas, compare_at_pesewas, validity, description, featured, popular, provider_sku, sort_order) values
('10000000-0000-0000-0000-000000000001','mtn-1gb','MTN 1GB','1GB',1024,409,420,'No Expiry','Non-expiry MTN data delivered to your Ghanaian phone number.',true,true,'MTN_1GB',1),
('10000000-0000-0000-0000-000000000001','mtn-2gb','MTN 2GB','2GB',2048,850,900,'No Expiry','Non-expiry MTN data for browsing, messaging, and streaming.',true,true,'MTN_2GB',2),
('10000000-0000-0000-0000-000000000001','mtn-3gb','MTN 3GB','3GB',3072,1300,1350,'No Expiry','A flexible MTN bundle with no expiry.',false,false,'MTN_3GB',3),
('10000000-0000-0000-0000-000000000001','mtn-4gb','MTN 4GB','4GB',4096,1820,1900,'No Expiry','Everyday MTN data with no expiry.',false,false,'MTN_4GB',4),
('10000000-0000-0000-0000-000000000001','mtn-5gb','MTN 5GB','5GB',5120,2250,2300,'No Expiry','Popular MTN data for work and entertainment.',true,true,'MTN_5GB',5),
('10000000-0000-0000-0000-000000000001','mtn-6gb','MTN 6GB','6GB',6144,2670,2700,'No Expiry','Extra MTN data for a busy week.',false,false,'MTN_6GB',6),
('10000000-0000-0000-0000-000000000001','mtn-8gb','MTN 8GB','8GB',8192,3360,3400,'No Expiry','Non-expiry MTN data for heavier use.',false,false,'MTN_8GB',7),
('10000000-0000-0000-0000-000000000001','mtn-10gb','MTN 10GB','10GB',10240,4250,4300,'No Expiry','High-capacity MTN data with no expiry.',true,true,'MTN_10GB',8),
('10000000-0000-0000-0000-000000000001','mtn-15gb','MTN 15GB','15GB',15360,6175,6200,'No Expiry','Large MTN bundle for sustained browsing.',false,false,'MTN_15GB',9),
('10000000-0000-0000-0000-000000000001','mtn-20gb','MTN 20GB','20GB',20480,8150,8200,'No Expiry','Large non-expiry MTN data bundle.',true,false,'MTN_20GB',10),
('10000000-0000-0000-0000-000000000001','mtn-25gb','MTN 25GB','25GB',25600,10300,null,'No Expiry','High-volume MTN data for your needs.',false,false,'MTN_25GB',11),
('10000000-0000-0000-0000-000000000001','mtn-30gb','MTN 30GB','30GB',30720,12500,null,'No Expiry','High-volume non-expiry MTN data.',false,false,'MTN_30GB',12),
('10000000-0000-0000-0000-000000000001','mtn-50gb','MTN 50GB','50GB',51200,20100,null,'No Expiry','Our largest standard MTN data bundle.',false,false,'MTN_50GB',13),
('10000000-0000-0000-0000-000000000002','telecel-1gb','Telecel 1GB','1GB',1024,450,null,'No Expiry','Telecel data for everyday browsing.',true,true,'TELECEL_1GB',1),
('10000000-0000-0000-0000-000000000002','telecel-2gb','Telecel 2GB','2GB',2048,880,900,'No Expiry','Non-expiry Telecel data.',false,true,'TELECEL_2GB',2),
('10000000-0000-0000-0000-000000000002','telecel-3gb','Telecel 3GB','3GB',3072,1300,null,'No Expiry','Flexible Telecel data with no expiry.',false,false,'TELECEL_3GB',3),
('10000000-0000-0000-0000-000000000002','telecel-5gb','Telecel 5GB','5GB',5120,2200,2300,'No Expiry','Popular Telecel bundle for work and play.',true,true,'TELECEL_5GB',4),
('10000000-0000-0000-0000-000000000002','telecel-10gb','Telecel 10GB','10GB',10240,4300,4400,'No Expiry','High-capacity Telecel data.',true,false,'TELECEL_10GB',5),
('10000000-0000-0000-0000-000000000002','telecel-20gb','Telecel 20GB','20GB',20480,8400,null,'No Expiry','Large Telecel data bundle.',false,false,'TELECEL_20GB',6),
('10000000-0000-0000-0000-000000000003','airteltigo-1gb','AirtelTigo 1GB','1GB',1024,400,420,'No Expiry','AirtelTigo data for everyday browsing.',true,true,'AIRTELTIGO_1GB',1),
('10000000-0000-0000-0000-000000000003','airteltigo-2gb','AirtelTigo 2GB','2GB',2048,800,850,'No Expiry','Non-expiry AirtelTigo data.',false,true,'AIRTELTIGO_2GB',2),
('10000000-0000-0000-0000-000000000003','airteltigo-3gb','AirtelTigo 3GB','3GB',3072,1200,null,'No Expiry','Flexible AirtelTigo data with no expiry.',false,false,'AIRTELTIGO_3GB',3),
('10000000-0000-0000-0000-000000000003','airteltigo-5gb','AirtelTigo 5GB','5GB',5120,2000,2200,'No Expiry','Popular AirtelTigo data for work and play.',true,true,'AIRTELTIGO_5GB',4),
('10000000-0000-0000-0000-000000000003','airteltigo-10gb','AirtelTigo 10GB','10GB',10240,4000,4200,'No Expiry','High-capacity AirtelTigo data.',true,false,'AIRTELTIGO_10GB',5),
('10000000-0000-0000-0000-000000000003','airteltigo-20gb','AirtelTigo 20GB','20GB',20480,7900,null,'No Expiry','Large AirtelTigo data bundle.',false,false,'AIRTELTIGO_20GB',6);

insert into public.website_settings (key, value, description) values
('delivery_estimate', '{"minimum":"10 minutes","maximum":"24 hours"}', 'Customer-facing delivery estimate shown before checkout.'),
('support', '{"availability":"Daily support through the contact page and customer dashboard"}', 'Support availability information.'),
('marketplace_notice', '{"message":"Confirm the recipient number before payment. Delivered bundles cannot be reversed."}', 'Checkout reminder for customers.');
