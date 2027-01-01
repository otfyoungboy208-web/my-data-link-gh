import { isVerifiedPayment } from './payment-rules';
import { keepCharge } from './processing-fee';
import type { Json } from '@/integrations/supabase/types';
import { paystack } from "./paystack.server";
import { fulfilOrder } from "./provider.server";

/** A verified payment stays verified even if delivery cannot start right now; recovery picks the order up again. */
async function deliverSafely(orderId: string) {
  try { await fulfilOrder(orderId); } catch (error) { console.error('Payment verified; delivery will be retried by recovery', orderId, error); }
}

export async function verifyPaymentAndFulfil(reference: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: payment, error: paymentError } = await supabaseAdmin.from("payments").select("*").eq("reference", reference).maybeSingle();
  if (paymentError) throw new Error(paymentError.message);
  if (!payment) return { status: "not_found" as const, purpose: null, orderId: null };
  if(payment.status==='refunded')return {status:'refunded' as const,purpose:payment.purpose,orderId:payment.order_id};
  if(payment.status==='success'){if(payment.order_id)await deliverSafely(payment.order_id);return {status:'success' as const,purpose:payment.purpose,orderId:payment.order_id};}
  const transaction = await paystack(`transaction/verify/${encodeURIComponent(reference)}`);
  const transactionStatus = String(transaction["status"] ?? "");
  const paid = isVerifiedPayment(transaction, payment);
  if (paid) {
    const { error } = await supabaseAdmin.rpc("confirm_paystack_payment", { p_reference: reference, p_status: "success", p_gateway_response: keepCharge(transaction, payment.gateway_response) as Json });
    if (error) throw new Error(error.message);
    const orderId = payment.order_id;
    if (orderId) await deliverSafely(orderId);
    return { status: "success" as const, purpose: payment.purpose, orderId };
  }
  if (["failed", "cancelled"].includes(transactionStatus)) {
    const { error } = await supabaseAdmin.rpc("confirm_paystack_payment", { p_reference: reference, p_status: transactionStatus, p_gateway_response: keepCharge(transaction, payment.gateway_response) as Json });
    if (error) throw new Error(error.message);
    return { status: transactionStatus as "failed" | "cancelled", purpose: payment.purpose, orderId: payment.order_id };
  }
  return { status: "pending" as const, purpose: payment.purpose, orderId: payment.order_id, providerStatus: transactionStatus };
}
