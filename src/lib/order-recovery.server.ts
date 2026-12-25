import { recoverOrder, refreshPaystackRefund } from "./provider.server";
import { verifyPaymentAndFulfil } from "./payment-verification.server";
import { isConfirmedRefund } from "./payment-rules";

const MINUTE = 60 * 1000;

/**
 * Rechecks money and deliveries that may have been left unfinished. Every step re-reads the real state from
 * Paystack or the data provider and goes through the same locked database functions as a normal checkout,
 * so running this twice, or at the same time as a customer action, cannot credit, charge or deliver twice.
 */
export async function recoverEligibleOrders(options: { budgetMs?: number } = {}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const deadline = Date.now() + (options.budgetMs ?? 40_000);
  const summary = { paymentsChecked: 0, paymentsConfirmed: 0, ordersChecked: 0, ordersCompleted: 0, ordersRetried: 0, ordersNeedingReview: 0, refundsChecked: 0, errors: 0, stoppedEarly: false };
  const outOfTime = () => { if (Date.now() < deadline) return false; summary.stoppedEarly = true; return true; };

  // 1. Customers who paid on Paystack but never came back to the site (and whose webhook did not arrive).
  const { data: payments, error: paymentsError } = await supabaseAdmin.from("payments").select("reference")
    .eq("status", "initialized").not("paystack_authorization_url", "is", null)
    .lt("created_at", new Date(Date.now() - 3 * MINUTE).toISOString())
    .gt("created_at", new Date(Date.now() - 48 * 60 * MINUTE).toISOString())
    .order("created_at", { ascending: true }).limit(15);
  if (paymentsError) summary.errors++;
  for (const payment of payments ?? []) {
    if (outOfTime()) break;
    try { summary.paymentsChecked++; const result = await verifyPaymentAndFulfil(payment.reference); if (result.status === "success") summary.paymentsConfirmed++; }
    catch (error) { summary.errors++; console.error("Payment recheck failed", payment.reference, error); }
  }

  // 2. Paid orders that are not delivered yet.
  const { data: orders, error: ordersError } = await supabaseAdmin.from("orders").select("id")
    .eq("payment_status", "success").in("status", ["PENDING", "PROCESSING"])
    .order("updated_at", { ascending: true }).limit(25);
  if (ordersError) summary.errors++;
  for (const order of orders ?? []) {
    if (outOfTime()) break;
    try {
      summary.ordersChecked++;
      const result = await recoverOrder(order.id);
      if (result.status === "COMPLETED") summary.ordersCompleted++;
      if ("retryScheduled" in result && result.retryScheduled) summary.ordersRetried++;
      if ("confirmationRequired" in result && result.confirmationRequired) summary.ordersNeedingReview++;
    } catch (error) { summary.errors++; console.error("Order recheck failed", order.id, error); }
  }

  // 3. Paystack refunds that were started but not yet confirmed as returned.
  const { data: refunds, error: refundsError } = await supabaseAdmin.from("payments").select("reference,refund_status")
    .eq("status", "success").not("refund_id", "is", null).order("updated_at", { ascending: true }).limit(15);
  if (refundsError) summary.errors++;
  for (const refund of refunds ?? []) {
    if (outOfTime()) break;
    if (isConfirmedRefund(refund.refund_status ?? "")) continue;
    try { summary.refundsChecked++; await refreshPaystackRefund(refund.reference); }
    catch (error) { summary.errors++; console.error("Refund recheck failed", refund.reference, error); }
  }
  return summary;
}
