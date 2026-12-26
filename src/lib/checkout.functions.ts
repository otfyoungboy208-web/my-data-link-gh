import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin, audit } from "./admin.server";
import { DELIVERY_NOTICES_KEY, defaultDeliveryNotices, deliveryNoticesSchema, parseDeliveryNotices } from "./delivery-notices";
import { readDeliveryTracker } from "./delivery-tracker.server";

/** Delivery notices the owner approved for the payment confirmation. Read on the server: settings are admin-only. */
export const getDeliveryNotices = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("website_settings").select("value").eq("key", DELIVERY_NOTICES_KEY).maybeSingle();
    if (error) throw new Error(error.message);
    return parseDeliveryNotices(data?.value);
  } catch (error) {
    console.error("Delivery notices unavailable; showing defaults", error instanceof Error ? error.message : error);
    return defaultDeliveryNotices;
  }
});

export const saveDeliveryNotices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => deliveryNoticesSchema.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("website_settings").upsert({ key: DELIVERY_NOTICES_KEY, value: data, description: "Delivery notices shown before payment" });
    if (error) throw new Error(error.message);
    await audit(context.userId, "admin.delivery_notices", "setting", DELIVERY_NOTICES_KEY);
    return { ok: true };
  });

/** The provider's general delivery tracker. The provider key never leaves the server. */
export const getDeliveryTracker = createServerFn({ method: "GET" }).handler(async () => readDeliveryTracker());

/** The signed-in customer's own wallet balance, for the payment method choice. */
export const getWalletBalance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("wallets").select("balance_pesewas").eq("user_id", context.userId).maybeSingle();
    if (error) throw new Error("Your wallet balance could not be loaded.");
    return { balancePesewas: data?.balance_pesewas ?? 0 };
  });
