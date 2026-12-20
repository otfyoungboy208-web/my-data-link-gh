import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";
import { processProviderUpdate } from "@/lib/provider.server";

export const Route = createFileRoute("/api/public/provider-webhook")({
  server: { handlers: {
    POST: async ({ request }) => {
      const secret = process.env["DATA_PROVIDER_WEBHOOK_SECRET"];
      if (!secret) return Response.json({ received: false, message: "Provider webhook is not configured" }, { status: 503 });
      const raw = await request.text();
      const signature = request.headers.get("x-provider-signature") ?? "";
      const expected = createHmac("sha256", secret).update(raw).digest("hex");
      const providedBuffer = Buffer.from(signature);
      const expectedBuffer = Buffer.from(expected);
      if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) return new Response("Invalid signature", { status: 401 });
      try {
        const body = z.object({ reference: z.string(), status: z.string(), provider_reference: z.string().optional() }).passthrough().parse(JSON.parse(raw));
        const result = await processProviderUpdate(body.reference, body.status, body.provider_reference ?? null, {reference:body.reference,status:body.status,provider_reference:body.provider_reference??null});
        return Response.json(result);
      } catch (error) {
        console.error("Provider webhook processing failed", error);
        return Response.json({ received: false }, { status: 400 });
      }
    },
  } },
});
