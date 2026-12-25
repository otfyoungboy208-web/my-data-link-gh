import {refreshPaystackRefund} from '@/lib/provider.server';
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { verifyPaymentAndFulfil } from "@/lib/payment-verification.server";
import { isValidPaystackSignature } from "@/lib/paystack.server";

export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: { handlers: {
    POST: async ({ request }) => {
      // The signature is checked against the exact bytes Paystack sent, before anything is read from them.
      const rawBody = await request.text();
      if (!isValidPaystackSignature(rawBody, request.headers.get("x-paystack-signature"))) {
        return new Response("invalid signature", { status: 401 });
      }
      let payload: unknown;
      try { payload = JSON.parse(rawBody); } catch { return new Response("ok", { status: 200 }); }
      const parsed = z.object({ event: z.string(), data: z.object({ reference: z.string().optional(), transaction: z.object({reference:z.string()}).optional() }).passthrough() }).passthrough().safeParse(payload);
      // A signed event this app does not handle is acknowledged so Paystack stops retrying it.
      if (!parsed.success) return new Response("ok", { status: 200 });
      const body = parsed.data;
      try {
        const reference=body.data.reference??body.data.transaction?.reference;
        if (body.event === "charge.success"&&reference) await verifyPaymentAndFulfil(reference);
        if(body.event==='refund.processed'&&reference)await refreshPaystackRefund(reference);
        return new Response("ok", { status: 200 });
      } catch (error) {
        console.error("Paystack webhook processing failed", error);
        return new Response("retry", { status: 503 });
      }
    },
  } },
});
