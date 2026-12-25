import type { Json } from "@/integrations/supabase/types";
import { PRODUCTION_ORIGIN } from "./site";
const GATEWAY_URL = "https://connector-gateway.lovable.dev/paystack";
const PUBLISHED_URL = PRODUCTION_ORIGIN;
const APP_HOSTS: string[] = [];

export class PaystackError extends Error {
  constructor(readonly status: number, readonly code: string | undefined, message: string) {
    super(message);
  }
}

export async function paystack(path: string, init: { method?: string; body?: unknown } = {}) {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["PAYSTACK_CONNECTION_KEY"];
  if (!apiKey || !connectionKey) throw new Error("Paystack is not configured");
  let response: Response;
  try {
    response = await fetch(`${GATEWAY_URL}/${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "X-Connection-Api-Key": connectionKey,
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
  const ownHost =
    (projectId !== "" && previewHost.test(hostname)) ||
    hostname === productionHost ||
    hostname === lovablePublishedHost ||
    APP_HOSTS.includes(hostname);
  return protocol === "https:" && ownHost ? origin : PUBLISHED_URL;
}
