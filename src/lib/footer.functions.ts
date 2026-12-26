import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin, audit } from "./admin.server";
import {
  FOOTER_SETTINGS_KEY,
  defaultFooterSettings,
  footerSettingsSchema,
  parseFooterSettings,
} from "./footer-settings";

/**
 * Public footer details. Website settings are readable by administrators only, so the server reads the one
 * footer record with the privileged client and returns just its validated, public fields.
 */
export const getFooterSettings = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("website_settings")
      .select("value")
      .eq("key", FOOTER_SETTINGS_KEY)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return parseFooterSettings(data?.value);
  } catch (error) {
    console.error(
      "Footer settings unavailable; showing defaults",
      error instanceof Error ? error.message : error,
    );
    return defaultFooterSettings;
  }
});

export const saveFooterSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => footerSettingsSchema.parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("website_settings")
      .upsert({ key: FOOTER_SETTINGS_KEY, value: data, description: "Footer and contact details" });
    if (error) throw new Error(error.message);
    await audit(context.userId, "admin.footer", "setting", FOOTER_SETTINGS_KEY);
    return { ok: true };
  });
