import { requireCommerceReady } from './datamart.server';
import { retryKeys } from './datamart-rules';
import { assertProviderCanDeliver } from './provider-availability.server';
import { purchaseWithWalletSafely } from './wallet-purchase.server';
import { getRequest } from '@tanstack/react-start/server';
import { createPublicSupabase } from './public-supabase.server';
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { paystack, returnOrigin } from "./paystack.server";
import { recoverOrder } from "./provider.server";
import { verifyPaymentAndFulfil } from "./payment-verification.server";
import { CHARGE_KEY, chargeFor } from "./processing-fee";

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
    // Earlier attempts made with this checkout's key. A checkout that already has a payment page is reused;
    // one that failed before any payment page existed may start again under the next key, never as a duplicate.
    const keys = retryKeys(data.idempotencyKey);
    const { data: earlier, error: earlierError } = await supabaseAdmin.from("orders").select("id,reference,idempotency_key,status").in("idempotency_key", keys).eq("customer_email", email);
    if (earlierError) throw new Error("We could not check your earlier checkout. No payment has been taken — please try again.");
    let resume: { id: string; reference: string; amountPesewas: number } | null = null;
    for (const key of keys) {
      const attempt = earlier?.find((row) => row.idempotency_key === key);
      if (!attempt) continue;
      const { data: attemptPayment } = await supabaseAdmin.from("payments").select("reference,amount_pesewas,paystack_access_code,paystack_authorization_url,status").eq("order_id", attempt.id).maybeSingle();
      if (attemptPayment?.paystack_authorization_url && attemptPayment.paystack_access_code && attemptPayment.status !== "failed") return { authorizationUrl: attemptPayment.paystack_authorization_url, accessCode: attemptPayment.paystack_access_code, reference: attemptPayment.reference, orderReference: attempt.reference };
      if (attemptPayment && attemptPayment.status === "initialized" && attempt.status === "PENDING") { resume = { id: attempt.id, reference: attempt.reference, amountPesewas: attemptPayment.amount_pesewas }; break; }
    }
    const nextKey = keys.find((key) => !earlier?.some((row) => row.idempotency_key === key));
    if (!resume && !nextKey) throw new Error("This checkout could not be started after several attempts. No payment has been taken — please close this window and choose the bundle again.");
    const { data: bundle, error: bundleError } = await supabaseAdmin.from("bundles").select("id,network_id,name,size_label,price_pesewas,capacity_mb").eq("id", data.bundleId).eq("active", true).single();
    if (bundleError || !bundle) throw new Error("This bundle is no longer available");
    const {data:network}=await supabaseAdmin.from('networks').select('slug,active').eq('id',bundle.network_id).single();if(!network?.active)throw new Error('This network is unavailable.');
    // Nothing is created and no payment page is opened until the provider confirms it can deliver this bundle.
    await assertProviderCanDeliver({ networkSlug: network.slug, capacityMb: bundle.capacity_mb, recipientPhone: data.recipientPhone });
    // MoMo Direct: 3% processing fee on top of the bundle price. The order keeps the bundle price; only Paystack is sent the total.
    const charge = chargeFor("momo", resume ? resume.amountPesewas : bundle.price_pesewas);
    let order: { id: string; reference: string } | null = resume;
    if (!order) {
      const orderReference = `MDL-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const { data: created, error: orderError } = await supabaseAdmin.from("orders").insert({
        reference: orderReference,
        idempotency_key: nextKey!,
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
      if (orderError) throw new Error(orderError.code === "23505" ? "This order is already being prepared. Please wait a moment — you will not be charged twice." : "Your order could not be saved. No payment has been taken — please try again.");
      order = created;
      const { error: paymentError } = await supabaseAdmin.from("payments").insert({ reference: `order-${order.id}`, order_id: order.id, user_id: userId, customer_email: email, amount_pesewas: charge.original, purpose: "order_payment", idempotency_key: nextKey!, gateway_response: { [CHARGE_KEY]: charge } });
      if (paymentError) {
        await supabaseAdmin.from("orders").delete().eq("id", order.id);
        throw new Error("Your order could not be saved. No payment has been taken — please try again.");
      }
    }
    const paymentReference = `order-${order.id}`;
    try {
      const initialized = await paystack("transaction/initialize", { method: "POST", body: {
        email,
        amount: charge.total,
        currency: "GHS",
        reference: paymentReference,
        callback_url: `${returnOrigin(data.origin)}/payment/callback`,
        metadata: { order_id: order.id, order_reference: order.reference, payment_method: "momo_direct", original_amount_pesewas: charge.original, processing_fee_pesewas: charge.fee, total_charged_pesewas: charge.total },
      } });
      const accessCode = String(initialized["access_code"] ?? "");
      const authorizationUrl = String(initialized["authorization_url"] ?? "");
      if (!accessCode || !authorizationUrl) throw new Error("Paystack returned an incomplete checkout");
      await supabaseAdmin.from("payments").update({ paystack_access_code: accessCode, paystack_authorization_url: authorizationUrl, gateway_response: { ...initialized, [CHARGE_KEY]: charge } }).eq("reference", paymentReference);
      return { authorizationUrl, accessCode, reference: paymentReference, orderReference: order.reference };
    } catch (error) {
      // No payment page was ever shown for this attempt, so it is closed. A retry starts a fresh attempt.
      console.error("Order checkout could not be opened", paymentReference, error);
      await supabaseAdmin.from("payments").update({ status: "failed", gateway_response: { message: error instanceof Error ? error.message : "Initialization failed", [CHARGE_KEY]: charge } }).eq("reference", paymentReference).eq("status", "initialized");
      await supabaseAdmin.from("orders").update({ status: "FAILED", payment_status: "failed", failure_reason: "Payment checkout could not be initialized" }).eq("id", order.id).eq("payment_status", "initialized");
      throw new Error("The payment page could not be opened. No payment has been taken — please try again.");
    }
  });

export const initializeWalletFunding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ amountPesewas: z.number().int().min(100).max(10_000_000), idempotencyKey: idempotencySchema, origin: z.string().max(500) }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: profile, error: profileError } = await context.supabase.from("profiles").select("email,account_status").eq("id", context.userId).single();
    if (profileError || profile.account_status !== "active") throw new Error("An active customer profile is required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const keys = retryKeys(data.idempotencyKey);
    const { data: earlier, error: earlierError } = await supabaseAdmin.from("payments").select("reference,idempotency_key,status,amount_pesewas,paystack_access_code,paystack_authorization_url").in("idempotency_key", keys).eq("user_id", context.userId).eq("purpose", "wallet_funding");
    if (earlierError) throw new Error("We could not check your earlier top-up. No payment has been taken — please try again.");
    let reference: string | null = null;
    for (const key of keys) {
      const attempt = earlier?.find((row) => row.idempotency_key === key);
      if (!attempt) continue;
      if (attempt.paystack_authorization_url && attempt.paystack_access_code && attempt.status !== "failed") return { authorizationUrl: attempt.paystack_authorization_url, accessCode: attempt.paystack_access_code, reference: attempt.reference };
      if (attempt.status === "initialized" && attempt.amount_pesewas === data.amountPesewas) { reference = attempt.reference; break; }
    }
    await requireCommerceReady();
    // Wallet top-up: 3% processing fee on top of the requested amount. The wallet is credited the requested amount only.
    const charge = chargeFor("wallet_topup", data.amountPesewas);
    if (!reference) {
      const nextKey = keys.find((key) => !earlier?.some((row) => row.idempotency_key === key));
      if (!nextKey) throw new Error("This top-up could not be started after several attempts. No payment has been taken — please reload the page and try again.");
      reference = `wallet-${crypto.randomUUID()}`;
      const { error } = await supabaseAdmin.from("payments").insert({ reference, user_id: context.userId, customer_email: profile.email, amount_pesewas: charge.original, purpose: "wallet_funding", idempotency_key: nextKey, gateway_response: { [CHARGE_KEY]: charge } });
      if (error) throw new Error(error.code === "23505" ? "This top-up is already being prepared. Please wait a moment — you will not be charged twice." : "Your top-up could not be saved. No payment has been taken — please try again.");
    }
    try {
      const initialized = await paystack("transaction/initialize", { method: "POST", body: {
        email: profile.email,
        amount: charge.total,
        currency: "GHS",
        reference,
        callback_url: `${returnOrigin(data.origin)}/payment/callback`,
        metadata: { purpose: "wallet_funding", user_id: context.userId, payment_method: "wallet_topup", original_amount_pesewas: charge.original, processing_fee_pesewas: charge.fee, total_charged_pesewas: charge.total },
      } });
      const accessCode = String(initialized["access_code"] ?? "");
      const authorizationUrl = String(initialized["authorization_url"] ?? "");
      if (!accessCode || !authorizationUrl) throw new Error("Paystack returned an incomplete checkout");
      await supabaseAdmin.from("payments").update({ paystack_access_code: accessCode, paystack_authorization_url: authorizationUrl, gateway_response: { ...initialized, [CHARGE_KEY]: charge } }).eq("reference", reference);
      return { authorizationUrl, accessCode, reference };
    } catch (error) {
      // No payment page was shown, so this attempt is closed and can never credit the wallet.
      console.error("Wallet top-up checkout could not be opened", reference, error);
      await supabaseAdmin.from("payments").update({ status: "failed", gateway_response: { message: error instanceof Error ? error.message : "Initialization failed", [CHARGE_KEY]: charge } }).eq("reference", reference).eq("status", "initialized");
      throw new Error("The payment page could not be opened. No payment has been taken and your wallet is unchanged — please try again.");
    }
  });

export const purchaseWithWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ bundleId: z.string().uuid(), recipientPhone: phoneSchema, idempotencyKey: idempotencySchema }).parse(data))
  .handler(async ({ data, context }) => {
    await requireCommerceReady();
    return purchaseWithWalletSafely(context.supabase, context.userId, data);
  });

export const verifyPaystackPayment = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ reference: z.string().min(4).max(150) }).parse(data))
  .handler(async ({ data }) => verifyPaymentAndFulfil(data.reference));

export const trackOrder = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ reference: z.string().min(4).max(80), email: z.string().email() }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const columns = "reference,bundle_name,bundle_size,recipient_phone,amount_pesewas,payment_method,payment_status,status,failure_reason,created_at,updated_at";
    const find = () => supabaseAdmin.from("orders").select(`id,provider_checked_at,${columns}`).eq("reference", data.reference.toUpperCase()).eq("customer_email", data.email.toLowerCase()).maybeSingle();
    let { data: found, error } = await find();
    if (error) throw new Error(error.message);
    if (!found) return null;
    // A paid order that is still waiting is moved forward here too, at most once a minute.
    const lastChecked = found.provider_checked_at ? Date.parse(found.provider_checked_at) : 0;
    if (found.payment_status === "success" && ["PENDING", "PROCESSING"].includes(found.status) && Date.now() - lastChecked > 60_000) {
      try { await recoverOrder(found.id); ({ data: found, error } = await find()); } catch (recoveryError) { console.error("Order recovery during tracking failed", recoveryError); }
      if (error) throw new Error(error.message);
      if (!found) return null;
    }
    const { id: _id, provider_checked_at: _checked, ...order } = found;
    return { ...order, recipient_phone: `${order.recipient_phone.slice(0, 4)}•••${order.recipient_phone.slice(-3)}` };
  });
