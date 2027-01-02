// Part 4 tables (advertisements, passkeys, chat columns) are not in the generated database types yet,
// so the server reads them through this loosely typed view of the same privileged client.
import type { SupabaseClient } from "@supabase/supabase-js";

export async function part4Admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/** True when the database has not received the Part 4 change yet (missing table, column or function). */
export function isMissingSchema(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return ["42P01", "42703", "42883", "PGRST204", "PGRST205", "PGRST202"].includes(error.code ?? "");
}
