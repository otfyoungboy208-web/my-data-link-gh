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
  const { data: payment, error: paymentError } = await supabaseAdmin.from("payments").select("reference,status").eq("order_id", order.id).eq("status", "success").maybeSingle();
  if (paymentError) throw new Error(paymentError.message);
  if (!payment) {
    await supabaseAdmin.from("orders").update({ status: "REFUNDED", payment_status: "refunded", failure_reason: reason }).eq("id", order.id);
    return { refunded: true };
  }
  try {
    const refund = await paystack("refund", { method: "POST", body: { transaction: payment.reference } });
    await supabaseAdmin.from("payments").update({ status: "refunded", gateway_response: refund }).eq("reference", payment.reference);
    await supabaseAdmin.from("orders").update({ status: "REFUNDED", payment_status: "refunded", failure_reason: reason }).eq("id", order.id);
    if (order.user_id) await supabaseAdmin.from("notifications").insert({ user_id: order.user_id, title: "Order refunded", message: `The Paystack refund for ${order.reference} has been initiated.`, kind: "payment" });
    return { refunded: true };
  } catch (error) {
    console.error("Paystack refund could not be initiated", error);
    return { refunded: false };
  }
}

export async function fulfilOrder(orderId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: order, error } = await supabaseAdmin.from("orders").select("*").eq("id", orderId).single();
  if (error) throw new Error(error.message);
  if (["COMPLETED", "REFUNDED"].includes(order.status)) return { configured: true, status: order.status };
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
  const completed = responsePayload["success"] === true || ["success", "completed", "complete"].includes(rawStatus);
  const failed = responsePayload["success"] === false || ["failed", "failure", "rejected"].includes(rawStatus) || httpStatus >= 400;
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
  const normalized = status.toLowerCase();
  const completed = ["success", "completed", "complete"].includes(normalized);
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
