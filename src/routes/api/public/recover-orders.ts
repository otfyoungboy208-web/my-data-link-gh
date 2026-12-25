import { createFileRoute } from "@tanstack/react-router";
import { createHash, timingSafeEqual } from "node:crypto";
import { recoverEligibleOrders } from "@/lib/order-recovery.server";

// Called by a scheduler (Vercel Cron sends "Authorization: Bearer <CRON_SECRET>" automatically).
// Without the matching secret nothing runs and nothing about orders is revealed.
function authorised(request: Request) {
  const secret = process.env["CRON_SECRET"];
  if (!secret) return new Response("Recovery is not configured", { status: 503 });
  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  if (!token || !timingSafeEqual(digest(token), digest(secret))) return new Response("Unauthorized", { status: 401 });
  return null;
}

async function run(request: Request) {
  const denied = authorised(request);
  if (denied) return denied;
  try {
    return Response.json(await recoverEligibleOrders());
  } catch (error) {
    console.error("Order recovery run failed", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/recover-orders")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
