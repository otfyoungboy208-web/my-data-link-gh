import {isFinalOrder,isConfirmedDelivery,isConfirmedRefund} from './payment-rules';
import type { Json } from "@/integrations/supabase/types";
import type { Database } from "@/integrations/supabase/types";
import { paystack } from "./paystack.server";

type OrderRow = Database["public"]["Tables"]["orders"]["Row"];

export async function refundOrderInternal(order: OrderRow, reason: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (order.status === "REFUNDED") return { refunded: true };
  if (order.payment_method === "wallet") {
    const { error } = await supabaseAdmin.rpc("refund_wallet_order", { p_order_id: order.id, p_reason: reason });
    if (error) throw new Error(error.message);
    return { refunded: true };
  }
  const {data:payment,error:paymentError}=await supabaseAdmin.from('payments').select('reference,status,refund_id,refund_status').eq('order_id',order.id).eq('status','success').maybeSingle();
  if(paymentError)throw new Error(paymentError.message);
  if(!payment)throw new Error('A verified payment is required for refund.');
  try {
    const refund=payment.refund_id?await paystack(`refund/${encodeURIComponent(payment.refund_id)}`):await paystack('refund',{method:'POST',body:{transaction:payment.reference}});
    const refundStatus=String(refund['status']??'pending');
    const refundId=String(refund['id']??payment.refund_id??'');
    await supabaseAdmin.from('payments').update({refund_id:refundId,refund_status:refundStatus,gateway_response:refund}).eq('reference',payment.reference);
    if(isConfirmedRefund(refundStatus)){await supabaseAdmin.from('payments').update({status:'refunded'}).eq('reference',payment.reference);await supabaseAdmin.from('orders').update({status:'REFUNDED',payment_status:'refunded',failure_reason:reason}).eq('id',order.id);return {refunded:true};}
    await supabaseAdmin.from('orders').update({status:'FAILED',failure_reason:`Refund ${refundStatus}: ${reason}`}).eq('id',order.id);
    return {refunded:true,pending:true};
  } catch(error){console.error('Refund could not be confirmed',error);return {refunded:false};}
}

export async function fulfilOrder(orderId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: order, error } = await supabaseAdmin.from("orders").select("*").eq("id", orderId).single();
  if (error) throw new Error(error.message);
  if (isFinalOrder(order.status)) return { configured: true, status: order.status };
  if(order.payment_status!=="success")throw new Error("A verified payment is required for delivery.");
  const [{ data: network }, { data: bundle }] = await Promise.all([
    supabaseAdmin.from("networks").select("slug,name").eq("id", order.network_id).single(),
    supabaseAdmin.from("bundles").select("provider_sku,capacity_mb").eq("id", order.bundle_id).single(),
  ]);
  const baseUrl = process.env["DATA_PROVIDER_API_URL"];
  const apiKey = process.env["DATA_PROVIDER_API_KEY"];
  const requestPayload = {
    reference: order.reference,
    network: network?.slug,
    bundle: bundle?.provider_sku,
    capacity_mb: bundle?.capacity_mb,
    recipient: order.recipient_phone,
  };
  if (!baseUrl || !apiKey || !bundle?.provider_sku) {
    const response = { configured: false, message: "Awaiting data provider configuration. No delivery has been claimed." };
    await supabaseAdmin.from("provider_transactions").upsert({ order_id: order.id, provider_name: "generic", idempotency_key: `order-${order.id}`, request_payload: requestPayload, response_payload: response, status: "pending" }, { onConflict: "idempotency_key" });
    await supabaseAdmin.from("orders").update({ status: "PROCESSING", provider_response: response }).eq("id", order.id);
    return { configured: false, status: "PROCESSING" as const };
  }

  const {data:claimed,error:claimError}=await supabaseAdmin.rpc('claim_order_delivery',{p_order_id:orderId});
  if(claimError)throw new Error(claimError.message);
  if(!claimed)return {configured:true,status:order.status};
  let responsePayload: Record<string, Json | undefined>;
  let httpStatus = 500;
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/purchase`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `order-${order.id}` },
      body: JSON.stringify(requestPayload),
      signal: AbortSignal.timeout(20_000),
    });
    httpStatus = response.status;
    responsePayload = await response.json().catch(() => ({ message: "Provider returned no JSON response" })) as Record<string, Json | undefined>;
    if (!response.ok) responsePayload = { ...responsePayload, success: false, httpStatus };
  } catch (requestError) {
    responsePayload = { success: false, message: requestError instanceof Error ? requestError.message : "Provider request failed" };
  }

  const rawStatus = String(responsePayload["status"] ?? "").toLowerCase();
  const completed = isConfirmedDelivery(rawStatus);
  const failed = ["failed", "failure", "rejected"].includes(rawStatus);
  const providerReference = typeof responsePayload["reference"] === "string" ? responsePayload["reference"] : typeof responsePayload["id"] === "string" ? responsePayload["id"] : null;
  await supabaseAdmin.from("provider_transactions").upsert({
    order_id: order.id,
    provider_name: new URL(baseUrl).hostname,
    provider_reference: providerReference,
    idempotency_key: `order-${order.id}`,
    request_payload: requestPayload,
    response_payload: responsePayload,
    status: completed ? "completed" : failed ? "failed" : "processing",
  }, { onConflict: "idempotency_key" });

  if (completed) {
    await supabaseAdmin.from("orders").update({ status: "COMPLETED", provider_reference: providerReference, provider_response: responsePayload, failure_reason: null }).eq("id", order.id);
    if (order.user_id) await supabaseAdmin.from("notifications").insert({ user_id: order.user_id, title: "Data delivered", message: `${order.bundle_name} for ${order.recipient_phone} has been confirmed by the provider.`, kind: "order" });
    return { configured: true, status: "COMPLETED" as const };
  }
  if (failed) {
    const reason = typeof responsePayload["message"] === "string" ? responsePayload["message"] : "The provider rejected the delivery request";
    await supabaseAdmin.from("orders").update({ status: "FAILED", provider_reference: providerReference, provider_response: responsePayload, failure_reason: reason }).eq("id", order.id);
    const refund = await refundOrderInternal(order, reason);
    return { configured: true, status: "FAILED" as const, refunded: refund.refunded };
  }
  await supabaseAdmin.from("orders").update({ status: "PROCESSING", provider_reference: providerReference, provider_response: responsePayload }).eq("id", order.id);
  return { configured: true, status: "PROCESSING" as const };
}

export async function processProviderUpdate(reference: string, status: string, providerReference: string | null, payload: Record<string, Json | undefined>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: order, error } = await supabaseAdmin.from("orders").select("*").eq("reference", reference).maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) return { received: false };
  if(isFinalOrder(order.status)||order.payment_status!=="success")return {received:true};
  const normalized = status.toLowerCase();
  const completed = isConfirmedDelivery(normalized);
  const failed = ["failed", "failure", "rejected"].includes(normalized);
  await supabaseAdmin.from("provider_transactions").update({ status: completed ? "completed" : failed ? "failed" : "processing", provider_reference: providerReference, response_payload: payload }).eq("order_id", order.id);
  if (completed) {
    await supabaseAdmin.from("orders").update({ status: "COMPLETED", provider_reference: providerReference, provider_response: payload, failure_reason: null }).eq("id", order.id);
    if (order.user_id) await supabaseAdmin.from("notifications").insert({ user_id: order.user_id, title: "Data delivered", message: `${order.bundle_name} delivery is confirmed.`, kind: "order" });
  } else if (failed) {
    const reason = typeof payload["message"] === "string" ? payload["message"] : "Provider reported failed delivery";
    await supabaseAdmin.from("orders").update({ status: "FAILED", provider_reference: providerReference, provider_response: payload, failure_reason: reason }).eq("id", order.id);
    await refundOrderInternal(order, reason);
  } else {
    await supabaseAdmin.from("orders").update({ status: "PROCESSING", provider_reference: providerReference, provider_response: payload }).eq("id", order.id);
  }
  return { received: true };
}
