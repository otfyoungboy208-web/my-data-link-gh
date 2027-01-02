// Which website addresses may create or use an administrator passkey.
// A passkey is bound to the site it was created on; the server only accepts ceremonies from these addresses.
import { PRODUCTION_ORIGIN } from "./site";

export interface PasskeyEnv {
  PASSKEY_ALLOWED_ORIGINS?: string;
  VERCEL_URL?: string;
  VERCEL_BRANCH_URL?: string;
  NODE_ENV?: string;
}

function cleanOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost"))
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function allowedPasskeyOrigins(env: PasskeyEnv): string[] {
  const origins = new Set<string>([PRODUCTION_ORIGIN]);
  for (const raw of (env.PASSKEY_ALLOWED_ORIGINS ?? "").split(",")) {
    const origin = raw.trim() ? cleanOrigin(raw) : null;
    if (origin) origins.add(origin);
  }
  // Vercel's own addresses for the deployment that is serving this request (previews).
  for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL]) {
    const origin = host ? cleanOrigin(`https://${host}`) : null;
    if (origin) origins.add(origin);
  }
  return [...origins];
}

/** Returns the relying party for a request, or null when the request did not come from an allowed address. */
export function relyingPartyFor(
  requestOrigin: string | null,
  env: PasskeyEnv,
): { origin: string; rpId: string } | null {
  if (!requestOrigin) return null;
  const origin = cleanOrigin(requestOrigin);
  if (!origin) return null;
  const local = env.NODE_ENV !== "production" && new URL(origin).hostname === "localhost";
  if (!local && !allowedPasskeyOrigins(env).includes(origin)) return null;
  return { origin, rpId: new URL(origin).hostname };
}

/** Any configured verified second factor must remain enforced for administration. */
export function adminNeedsSecondFactor(
  factors: Array<{ status: string }> | undefined,
  aal: unknown,
): boolean {
  return Boolean(factors?.some((f) => f.status === "verified")) && aal !== "aal2";
}
