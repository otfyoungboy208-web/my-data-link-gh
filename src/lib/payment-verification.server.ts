import { isVerifiedPayment } from './payment-rules';
import { paystack } from "./paystack.server";
import { fulfilOrder } from "./provider.server";

export async function verifyPaymentAndFulfil(reference: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: payment, error: paymentError } = await supabaseAdmin.from("payments").select("*").eq("reference", reference).maybeSingle();
  if (paymentError) throw new Error(paymentError.message);
  if (!payment) return { status: "not_found" as const, purpose: null, orderId: null };
  if(payment.status==='refunded')return {status:'refunded' as const,purpose:payment.purpose,orderId:payment.order_id};
  if(payment.status==='success'){if(payment.order_id)await fulfilOrder(payment.order_id);return {status:'success' as const,purpose:payment.purpose,orderId:payment.order_id};}
  const transaction = await paystack(`transaction/verify/${encodeURIComponent(reference)}`);
  const transactionStatus = String(transaction["status"] ?? "");
  const paid = isVerifiedPayment(transaction, payment);
  if (paid) {
    const { data, error } = await supabaseAdmin.rpc("confirm_paystack_payment", { p_reference: reference, p_status: "success", p_gateway_response: transaction });
    if (error) throw new Error(error.message);
    const orderId = payment.order_id;
    if (orderId) await fulfilOrder(orderId);
    return { status: "success" as const, purpose: payment.purpose, orderId, verification: data };
  }
  if (["failed", "cancelled"].includes(transactionStatus)) {
    const { error } = await supabaseAdmin.rpc("confirm_paystack_payment", { p_reference: reference, p_status: transactionStatus, p_gateway_response: transaction });
    if (error) throw new Error(error.message);
    return { status: transactionStatus as "failed" | "cancelled", purpose: payment.purpose, orderId: payment.order_id };
  }
  return { status: "pending" as const, purpose: payment.purpose, orderId: payment.order_id, providerStatus: transactionStatus };
}
