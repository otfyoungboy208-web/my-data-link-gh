import type { Json } from "@/integrations/supabase/types";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PRODUCTION_ORIGIN } from "./site";
// Payments go straight to the business's own Paystack account.
const PAYSTACK_API_URL = "https://api.paystack.co";
const PUBLISHED_URL = PRODUCTION_ORIGIN;
const APP_HOSTS: string[] = [];

function paystackSecretKey(): string {
  return (process.env["PAYSTACK_SECRET_KEY"] ?? "").trim();
}

/**
 * Paystack signs every webhook with HMAC-SHA512 of the raw body, keyed with the account's secret key.
 * A body that is unsigned, wrongly signed, or received while no key is set is never trusted.
 */
export function isValidPaystackSignature(rawBody: string, signature: string | null): boolean {
  const secretKey = paystackSecretKey();
  if (!secretKey || !signature) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody, "utf8").digest();
  const received = Buffer.from(signature.trim(), "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export class PaystackError extends Error {
  constructor(readonly status: number, readonly code: string | undefined, message: string) {
    super(message);
  }
}

export async function paystack(path: string, init: { method?: string; body?: unknown } = {}) {
  const secretKey = paystackSecretKey();
  if (!secretKey) {
    console.error("Paystack is not configured: PAYSTACK_SECRET_KEY is missing in this environment");
    throw new PaystackError(0, "not_configured", "Paystack is not configured");
  }
  let response: Response;
  try {
    response = await fetch(`${PAYSTACK_API_URL}/${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    const message = `Paystack ${path} did not answer`;
    console.error(message, error instanceof Error ? error.name : "");
    throw new PaystackError(0, "no_response", message);
  }
  const payload = await response.json().catch(() => null) as { status?: boolean; message?: string; code?: string; data?: Record<string, Json | undefined> } | null;
  if (!response.ok || !payload?.status) {
    const message = `Paystack ${path} failed [${response.status}]: ${payload?.message ?? "no response body"}`;
    console.error(message);
    throw new PaystackError(response.status, payload?.code, message);
  }
  return payload.data ?? {};
}

export function returnOrigin(browserOrigin: string): string {
  if (!URL.canParse(browserOrigin)) return PUBLISHED_URL;
  const { protocol, hostname, origin } = new URL(browserOrigin);
  const projectId = process.env["__LOVABLE_PROJECT_ID"] ?? "520a6f94-46fa-40d6-8391-7b17f8500b1e";
  const productionHost = new URL(PUBLISHED_URL).hostname;
  const previewHost = new RegExp(`^id-preview(-[a-z0-9]+)?--${projectId}(\\.[a-z0-9-]+)?\\.lovable\\.app$`);
  const lovablePublishedHost = projectId ? `project--${projectId}.lovable.app` : "";
  // Vercel preview deployments return customers to the same preview they paid from.
  const vercelHosts = [process.env["VERCEL_URL"], process.env["VERCEL_BRANCH_URL"]].filter((host): host is string => Boolean(host));
  const ownHost =
    vercelHosts.includes(hostname) ||
    (projectId !== "" && previewHost.test(hostname)) ||
    hostname === productionHost ||
    hostname === lovablePublishedHost ||
    APP_HOSTS.includes(hostname);
  return protocol === "https:" && ownHost ? origin : PUBLISHED_URL;
}
