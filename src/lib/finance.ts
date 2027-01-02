/** Financial calculations only. All money is integer pesewas; Accra calendar days are UTC. */
export type Granularity = "day" | "week" | "month";
export type EntryKind =
  "supplier_topup" | "supplier_purchase" | "supplier_credit" | "other_expense" | "paystack_fee";
export type Source =
  "manual" | "csv" | "paystack_api" | "stored_verification" | "datamart_api" | "app_records";
export interface NewEntry {
  kind: EntryKind;
  occurredOn: string;
  amountPesewas: number;
  chargePesewas: number;
  reference: string;
  note: string;
}
export interface FinanceEntry extends NewEntry {
  id: string;
  source: Source;
  recordedAt: string;
}
export interface PaymentFact {
  reference: string;
  orderReference: string | null;
  amountPesewas: number;
  purpose: string;
  status: string;
  paidAt: string;
  feePesewas: number | null;
  feeSource: Source | null;
  refundedPesewas: number;
  refundedAt: string | null;
  refundSource: Source | null;
  refundPending: boolean;
  refundAmountMissing?: boolean;
  refundDateKnown: boolean;
}
export interface OrderFact {
  reference: string;
  amountPesewas: number;
  status: string;
  paymentMethod: string;
  paidAt: string;
  refundedPesewas: number;
  refundedAt: string | null;
  supplierCostPesewas: number | null;
  costSource: Source | null;
}
export interface FinanceFacts {
  payments: PaymentFact[];
  orders: OrderFact[];
  entries: FinanceEntry[];
}
export interface PeriodRow {
  period: string;
  received: number;
  grossSales: number;
  salesRefunds: number;
  netSales: number;
  cashRefunds: number;
  fees: number;
  supplierPurchases: number;
  supplierCredits: number;
  topups: number;
  topupCharges: number;
  otherExpenses: number;
  grossProfit: number | null;
  netProfit: number | null;
  missingFees: number;
  missingCosts: number;
}
export const SOURCE_LABEL: Record<Source, string> = {
  manual: "Manual entry",
  csv: "CSV import",
  paystack_api: "Verified · Paystack",
  stored_verification: "Stored · Paystack verification",
  datamart_api: "Recorded · DataMart response",
  app_records: "App records",
};
export const KIND_LABEL: Record<EntryKind, string> = {
  supplier_topup: "Supplier top-up",
  supplier_purchase: "Supplier purchase / deduction",
  supplier_credit: "Supplier refund / credit",
  other_expense: "Other business expense",
  paystack_fee: "Paystack fee (historical)",
};
export function isDay(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  );
}
export function dayOf(value: string) {
  return new Date(value).toISOString().slice(0, 10);
}
export function addDays(value: string, count: number) {
  const d = new Date(value + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + count);
  return dayOf(d.toISOString());
}
export function weekStart(value: string) {
  return addDays(value, -((new Date(value + "T00:00:00Z").getUTCDay() + 6) % 7));
}
export function monthStart(value: string) {
  return value.slice(0, 7) + "-01";
}
export function rangeError(from: string, to: string) {
  if (!isDay(from) || !isDay(to)) return "Choose valid calendar dates.";
  if (from > to) return "The start date must not be after the end date.";
  if (addDays(from, 731) < to) return "Choose a period of two years or less.";
  return null;
}
export function rangeBounds(from: string, to: string) {
  return { start: from + "T00:00:00.000Z", end: addDays(to, 1) + "T00:00:00.000Z" };
}
export function periodKey(day: string, granularity: Granularity) {
  return granularity === "month" ? day.slice(0, 7) : granularity === "week" ? weekStart(day) : day;
}
export function ghsToPesewas(text: string): number | null {
  const clean = text.trim().replace(/^(?:GH₵|GHS|GHC|₵)\s*/i, "");
  if (!/^(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ""] = clean.replaceAll(",", "").split(".");
  const n = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return n <= 100000000 ? n : null;
}
export function ghsPlain(value: number) {
  return (value / 100).toFixed(2);
}
export function providerGhsToPesewas(value: unknown): number | null {
  if (typeof value === "string") return ghsToPesewas(value);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1000000)
    return null;
  return Math.round(value * 100);
}
function emptyRow(period: string): PeriodRow {
  return {
    period,
    received: 0,
    grossSales: 0,
    salesRefunds: 0,
    netSales: 0,
    cashRefunds: 0,
    fees: 0,
    supplierPurchases: 0,
    supplierCredits: 0,
    topups: 0,
    topupCharges: 0,
    otherExpenses: 0,
    grossProfit: 0,
    netProfit: 0,
    missingFees: 0,
    missingCosts: 0,
  };
}
/** Paid-order basis: wallet deposits are not sales. Refunds reduce sales on their refund date, not twice. Top-ups are prepaid cash transfers, not cost of sales. */
export function buildReport(
  facts: FinanceFacts,
  from: string,
  to: string,
  granularity: Granularity,
) {
  const error = rangeError(from, to);
  if (error) throw new Error(error);
  const rows = new Map<string, PeriodRow>();
  const inside = (date: string | null) => date !== null && dayOf(date) >= from && dayOf(date) <= to;
  const row = (date: string) => {
    const key = periodKey(dayOf(date), granularity);
    if (!rows.has(key)) rows.set(key, emptyRow(key));
    return rows.get(key)!;
  };
  // Show empty periods too: gaps in the chart must not disappear.
  for (let day = from; day <= to; day = addDays(day, 1)) row(day);
  let paymentCount = 0,
    salesCount = 0,
    walletFunding = 0,
    pendingRefunds = 0,
    unknownRefundDates = 0,
    awaitingDelivery = 0,
    failedPayments = 0,
    missingRefundAmounts = 0;
  const seen = new Set<string>();
  for (const p of facts.payments) {
    if (seen.has(p.reference)) continue;
    seen.add(p.reference);
    const wasPaid = ["success", "refunded", "reversed"].includes(p.status);
    if (p.refundAmountMissing && (inside(p.paidAt) || inside(p.refundedAt))) missingRefundAmounts++;
    if (inside(p.paidAt) && wasPaid) {
      const r = row(p.paidAt);
      r.received += p.amountPesewas;
      paymentCount++;
      if (p.purpose === "wallet_funding") walletFunding += p.amountPesewas;
      const manual = facts.entries.find(
        (e) => e.kind === "paystack_fee" && e.reference === p.reference,
      );
      const fee = p.feePesewas ?? manual?.amountPesewas;
      if (fee === undefined || fee === null) r.missingFees++;
      else r.fees += fee;
    } else if (inside(p.paidAt) && p.status === "failed") failedPayments++;
    if (p.refundedPesewas > 0 && !p.refundedAt && inside(p.paidAt)) unknownRefundDates++;
    if (p.refundedPesewas > 0 && inside(p.refundedAt)) {
      const r = row(p.refundedAt!);
      r.cashRefunds += p.refundedPesewas;
      if (p.purpose === "order_payment") r.salesRefunds += p.refundedPesewas;
      if (!p.refundDateKnown) unknownRefundDates++;
    }
    if (p.refundPending && (inside(p.paidAt) || inside(p.refundedAt))) pendingRefunds++;
  }
  const orderSeen = new Set<string>();
  for (const o of facts.orders) {
    if (orderSeen.has(o.reference)) continue;
    orderSeen.add(o.reference);
    if (inside(o.paidAt)) {
      row(o.paidAt).grossSales += o.amountPesewas;
      salesCount++;
      if (o.status === "PENDING" || o.status === "PROCESSING" || o.status === "FAILED")
        awaitingDelivery++;
      const manual = facts.entries.find(
        (e) => e.kind === "supplier_purchase" && e.reference === o.reference,
      );
      const cost = o.supplierCostPesewas ?? manual?.amountPesewas;
      if (cost === null || cost === undefined) row(o.paidAt).missingCosts++;
      else row(o.paidAt).supplierPurchases += cost;
    }
    if (o.paymentMethod === "wallet" && o.refundedPesewas > 0 && inside(o.refundedAt))
      row(o.refundedAt!).salesRefunds += o.refundedPesewas;
  }
  for (const e of facts.entries) {
    if (!inside(e.occurredOn)) continue;
    const r = row(e.occurredOn);
    if (e.kind === "supplier_topup") {
      r.topups += e.amountPesewas;
      r.topupCharges += e.chargePesewas;
    }
    if (e.kind === "other_expense") r.otherExpenses += e.amountPesewas;
    if (e.kind === "supplier_credit") r.supplierCredits += e.amountPesewas;
    // A linked manual cost supplements only a missing API cost; never charge twice or charge it on another date.
    if (e.kind === "supplier_purchase" && !facts.orders.some((o) => o.reference === e.reference))
      r.supplierPurchases += e.amountPesewas;
    if (e.kind === "paystack_fee" && !facts.payments.some((p) => p.reference === e.reference))
      r.fees += e.amountPesewas;
  }
  const periods = [...rows.values()].sort((a, b) => a.period.localeCompare(b.period));
  const summary = emptyRow("Total");
  const fields = [
    "received",
    "grossSales",
    "salesRefunds",
    "cashRefunds",
    "fees",
    "supplierPurchases",
    "supplierCredits",
    "topups",
    "topupCharges",
    "otherExpenses",
    "missingFees",
    "missingCosts",
  ] as const;
  for (const r of periods) {
    r.netSales = r.grossSales - r.salesRefunds;
    r.grossProfit = r.missingCosts ? null : r.netSales - r.supplierPurchases + r.supplierCredits;
    r.netProfit =
      r.grossProfit === null || r.missingFees
        ? null
        : r.grossProfit - r.fees - r.topupCharges - r.otherExpenses;
    for (const field of fields) summary[field] += r[field];
  }
  summary.netSales = summary.grossSales - summary.salesRefunds;
  summary.grossProfit = summary.missingCosts
    ? null
    : summary.netSales - summary.supplierPurchases + summary.supplierCredits;
  summary.netProfit =
    summary.grossProfit === null || summary.missingFees
      ? null
      : summary.grossProfit - summary.fees - summary.topupCharges - summary.otherExpenses;
  const gaps: string[] = [];
  if (summary.missingFees)
    gaps.push(
      `${summary.missingFees} payment(s) have no recorded Paystack fee. Net profit is unavailable until fees are recorded.`,
    );
  if (summary.missingCosts)
    gaps.push(
      `${summary.missingCosts} paid order(s) have no recorded supplier cost. Profit is unavailable until costs are recorded, including any confirmed zero cost.`,
    );
  if (pendingRefunds)
    gaps.push(`${pendingRefunds} refund(s) are not confirmed. They have not been deducted.`);
  if (unknownRefundDates)
    gaps.push(
      `${unknownRefundDates} refund(s) use the app's update date, not a verified refund date. Period allocation is provisional.`,
    );
  if (awaitingDelivery)
    gaps.push(
      `${awaitingDelivery} paid order(s) are awaiting confirmed delivery or resolution. Paid-order sales are not delivered-sales totals.`,
    );
  if (missingRefundAmounts)
    gaps.push(
      `${missingRefundAmounts} refunded payment(s) have no recorded refund amount. No full refund amount is assumed; net revenue and profit are incomplete.`,
    );
  if (unknownRefundDates || missingRefundAmounts) {
    summary.grossProfit = null;
    for (const r of periods) r.grossProfit = null;
  }
  if (unknownRefundDates || pendingRefunds || awaitingDelivery || missingRefundAmounts) {
    summary.netProfit = null;
    for (const r of periods) r.netProfit = null;
  }
  return {
    summary,
    periods,
    gaps,
    paymentCount,
    salesCount,
    walletFunding,
    pendingRefunds,
    unknownRefundDates,
    awaitingDelivery,
    failedPayments,
    missingRefundAmounts,
  };
}
export function revenueSnapshot(orders: OrderFact[], payments: PaymentFact[], today: string) {
  const f = { orders, payments, entries: [] };
  return {
    today: buildReport(f, today, today, "day").summary.netSales,
    week: buildReport(f, weekStart(today), today, "day").summary.netSales,
    month: buildReport(f, monthStart(today), today, "day").summary.netSales,
  };
}
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let line: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else cell += c;
    } else if (c === '"') {
      if (cell || closed) throw new Error("Unexpected quote in CSV.");
      quoted = true;
    } else if (c === ",") {
      line.push(cell);
      cell = "";
      closed = false;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      line.push(cell);
      if (line.some((v) => v.trim())) rows.push(line);
      line = [];
      cell = "";
      closed = false;
    } else {
      if (closed && !/\s/.test(c)) throw new Error("Unexpected text after a quoted CSV field.");
      cell += c;
    }
  }
  if (quoted) throw new Error("Unclosed quote in CSV.");
  line.push(cell);
  if (line.some((v) => v.trim())) rows.push(line);
  return rows;
}
const kinds: Record<string, EntryKind> = {
  topup: "supplier_topup",
  supplier_topup: "supplier_topup",
  purchase: "supplier_purchase",
  supplier_purchase: "supplier_purchase",
  credit: "supplier_credit",
  supplier_credit: "supplier_credit",
  expense: "other_expense",
  other_expense: "other_expense",
  fee: "paystack_fee",
  paystack_fee: "paystack_fee",
};
export function validateEntry(e: NewEntry, today: string): string | null {
  if (!Object.hasOwn(KIND_LABEL, e.kind)) return "Unknown entry type.";
  if (!isDay(e.occurredOn) || e.occurredOn > today)
    return "Choose a valid date that is not in the future.";
  if (!Number.isSafeInteger(e.amountPesewas) || e.amountPesewas < 0 || e.amountPesewas > 100000000)
    return "Invalid amount (maximum GH₵1,000,000).";
  if (e.amountPesewas === 0 && !["supplier_purchase", "paystack_fee"].includes(e.kind))
    return "The amount must be above zero.";
  if (
    !Number.isSafeInteger(e.chargePesewas) ||
    e.chargePesewas < 0 ||
    e.chargePesewas > 100000000 ||
    (e.kind !== "supplier_topup" && e.chargePesewas !== 0)
  )
    return "Only supplier top-ups can have a separate charge.";
  if (!e.reference.trim() || e.reference.length > 120 || e.note.length > 300)
    return "A reference is required (up to 120 characters); notes must be at most 300 characters.";
  return null;
}
export function parseEntriesCsv(
  text: string,
  today: string,
): { entries: NewEntry[]; errors: string[] } {
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (e) {
    return { entries: [], errors: [(e as Error).message] };
  }
  if (rows.length < 2)
    return { entries: [], errors: ["Include a heading row and at least one record."] };
  if (rows.length > 501) return { entries: [], errors: ["Import at most 500 records at a time."] };
  const h = rows[0]!.map((s) => s.trim().toLowerCase());
  const errors: string[] = [];
  for (const name of ["date", "type", "amount", "reference"])
    if (!h.includes(name)) errors.push(`Missing column: ${name}.`);
  if (new Set(h).size !== h.length) errors.push("Duplicate column headings.");
  if (errors.length) return { entries: [], errors };
  const entries: NewEntry[] = [];
  rows.slice(1).forEach((cells, i) => {
    const read = (name: string) => (cells[h.indexOf(name)] ?? "").trim();
    const amount = ghsToPesewas(read("amount")),
      charge = read("charge") ? ghsToPesewas(read("charge")) : 0;
    const e: NewEntry = {
      kind: kinds[read("type")]!,
      occurredOn: read("date"),
      amountPesewas: amount ?? -1,
      chargePesewas: charge ?? -1,
      reference: read("reference"),
      note: read("note"),
    };
    const error =
      cells.length !== h.length
        ? "Column count does not match the headings."
        : validateEntry(e, today);
    if (error) errors.push(`Row ${i + 2}: ${error}`);
    else entries.push(e);
  });
  return { entries, errors };
}
export function entryKey(e: NewEntry) {
  return [e.kind, e.reference.trim().toLowerCase()].join("|");
}
export function toCsv(headers: string[], rows: Array<Array<string | number | null>>) {
  const cell = (v: string | number | null) => {
    if (v === null) return "";
    const raw = String(v);
    const safe = typeof v === "string" && /^\s*[=+\-@\t\r]/.test(raw) ? "'" + raw : raw;
    return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
  };
  return [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
