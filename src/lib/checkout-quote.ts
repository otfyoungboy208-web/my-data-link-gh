import { chargeFor } from "./processing-fee";

export type PaymentMethod = "wallet" | "momo";

/** Processing fee added on top of the catalogue price, in pesewas: 3% for MoMo Direct, none for the wallet. */
export function processingChargePesewas(method: PaymentMethod, pricePesewas: number): number {
  return chargeFor(method, pricePesewas).fee;
}

/** What the customer is shown before paying. The server works out the same figures from the same rules. */
export function checkoutQuote(method: PaymentMethod, pricePesewas: number) {
  const charge = chargeFor(method, pricePesewas);
  return { price: charge.original, charge: charge.fee, total: charge.total };
}

/** A wallet can pay only when its balance covers the whole total. */
export function walletCovers(balancePesewas: number, totalPesewas: number) {
  return balancePesewas >= totalPesewas;
}
