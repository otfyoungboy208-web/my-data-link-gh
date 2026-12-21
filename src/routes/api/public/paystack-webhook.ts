import {refreshPaystackRefund} from '@/lib/provider.server';
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { verifyPaymentAndFulfil } from "@/lib/payment-verification.server";

export const Route = createFileRoute("/api/public/paystack-webhook")({
  server: { handlers: {
    POST: async ({ request }) => {
      try {
        const body = z.object({ event: z.string(), data: z.object({ reference: z.string().optional(), transaction: z.object({reference:z.string()}).optional() }).passthrough() }).passthrough().parse(await request.json());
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
