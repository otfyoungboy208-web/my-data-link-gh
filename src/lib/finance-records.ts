import {
  dayOf,
  providerGhsToPesewas,
  type FinanceEntry,
  type FinanceFacts,
  type PaymentFact,
  type OrderFact,
  type Source,
} from "./finance";
export type RecordRow = Record<string, unknown>;
export function record(value: unknown): RecordRow {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordRow)
    : {};
}
export function integer(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function timestamp(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
}
export interface PaymentSnapshot {
  reference: string;
  amount: number;
  currency: string;
  status: string;
  paidAt: string | null;
  fees: number | null;
  refundAmount: number;
  refundAt: string | null;
  refundStatus: string | null;
  checkedAt: string;
}
/** Only an exact reference/amount/currency match can be attached to an existing app payment. */
export function transactionSnapshot(
  transaction: unknown,
  payment: RecordRow,
  refund: unknown,
  now: string,
): PaymentSnapshot {
  const t = record(transaction);
  if (
    t["reference"] !== payment["reference"] ||
    t["currency"] !== "GHS" ||
    integer(t["amount"]) !== payment["amount_pesewas"]
  )
    throw new Error("Paystack reference, amount or currency does not match the app payment.");
  if (!["success", "refunded", "reversed"].includes(String(t["status"])))
    throw new Error(
      "Paystack does not confirm an originally successful payment; review this reference before using it as financial evidence.",
    );
  const r = record(refund);
  const rt = record(r["transaction"]);
  const matchesRefund =
    rt["reference"] === payment["reference"] && (!r["currency"] || r["currency"] === "GHS");
  if (refund !== null && refund !== undefined && !matchesRefund)
    throw new Error("Paystack refund does not match the app payment.");
  const confirmed = matchesRefund && ["processed", "refunded"].includes(String(r["status"]));
  const refundAmount = confirmed ? integer(r["amount"]) : null;
  if (confirmed && refundAmount === null)
    throw new Error("Paystack returned no usable refund amount.");
  if (refundAmount !== null && refundAmount > Number(payment["amount_pesewas"]))
    throw new Error("Refund amount exceeds the payment.");
  return {
    reference: String(t["reference"]),
    amount: Number(t["amount"]),
    currency: "GHS",
    status: String(t["status"]),
    paidAt: timestamp(t["paid_at"] ?? t["paidAt"]),
    fees: integer(t["fees"]),
    refundAmount: refundAmount ?? 0,
    refundAt: confirmed ? timestamp(r["refunded_at"] ?? r["processed_at"]) : null,
    refundStatus: matchesRefund ? String(r["status"]) : null,
    checkedAt: now,
  };
}
/** A response's explicit price is evidence of a charged order, never a current catalogue price or a balance difference. */
export function recordedSupplierCost(value: unknown): number | null {
  const outer = record(value);
  const response = record(outer["response"]);
  const d = record(Object.keys(response).length ? response["data"] : outer["data"]);
  return providerGhsToPesewas(d["price"]);
}
export function normalizeFacts(
  payments: RecordRow[],
  orders: RecordRow[],
  walletTransactions: RecordRow[],
  providerTransactions: RecordRow[],
  entries: FinanceEntry[],
  snapshots: PaymentSnapshot[],
): FinanceFacts {
  const latest = new Map<string, PaymentSnapshot>();
  for (const s of snapshots) {
    const previous = latest.get(s.reference);
    if (!previous || s.checkedAt > previous.checkedAt) latest.set(s.reference, s);
  }
  const orderById = new Map(orders.map((o) => [o["id"], o]));
  const facts: PaymentFact[] = payments
    .filter((p) => p["currency"] === "GHS")
    .map((p) => {
      const gateway = record(p["gateway_response"]);
      const snapshot = latest.get(String(p["reference"]));
      const validSnapshot =
        snapshot?.amount === p["amount_pesewas"] && snapshot?.currency === "GHS" ? snapshot : null;
      const verified =
        gateway["reference"] === p["reference"] &&
        gateway["amount"] === p["amount_pesewas"] &&
        gateway["currency"] === "GHS" &&
        gateway["status"] === "success";
      const fee = validSnapshot?.fees ?? (verified ? integer(gateway["fees"]) : null);
      const refund = record(gateway);
      const storedRefund =
        ["processed", "refunded"].includes(String(refund["status"])) &&
        integer(refund["amount"]) !== null;
      const localRefund = p["status"] === "refunded";
      if (integer(p["amount_pesewas"]) === null || Number(p["amount_pesewas"]) <= 0)
        throw new Error("A payment has an invalid amount.");
      const refundAmount =
        validSnapshot?.refundAmount ||
        (localRefund
          ? storedRefund
            ? Math.min(integer(refund["amount"])!, Number(p["amount_pesewas"]))
            : 0
          : 0);
      const verifiedRefundDate = validSnapshot?.refundAt ?? null;
      const refundAt =
        refundAmount > 0
          ? (verifiedRefundDate ??
            timestamp(refund["refunded_at"] ?? refund["processed_at"]) ??
            timestamp(p["updated_at"]))
          : null;
      const paidAt =
        validSnapshot?.paidAt ??
        timestamp(gateway["paid_at"] ?? gateway["paidAt"]) ??
        timestamp(record(gateway["transaction"])["paid_at"]) ??
        timestamp(p["verified_at"]) ??
        timestamp(p["created_at"]);
      if (!paidAt)
        throw new Error("A payment has no usable date. Financial totals cannot be calculated.");
      return {
        reference: String(p["reference"]),
        orderReference: p["order_id"]
          ? String(orderById.get(p["order_id"])?.["reference"] ?? "")
          : null,
        amountPesewas: Number(p["amount_pesewas"]),
        purpose: String(p["purpose"]),
        status: String(p["status"]),
        paidAt,
        feePesewas: fee,
        feeSource:
          fee === null
            ? null
            : validSnapshot?.fees !== null && validSnapshot
              ? "paystack_api"
              : "stored_verification",
        refundedPesewas: refundAmount,
        refundedAt: refundAt,
        refundSource:
          refundAmount === 0 ? null : verifiedRefundDate ? "paystack_api" : "app_records",
        refundPending:
          !localRefund &&
          (Boolean(p["refund_id"]) || validSnapshot?.status === "reversed") &&
          !["processed", "refunded"].includes(
            String(validSnapshot?.refundStatus ?? p["refund_status"]),
          ),
        refundDateKnown: verifiedRefundDate !== null,
        refundAmountMissing: localRefund && !storedRefund && !validSnapshot?.refundAmount,
      };
    });
  const orderFacts: OrderFact[] = [];
  for (const o of orders) {
    if (o["currency"] !== "GHS" || !["success", "refunded"].includes(String(o["payment_status"])))
      continue;
    const p = facts.find(
      (p) =>
        p.orderReference === o["reference"] &&
        ["success", "refunded", "reversed"].includes(p.status),
    );
    const wallet = o["payment_method"] === "wallet";
    if (integer(o["amount_pesewas"]) === null || Number(o["amount_pesewas"]) <= 0)
      throw new Error("An order has an invalid amount.");
    if (!wallet && !p) continue;
    const debit = walletTransactions.find(
      (t) =>
        t["kind"] === "debit" && t["reference"] === o["reference"] && t["status"] === "completed",
    );
    const reversal = walletTransactions.find(
      (t) =>
        t["kind"] === "refund" &&
        t["reference"] === "REFUND-" + o["reference"] &&
        t["status"] === "completed",
    );
    const provider = providerTransactions.find((t) => t["order_id"] === o["id"]);
    const cost =
      recordedSupplierCost(provider?.["response_payload"]) ??
      recordedSupplierCost(o["provider_response"]);
    const date = p?.paidAt ?? timestamp(debit?.["created_at"]) ?? timestamp(o["created_at"]);
    if (!date) throw new Error("An order has no usable date.");
    orderFacts.push({
      reference: String(o["reference"]),
      amountPesewas: Number(o["amount_pesewas"]),
      status: String(o["status"]),
      paymentMethod: String(o["payment_method"]),
      paidAt: date,
      refundedPesewas: wallet
        ? (integer(reversal?.["amount_pesewas"]) ??
          (o["status"] === "REFUNDED" ? Number(o["amount_pesewas"]) : 0))
        : (p?.refundedPesewas ?? 0),
      refundedAt: wallet
        ? (timestamp(reversal?.["created_at"]) ??
          (o["status"] === "REFUNDED" ? timestamp(o["updated_at"]) : null))
        : (p?.refundedAt ?? null),
      supplierCostPesewas: cost,
      costSource: cost === null ? null : "datamart_api",
    });
  }
  for (const p of facts) {
    const manual = entries.find((e) => e.kind === "paystack_fee" && e.reference === p.reference);
    if (p.feePesewas === null && manual) {
      p.feePesewas = manual.amountPesewas;
      p.feeSource = manual.source;
    }
  }
  for (const o of orderFacts) {
    const manual = entries.find(
      (e) => e.kind === "supplier_purchase" && e.reference === o.reference,
    );
    if (o.supplierCostPesewas === null && manual) {
      o.supplierCostPesewas = manual.amountPesewas;
      o.costSource = manual.source;
    }
  }
  return { payments: facts, orders: orderFacts, entries };
}
