import { getRequest } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { adminNeedsSecondFactor } from "./passkey-rules";
import { requireAdmin } from "./admin.server";
/** New Part 4 admin operations respect configured MFA; a passkey does not bypass it. */
export async function requirePart4Admin(client: SupabaseClient<Database>, userId: string) {
  await requireAdmin(client, userId);
  const { data, error } = await client.auth.getUser();
  if (error || data.user?.id !== userId) throw new Error("Sign in again before continuing.");
  if (data.user.factors?.some((f) => f.status === "verified")) {
    const token = (getRequest()?.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: claims, error: claimsError } = await client.auth.getClaims(token);
    if (claimsError || adminNeedsSecondFactor(data.user.factors, claims?.claims?.aal))
      throw new Error("Complete your configured administrator two-step verification first.");
  }
}
