import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { verifyPaymentAndFulfil } from "@/lib/payment-verification.server";

export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: { handlers: {
    POST: async ({ request }) => {
      try {
        const body = z.object({ event: z.string(), data: z.object({ reference: z.string() }).passthrough() }).passthrough().parse(await request.json());
        if (body.event === "charge.success") await verifyPaymentAndFulfil(body.data.reference);
        return new Response("ok", { status: 200 });
      } catch (error) {
        console.error("Paystack webhook processing failed", error);
        return new Response("ok", { status: 200 });
      }
    },
  } },
});
