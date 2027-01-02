// Use the existing Supabase Auth service's native passkey APIs. It stores the public keys,
// verifies the WebAuthn challenges, relying party, origin and counters, and issues normal sessions.
// No service-role sign-in links or second authentication system are used.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePart4Admin } from "./part4-auth.server";
import { audit } from "./admin.server";
import { relyingPartyFor } from "./passkey-rules";

interface NativePasskey {
  id: string;
  friendly_name?: string | null;
  created_at: string;
  last_used_at?: string | null;
  credential_backed_up?: boolean;
}
async function nativePasskeys(path: string, method: string, body?: unknown) {
  const request = getRequest();
  const token = request?.headers.get("authorization");
  if (!token?.startsWith("Bearer ")) throw new Error("Sign in before managing passkeys.");
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const url = process.env["SUPABASE_URL"];
  if (!key || !url) throw new Error("The sign-in service is not configured.");
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: token,
    "Content-Type": "application/json",
  };
  const origin = request.headers.get("origin");
  if (origin) headers["Origin"] = origin;
  const result = await fetch(`${url.replace(/\/$/, "")}/auth/v1/passkeys${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!result.ok) {
    if (result.status === 404 || result.status === 501)
      throw new Error(
        "Native passkeys are not available on the existing sign-in service yet. Your password sign-in is unchanged.",
      );
    const text = await result.text();
    let message = "The passkey request could not be completed.";
    try {
      const e = JSON.parse(text);
      message = e.msg || e.message || e.error_description || message;
    } catch {
      /* Keep a safe, non-sensitive message for non-JSON errors. */
    }
    throw new Error(message);
  }
  const text = await result.text();
  return text ? JSON.parse(text) : null;
}
export const listPasskeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    try {
      const rows = (await nativePasskeys("", "GET")) as NativePasskey[];
      return {
        ready: true as const,
        passkeys: (rows ?? []).map((p) => ({
          id: p.id,
          name: p.friendly_name || "Passkey",
          synced: p.credential_backed_up ?? false,
          site: "Your configured passkey site",
          createdAt: p.created_at,
          lastUsedAt: p.last_used_at ?? null,
        })),
      };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Native passkeys are not available"))
        return { ready: false as const, passkeys: [] };
      throw error;
    }
  });
export const beginPasskeyRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const rp = relyingPartyFor(getRequest().headers.get("origin"), process.env);
    if (!rp) throw new Error("Passkeys cannot be registered from this website address.");
    const result = (await nativePasskeys("/registration/options", "POST", {})) as {
      challenge_id: string;
      options: PublicKeyCredentialCreationOptionsJSON;
    };
    if (result.options.rp.id !== rp.rpId)
      throw new Error(
        "The sign-in service passkey domain does not match this website address. Check its relying-party configuration.",
      );
    return { challengeId: result.challenge_id, options: result.options };
  });
export const finishPasskeyRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        challengeId: z.string().min(1).max(200),
        name: z.string().trim().min(1).max(80),
        response: z
          .object({
            id: z.string(),
            rawId: z.string(),
            type: z.literal("public-key"),
            response: z.record(z.string(), z.unknown()),
          })
          .passthrough(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const registered = await nativePasskeys("/registration/verify", "POST", {
      challenge_id: data.challengeId,
      credential: data.response as unknown as RegistrationResponseJSON,
    });
    // The provider owns and validates the credential. Rename only that credential on the same user's session.
    const id = registered?.id ?? registered?.passkey?.id;
    if (id)
      await nativePasskeys(`/${encodeURIComponent(id)}`, "PATCH", { friendly_name: data.name });
    await audit(context.userId, "admin.passkey.register", "passkey", id ?? data.response.id, {
      name: data.name,
    });
    return { ok: true };
  });
export const removePasskey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const rows = (await nativePasskeys("", "GET")) as NativePasskey[];
    if (!rows.some((p) => p.id === data.id))
      throw new Error("This passkey was not found on your account.");
    await nativePasskeys(`/${encodeURIComponent(data.id)}`, "DELETE");
    await audit(context.userId, "admin.passkey.remove", "passkey", data.id);
    return { ok: true };
  });
