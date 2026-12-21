import { requireCommerceReady,dataMart,object } from './datamart.server';
import { providerNetwork,providerCapacity } from './datamart-rules';
import { getRequest } from '@tanstack/react-start/server';
import { createPublicSupabase } from './public-supabase.server';
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { paystack, returnOrigin } from "./paystack.server";
import { fulfilOrder } from "./provider.server";
import { verifyPaymentAndFulfil } from "./payment-verification.server";

const phoneSchema = z.string().regex(/^0\d{9}$/, "Enter a valid 10-digit Ghanaian phone number");
const idempotencySchema = z.string().min(8).max(100);

export const initializeOrderPayment = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    bundleId: z.string().uuid(),
    recipientPhone: phoneSchema,
    customerEmail: z.string().email().max(200),
    idempotencyKey: idempotencySchema,
    origin: z.string().max(500),
    orderReference: z.string().max(80).optional(),
  }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await requireCommerceReady();
    const token=getRequest().headers.get('authorization')?.replace(/^Bearer /,'');
    let userId:string|null=null;
    let email=data.customerEmail.trim().toLowerCase();
    if(token){const {data:account,error}=await createPublicSupabase().auth.getUser(token);if(error)throw new Error('Please sign in again.');if(account.user){userId=account.user.id;email=account.user.email??email;const {data:profile}=await supabaseAdmin.from('profiles').select('account_status').eq('id',userId).single();if(profile?.account_status!=='active')throw new Error('An active account is required.');}}
    if (data.orderReference) {
      const { data: existingOrder } = await supabaseAdmin.from("orders").select("id,reference,customer_email").eq("reference", data.orderReference).eq("customer_email", email).maybeSingle();
      if (existingOrder) {
        const { data: existingPayment } = await supabaseAdmin.from("payments").select("reference,paystack_access_code,paystack_authorization_url,status").eq("order_id", existingOrder.id).maybeSingle();
        if (existingPayment?.paystack_authorization_url && existingPayment.paystack_access_code) return { authorizationUrl: existingPayment.paystack_authorization_url, accessCode: existingPayment.paystack_access_code, reference: existingPayment.reference, orderReference: existingOrder.reference };
      }
    }
    const { data: duplicate } = await supabaseAdmin.from("orders").select("id,reference").eq("idempotency_key", data.idempotencyKey).eq("customer_email", email).maybeSingle();
    if (duplicate) {
      const { data: existingPayment } = await supabaseAdmin.from("payments").select("reference,paystack_access_code,paystack_authorization_url").eq("order_id", duplicate.id).maybeSingle();
      if (existingPayment?.paystack_authorization_url && existingPayment.paystack_access_code) return { authorizationUrl: existingPayment.paystack_authorization_url, accessCode: existingPayment.paystack_access_code, reference: existingPayment.reference, orderReference: duplicate.reference };
    }
    const { data: bundle, error: bundleError } = await supabaseAdmin.from("bundles").select("id,network_id,name,size_label,price_pesewas").eq("id", data.bundleId).eq("active", true).single();
    if (bundleError || !bundle) throw new Error("This bundle is no longer available");
    const {data:network}=await supabaseAdmin.from('networks').select('slug,active').eq('id',bundle.network_id).single();if(!network?.active)throw new Error('This network is unavailable.');
    const {data:capacity}=await supabaseAdmin.from('bundles').select('capacity_mb').eq('id',bundle.id).single();
    if(network.slug==='mtn'){const verification=await dataMart('verify-number',{method:'POST',body:{phoneNumber:data.recipientPhone}});const info=object(verification['data']);if(info['servable']!==true&&Number(providerCapacity(capacity?.capacity_mb??0))>1)throw new Error(String(info['message']??'Verify and activate this number first.'));}
    const providerBalance=await dataMart('balance');const packages=await dataMart(`data-packages?network=${providerNetwork(network.slug)}`);const available=object(packages['data'])[providerNetwork(network.slug)];const packageRow=Array.isArray(available)?available.map(object).find(p=>Number(p['capacity'])===Number(providerCapacity(capacity?.capacity_mb??0))):undefined;if(!packageRow)throw new Error('This bundle is not available from the provider.');if(Number(object(providerBalance['data'])['balance'])<Number(packageRow['price']))throw new Error('Delivery is temporarily unavailable. Please contact support; no payment has been taken.');
    const orderReference = `MDL-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const { data: order, error: orderError } = await supabaseAdmin.from("orders").insert({
      reference: orderReference,
      idempotency_key: data.idempotencyKey,
      customer_email: email,
      user_id: userId,
      network_id: bundle.network_id,
      bundle_id: bundle.id,
      bundle_name: bundle.name,
      bundle_size: bundle.size_label,
      recipient_phone: data.recipientPhone,
      amount_pesewas: bundle.price_pesewas,
      payment_method: "paystack",
    }).select("id,reference").single();
    if (orderError) throw new Error(orderError.message);
    const paymentReference = `order-${order.id}`;
    const { error: paymentError } = await supabaseAdmin.from("payments").insert({ reference: paymentReference, order_id: order.id, user_id: userId, customer_email: email, amount_pesewas: bundle.price_pesewas, purpose: "order_payment", idempotency_key: data.idempotencyKey });
    if (paymentError) {
      await supabaseAdmin.from("orders").delete().eq("id", order.id);
      throw new Error(paymentError.message);
    }
    try {
      const initialized = await paystack("transaction/initialize", { method: "POST", body: {
        email,
        amount: bundle.price_pesewas,
        currency: "GHS",
        reference: paymentReference,
        callback_url: `${returnOrigin(data.origin)}/payment/callback`,
        metadata: { order_id: order.id, order_reference: order.reference },
      } });
      const accessCode = String(initialized["access_code"] ?? "");
      const authorizationUrl = String(initialized["authorization_url"] ?? "");
      if (!accessCode || !authorizationUrl) throw new Error("Paystack returned an incomplete checkout");
      await supabaseAdmin.from("payments").update({ paystack_access_code: accessCode, paystack_authorization_url: authorizationUrl, gateway_response: initialized }).eq("reference", paymentReference);
      return { authorizationUrl, accessCode, reference: paymentReference, orderReference: order.reference };
    } catch (error) {
      await supabaseAdmin.from("payments").update({ status: "failed", gateway_response: { message: error instanceof Error ? error.message : "Initialization failed" } }).eq("reference", paymentReference);
      await supabaseAdmin.from("orders").update({ status: "FAILED", payment_status: "failed", failure_reason: "Payment checkout could not be initialized" }).eq("id", order.id);
      throw error;
    }
  });

export const initializeWalletFunding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ amountPesewas: z.number().int().min(100).max(10_000_000), idempotencyKey: idempotencySchema, origin: z.string().max(500) }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("email,account_status").eq("id", context.userId).single();
    if (profileError || profile.account_status !== "active") throw new Error("An active customer profile is required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin.from("payments").select("reference,paystack_access_code,paystack_authorization_url").eq("idempotency_key", data.idempotencyKey).eq("user_id", context.userId).maybeSingle();
    if (existing?.paystack_authorization_url && existing.paystack_access_code) return { authorizationUrl: existing.paystack_authorization_url, accessCode: existing.paystack_access_code, reference: existing.reference };
    await requireCommerceReady();
    const reference = `wallet-${crypto.randomUUID()}`;
    const { error } = await supabaseAdmin.from("payments").insert({ reference, user_id: context.userId, customer_email: profile.email, amount_pesewas: data.amountPesewas, purpose: "wallet_funding", idempotency_key: data.idempotencyKey });
    if (error) throw new Error(error.message);
    const initialized = await paystack("transaction/initialize", { method: "POST", body: {
      email: profile.email,
      amount: data.amountPesewas,
      currency: "GHS",
      reference,
      callback_url: `${returnOrigin(data.origin)}/payment/callback`,
      metadata: { purpose: "wallet_funding", user_id: context.userId },
    } });
    const accessCode = String(initialized["access_code"] ?? "");
    const authorizationUrl = String(initialized["authorization_url"] ?? "");
    if (!accessCode || !authorizationUrl) throw new Error("Paystack returned an incomplete checkout");
    await supabaseAdmin.from("payments").update({ paystack_access_code: accessCode, paystack_authorization_url: authorizationUrl, gateway_response: initialized }).eq("reference", reference);
    return { authorizationUrl, accessCode, reference };
  });

export const purchaseWithWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ bundleId: z.string().uuid(), recipientPhone: phoneSchema, idempotencyKey: idempotencySchema }).parse(data))
  .handler(async ({ data, context }) => {
    await requireCommerceReady();
    const reference = `MDL-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const { data: orderId, error } = await context.supabase.rpc("create_wallet_order", { p_bundle_id: data.bundleId, p_recipient_phone: data.recipientPhone, p_reference: reference, p_idempotency_key: data.idempotencyKey });
    if (error) throw new Error(error.message);
    const fulfilment = await fulfilOrder(orderId);
    return { orderId, reference, fulfilment };
  });

export const verifyPaystackPayment = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ reference: z.string().min(4).max(150) }).parse(data))
  .handler(async ({ data }) => verifyPaymentAndFulfil(data.reference));

export const trackOrder = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ reference: z.string().min(4).max(80), email: z.string().email() }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin.from("orders").select("reference,bundle_name,bundle_size,recipient_phone,amount_pesewas,payment_method,payment_status,status,failure_reason,created_at,updated_at").eq("reference", data.reference.toUpperCase()).eq("customer_email", data.email.toLowerCase()).maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) return null;
    return { ...order, recipient_phone: `${order.recipient_phone.slice(0, 4)}•••${order.recipient_phone.slice(-3)}` };
  });
