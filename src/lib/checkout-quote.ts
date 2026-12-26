export type PaymentMethod = "wallet" | "momo";

/**
 * Processing charge added on top of the catalogue price, in pesewas.
 * No charge is configured for either payment method: customers pay the catalogue price, which is the amount
 * the server sends to the payment gateway and debits from the wallet. Change it here and on the server together.
 */
export function processingChargePesewas(_method: PaymentMethod, _pricePesewas: number): number {
  return 0;
}

/** What the customer is shown before paying. The server always charges the catalogue price itself. */
export function checkoutQuote(method: PaymentMethod, pricePesewas: number) {
  const charge = processingChargePesewas(method, pricePesewas);
  return { price: pricePesewas, charge, total: pricePesewas + charge };
}

/** A wallet can pay only when its balance covers the whole total. */
export function walletCovers(balancePesewas: number, totalPesewas: number) {
  return balancePesewas >= totalPesewas;
}
