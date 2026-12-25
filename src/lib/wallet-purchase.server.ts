import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { assertProviderCanDeliver } from "./provider-availability.server";
import { fulfilOrder } from "./provider.server";

/**
 * Wallet purchase in a fixed order: (1) a repeated submission returns the existing order, (2) the provider must
 * confirm it can deliver, (3) only then the existing locked database function debits the wallet and writes the
 * order and payment together, (4) delivery starts. `supabase` is the signed-in customer's own client.
 */
export async function purchaseWithWalletSafely(supabase: SupabaseClient<Database>, userId: string, data: { bundleId: string; recipientPhone: string; idempotencyKey: string }) {
  const { data: existing, error: existingError } = await supabase.from("orders").select("id,reference").eq("idempotency_key", data.idempotencyKey).eq("user_id", userId).maybeSingle();
  if (existingError) throw new Error("We could not check your earlier order. Your wallet has not been charged — please try again.");
  if (existing) return { orderId: existing.id, reference: existing.reference, fulfilment: await deliverAfterDebit(existing.id) };
  const { data: bundle, error: bundleError } = await supabase.from("bundles").select("id,network_id,capacity_mb").eq("id", data.bundleId).eq("active", true).maybeSingle();
  if (bundleError || !bundle) throw new Error("This bundle is no longer available. Your wallet has not been charged.");
  const { data: network } = await supabase.from("networks").select("slug,active").eq("id", bundle.network_id).maybeSingle();
  if (!network?.active) throw new Error("This network is unavailable. Your wallet has not been charged.");
  await assertProviderCanDeliver({ networkSlug: network.slug, capacityMb: bundle.capacity_mb, recipientPhone: data.recipientPhone });
  const reference = `MDL-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const { data: orderId, error } = await supabase.rpc("create_wallet_order", { p_bundle_id: data.bundleId, p_recipient_phone: data.recipientPhone, p_reference: reference, p_idempotency_key: data.idempotencyKey });
  if (error) throw new Error(error.message);
  return { orderId, reference, fulfilment: await deliverAfterDebit(orderId) };
}

/** After a wallet debit the order always exists; a delivery problem is recovered or refunded later, never lost. */
async function deliverAfterDebit(orderId: string) {
  try { return await fulfilOrder(orderId); } catch (error) {
    console.error("Wallet order saved; delivery will be retried by recovery", orderId, error);
    return { status: "PROCESSING" as const, retryScheduled: true };
  }
}
