// Reads the signed-in user from the request when there is one, for functions guests may also call.
import { getRequest } from "@tanstack/react-start/server";
import { createPublicSupabase } from "./public-supabase.server";

export async function optionalUserId(): Promise<string | null> {
  const header = getRequest()?.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7);
  if (token.split(".").length !== 3) return null;
  try {
    const { data, error } = await createPublicSupabase().auth.getClaims(token);
    if (error || !data?.claims?.sub) return null;
    return data.claims.sub;
  } catch {
    return null;
  }
}
