import { z } from "zod";

/**
 * Processing fees, in basis points of the original amount. These are the owner's confirmed rules:
 * MoMo Direct bundle purchase 3%, wallet top-up 3%, MyDataLinkGH Wallet purchase 0%.
 * The browser and the server both read this one file, so the total a customer is shown is the total charged.
 */
export type ChargeMethod = "momo" | "wallet_topup" | "wallet";
export const PROCESSING_FEE_BPS: Record<ChargeMethod, number> = { momo: 300, wallet_topup: 300, wallet: 0 };

export type Charge = {
  method: ChargeMethod;
  /** Bundle price or requested top-up, in pesewas. This is what the order or the wallet credit is worth. */
  original: number;
  /** Processing fee in pesewas, rounded to the nearest pesewa. */
  fee: number;
  /** What the customer pays: original + fee. */
  total: number;
  rateBps: number;
};

export function processingFeePesewas(method: ChargeMethod, originalPesewas: number): number {
  return Math.round((originalPesewas * PROCESSING_FEE_BPS[method]) / 10_000);
}

export function chargeFor(method: ChargeMethod, originalPesewas: number): Charge {
  const fee = processingFeePesewas(method, originalPesewas);
  return { method, original: originalPesewas, fee, total: originalPesewas + fee, rateBps: PROCESSING_FEE_BPS[method] };
}

export function feePercentLabel(method: ChargeMethod): string {
  return `${PROCESSING_FEE_BPS[method] / 100}%`;
}

/** Where the fee breakdown is kept on a payment record, next to whatever Paystack answered. */
export const CHARGE_KEY = "mdl_charge";
const amount = z.number().int().nonnegative();
const chargeSchema = z.object({ method: z.enum(["momo", "wallet_topup", "wallet"]), original: amount, fee: amount, total: amount, rateBps: amount })
  .refine((charge) => charge.total === charge.original + charge.fee);

/** The breakdown saved on a payment record, or null for payments made before fees existed. */
export function readCharge(gatewayResponse: unknown): Charge | null {
  if (!gatewayResponse || typeof gatewayResponse !== "object" || Array.isArray(gatewayResponse)) return null;
  const parsed = chargeSchema.safeParse((gatewayResponse as Record<string, unknown>)[CHARGE_KEY]);
  return parsed.success ? parsed.data : null;
}

/**
 * The exact amount Paystack must report before a payment counts as paid. Payments from before fees existed
 * carry no breakdown and are still expected to match their original amount.
 */
export function expectedTotalPesewas(payment: { amount_pesewas: number; gateway_response?: unknown }): number {
  const charge = readCharge(payment.gateway_response);
  return charge && charge.original === payment.amount_pesewas ? charge.total : payment.amount_pesewas;
}

/** Original amount, fee and total for any payment record, old or new. */
export function paymentBreakdown(payment: { amount_pesewas: number; gateway_response?: unknown }) {
  const total = expectedTotalPesewas(payment);
  return { original: payment.amount_pesewas, fee: total - payment.amount_pesewas, total };
}

/** Keeps the fee breakdown when a payment record's gateway answer is replaced. */
export function keepCharge<T extends Record<string, unknown>>(next: T, previous: unknown): T {
  const charge = readCharge(previous);
  return charge ? { ...next, [CHARGE_KEY]: charge } : next;
}
