import { describe, it, expect } from "vitest";
import {
  buildReport,
  dayOf,
  weekStart,
  rangeError,
  rangeBounds,
  ghsToPesewas,
  parseEntriesCsv,
  parseCsv,
  toCsv,
  validateEntry,
  type FinanceFacts,
  type PaymentFact,
  type OrderFact,
  type FinanceEntry,
} from "@/lib/finance";
import { normalizeFacts, transactionSnapshot, recordedSupplierCost } from "@/lib/finance-records";
const date = "2026-12-30T10:00:00Z";
const payment = (changes: Partial<PaymentFact> = {}): PaymentFact => ({
  reference: "PAY-1",
  orderReference: "ORDER-1",
  amountPesewas: 10000,
  purpose: "order_payment",
  status: "success",
  paidAt: date,
  feePesewas: 200,
  feeSource: "paystack_api",
  refundedPesewas: 0,
  refundedAt: null,
  refundSource: null,
  refundPending: false,
  refundDateKnown: true,
  ...changes,
});
const order = (changes: Partial<OrderFact> = {}): OrderFact => ({
  reference: "ORDER-1",
  amountPesewas: 10000,
  status: "COMPLETED",
  paymentMethod: "paystack",
  paidAt: date,
  refundedPesewas: 0,
  refundedAt: null,
  supplierCostPesewas: 6000,
  costSource: "datamart_api",
  ...changes,
});
const entry = (changes: Partial<FinanceEntry> = {}): FinanceEntry => ({
  id: "e1",
  kind: "supplier_topup",
  occurredOn: "2026-12-30",
  amountPesewas: 100000,
  chargePesewas: 3000,
  reference: "TOP-1",
  note: "Historical receipt",
  source: "manual",
  recordedAt: date,
  ...changes,
});
const facts = (changes: Partial<FinanceFacts> = {}): FinanceFacts => ({
  payments: [payment()],
  orders: [order()],
  entries: [],
  ...changes,
});
const report = (f: FinanceFacts, from = "2026-12-01", to = "2026-12-31") =>
  buildReport(f, from, to, "day");
describe("actual financial calculations", () => {
  it("calculates gross and net profit from the recorded sale, cost and actual fee", () => {
    const r = report(
      facts({ entries: [entry({ kind: "other_expense", amountPesewas: 500, chargePesewas: 0 })] }),
    );
    expect(r.summary).toMatchObject({
      received: 10000,
      grossSales: 10000,
      netSales: 10000,
      supplierPurchases: 6000,
      fees: 200,
      otherExpenses: 500,
      grossProfit: 4000,
      netProfit: 3300,
    });
  });
  it("does not count wallet funding as sales or count it again when the wallet buys data", () => {
    const r = report(
      facts({
        payments: [payment({ purpose: "wallet_funding", orderReference: null })],
        orders: [order({ paymentMethod: "wallet" })],
      }),
    );
    expect(r.walletFunding).toBe(10000);
    expect(r.summary.received).toBe(10000);
    expect(r.summary.grossSales).toBe(10000);
  });
  it("excludes failed and abandoned customer payments from receipts and fees", () => {
    const r = report(
      facts({
        payments: [
          payment({ status: "failed" }),
          payment({ reference: "P2", status: "initialized" }),
        ],
        orders: [],
      }),
    );
    expect(r.summary.received).toBe(0);
    expect(r.summary.fees).toBe(0);
    expect(r.failedPayments).toBe(1);
  });
  it("does not count supplier top-ups again as supplier purchase expenses", () => {
    const r = report(facts({ entries: [entry()] }));
    expect(r.summary.topups).toBe(100000);
    expect(r.summary.supplierPurchases).toBe(6000);
    expect(r.summary.topupCharges).toBe(3000);
    expect(r.summary.netProfit).toBe(800);
  });
  it("deducts a confirmed partial refund once and retains the originally successful receipt", () => {
    const r = report(facts({ payments: [payment({ refundedPesewas: 3000, refundedAt: date })] }));
    expect(r.summary.received).toBe(10000);
    expect(r.summary.cashRefunds).toBe(3000);
    expect(r.summary.netSales).toBe(7000);
    expect(r.summary.netProfit).toBe(800);
  });
  it("keeps an original refunded sale and deducts its full refund exactly once", () => {
    const r = report(
      facts({
        payments: [payment({ status: "refunded", refundedPesewas: 10000, refundedAt: date })],
        orders: [order({ status: "REFUNDED" })],
      }),
    );
    expect(r.summary.grossSales).toBe(10000);
    expect(r.summary.netSales).toBe(0);
    expect(r.summary.netProfit).toBe(-6200);
  });
  it("allocates a later refund to its refund period, without repeating the old sale or fee", () => {
    const f = facts({
      payments: [
        payment({ paidAt: "2026-11-30T23:59:59Z", refundedPesewas: 10000, refundedAt: date }),
      ],
      orders: [order({ paidAt: "2026-11-30T23:59:59Z", status: "REFUNDED" })],
    });
    const r = report(f);
    expect(r.summary.grossSales).toBe(0);
    expect(r.summary.fees).toBe(0);
    expect(r.summary.netSales).toBe(-10000);
  });
  it("does not subtract a refunded wallet deposit from sales revenue", () => {
    const r = report(
      facts({
        orders: [],
        payments: [
          payment({ purpose: "wallet_funding", refundedPesewas: 10000, refundedAt: date }),
        ],
      }),
    );
    expect(r.summary.cashRefunds).toBe(10000);
    expect(r.summary.salesRefunds).toBe(0);
  });
  it("deducts a wallet order reversal from sales, not external cash receipts", () => {
    const r = report(
      facts({
        payments: [],
        orders: [
          order({
            paymentMethod: "wallet",
            status: "REFUNDED",
            refundedPesewas: 10000,
            refundedAt: date,
          }),
        ],
      }),
    );
    expect(r.summary.cashRefunds).toBe(0);
    expect(r.summary.salesRefunds).toBe(10000);
    expect(r.summary.netSales).toBe(0);
  });
  it("never substitutes a percentage estimate for a missing actual Paystack fee", () => {
    const r = report(facts({ payments: [payment({ feePesewas: null })] }));
    expect(r.summary.fees).toBe(0);
    expect(r.summary.netProfit).toBeNull();
    expect(r.summary.missingFees).toBe(1);
    expect(r.gaps.join(" ")).toContain("no recorded Paystack fee");
  });
  it("leaves profit unavailable when a supplier cost is missing, rather than treating it as zero", () => {
    const r = report(facts({ orders: [order({ supplierCostPesewas: null })] }));
    expect(r.summary.grossProfit).toBeNull();
    expect(r.summary.netProfit).toBeNull();
    expect(r.summary.missingCosts).toBe(1);
  });
  it("accepts a confirmed zero supplier cost and zero fee", () => {
    expect(
      report(
        facts({
          orders: [order({ supplierCostPesewas: 0 })],
          payments: [payment({ feePesewas: 0 })],
        }),
      ).summary.netProfit,
    ).toBe(10000);
  });
  it("uses a linked manual cost and fee only to fill missing provider amounts", () => {
    const e = [
      entry({
        kind: "supplier_purchase",
        reference: "ORDER-1",
        amountPesewas: 7000,
        chargePesewas: 0,
      }),
      entry({ kind: "paystack_fee", reference: "PAY-1", amountPesewas: 300, chargePesewas: 0 }),
    ];
    expect(report(facts({ entries: e })).summary.netProfit).toBe(3800);
    expect(
      report(
        facts({
          entries: e,
          payments: [payment({ feePesewas: null })],
          orders: [order({ supplierCostPesewas: null })],
        }),
      ).summary.netProfit,
    ).toBe(2700);
  });
  it("deducts actual additional purchases and adds confirmed supplier credits", () => {
    const r = report(
      facts({
        entries: [
          entry({
            kind: "supplier_purchase",
            reference: "EXTRA",
            amountPesewas: 1000,
            chargePesewas: 0,
          }),
          entry({
            kind: "supplier_credit",
            reference: "CREDIT",
            amountPesewas: 500,
            chargePesewas: 0,
          }),
        ],
      }),
    );
    expect(r.summary.supplierPurchases).toBe(7000);
    expect(r.summary.supplierCredits).toBe(500);
    expect(r.summary.netProfit).toBe(3300);
  });
  it("does not subtract pending refunds and withholds final net profit", () => {
    const r = report(facts({ payments: [payment({ refundPending: true })] }));
    expect(r.summary.salesRefunds).toBe(0);
    expect(r.summary.netProfit).toBeNull();
  });
  it("discloses provisional refund dates instead of calling them verified", () => {
    const r = report(
      facts({
        payments: [payment({ refundedPesewas: 1000, refundedAt: date, refundDateKnown: false })],
      }),
    );
    expect(r.unknownRefundDates).toBe(1);
    expect(r.summary.netProfit).toBeNull();
  });
  it("discloses paid undelivered orders, withholds final profit and invents no delivery", () => {
    const r = report(facts({ orders: [order({ status: "FAILED" })] }));
    expect(r.awaitingDelivery).toBe(1);
    expect(r.summary.netProfit).toBeNull();
  });
  it("counts a repeated provider payment reference once", () => {
    expect(report(facts({ payments: [payment(), payment()] })).summary.received).toBe(10000);
  });
  it("applies inclusive Accra date filters to receipts, costs and expenses", () => {
    const r = report(
      facts({
        payments: [
          payment({ paidAt: "2026-12-31T23:59:59Z" }),
          payment({ reference: "P2", paidAt: "2027-01-01T00:00:00Z" }),
        ],
        entries: [
          entry({
            kind: "other_expense",
            amountPesewas: 100,
            chargePesewas: 0,
            occurredOn: "2027-01-01",
          }),
        ],
      }),
    );
    expect(r.summary.received).toBe(10000);
    expect(r.summary.otherExpenses).toBe(0);
    expect(rangeBounds("2026-12-01", "2026-12-31").end).toBe("2027-01-01T00:00:00.000Z");
  });
  it("groups weeks from Monday and months by calendar month, including empty periods", () => {
    expect(weekStart("2026-12-30")).toBe("2026-12-28");
    const f = facts();
    expect(buildReport(f, "2026-12-28", "2027-01-03", "week").periods).toHaveLength(1);
    expect(
      buildReport(f, "2026-12-01", "2027-01-31", "month").periods.map((p) => p.period),
    ).toEqual(["2026-12", "2027-01"]);
    expect(report(f).periods).toHaveLength(31);
  });
});
describe("provider evidence", () => {
  it("never assumes a full refund when its actual amount is missing", () => {
    const p = {
      reference: "P",
      amount_pesewas: 10000,
      currency: "GHS",
      status: "refunded",
      purpose: "wallet_funding",
      created_at: date,
      updated_at: date,
    };
    const f = normalizeFacts([p], [], [], [], [], []);
    expect(f.payments[0]).toMatchObject({ refundedPesewas: 0, refundAmountMissing: true });
    expect(report(f).summary.netProfit).toBeNull();
  });

  const p = {
    id: "p",
    reference: "PAY-1",
    order_id: "o",
    amount_pesewas: 10000,
    currency: "GHS",
    purpose: "order_payment",
    status: "success",
    created_at: date,
    updated_at: date,
    verified_at: date,
  };
  const o = {
    id: "o",
    reference: "ORDER-1",
    amount_pesewas: 10000,
    currency: "GHS",
    payment_method: "paystack",
    payment_status: "success",
    status: "COMPLETED",
    created_at: date,
  };
  const t = {
    reference: "PAY-1",
    amount: 10000,
    currency: "GHS",
    status: "success",
    paid_at: date,
    fees: 200,
  };
  it("uses the stored exact Paystack verification fee and its source", () => {
    const f = normalizeFacts([{ ...p, gateway_response: t }], [o], [], [], [], []);
    expect(f.payments[0]).toMatchObject({ feePesewas: 200, feeSource: "stored_verification" });
  });
  it("rejects an API reference, amount or currency mismatch", () => {
    for (const changes of [{ reference: "wrong" }, { amount: 100 }, { currency: "NGN" }])
      expect(() => transactionSnapshot({ ...t, ...changes }, p, null, date)).toThrow(
        "does not match",
      );
  });
  it("keeps missing and zero Paystack fees distinct", () => {
    expect(transactionSnapshot({ ...t, fees: undefined }, p, null, date).fees).toBeNull();
    expect(transactionSnapshot({ ...t, fees: 0 }, p, null, date).fees).toBe(0);
  });
  it("reads a confirmed partial refund with an exact reference and actual date", () => {
    const r = {
      transaction: t,
      status: "processed",
      currency: "GHS",
      amount: 5000,
      refunded_at: date,
    };
    expect(transactionSnapshot(t, p, r, date)).toMatchObject({
      refundAmount: 5000,
      refundAt: "2026-12-30T10:00:00.000Z",
    });
    expect(transactionSnapshot(t, p, { ...r, status: "pending" }, date).refundAmount).toBe(0);
  });
  it("rejects a mismatched refund or an amount above the original payment", () => {
    expect(() =>
      transactionSnapshot(
        t,
        p,
        { transaction: { reference: "OTHER" }, status: "processed", amount: 100 },
        date,
      ),
    ).toThrow("does not match");
    expect(() =>
      transactionSnapshot(t, p, { transaction: t, status: "processed", amount: 10001 }, date),
    ).toThrow("exceeds");
  });
  it("does not trust an initialization payload as fee verification", () => {
    expect(
      normalizeFacts([{ ...p, gateway_response: { ...t, status: undefined } }], [o], [], [], [], [])
        .payments[0]?.feePesewas,
    ).toBeNull();
  });
  it("preserves the original payment amount when its gateway response was replaced by a refund", () => {
    const f = normalizeFacts(
      [
        {
          ...p,
          status: "refunded",
          gateway_response: { status: "processed", amount: 3000, transaction: t },
        },
      ],
      [o],
      [],
      [],
      [],
      [],
    );
    expect(f.payments[0]).toMatchObject({
      amountPesewas: 10000,
      refundedPesewas: 3000,
      feePesewas: null,
      refundDateKnown: false,
    });
  });
  it("takes only an explicitly recorded supplier order price, not catalogue prices or balance differences", () => {
    expect(recordedSupplierCost({ data: { price: 4.1 } })).toBe(410);
    expect(recordedSupplierCost({ response: { data: { price: "4.10" } } })).toBe(410);
    expect(recordedSupplierCost({ data: { balance: 500, priceEstimate: 4.1 } })).toBeNull();
  });
  it("uses a recorded wallet reversal date and amount", () => {
    const f = normalizeFacts(
      [],
      [{ ...o, payment_method: "wallet", status: "REFUNDED", payment_status: "refunded" }],
      [
        {
          kind: "refund",
          reference: "REFUND-ORDER-1",
          status: "completed",
          amount_pesewas: 10000,
          created_at: date,
        },
      ],
      [],
      [],
      [],
    );
    expect(f.orders[0]).toMatchObject({
      refundedPesewas: 10000,
      refundedAt: "2026-12-30T10:00:00.000Z",
    });
  });
  it("fails rather than formatting a corrupt money amount as a real total", () => {
    expect(() => normalizeFacts([{ ...p, amount_pesewas: "unknown" }], [], [], [], [], [])).toThrow(
      "invalid amount",
    );
  });
});
describe("historical entry and CSV rules", () => {
  it("uses integer pesewas and rejects malformed amounts or excessive precision", () => {
    expect(ghsToPesewas("GH₵ 1,234.50")).toBe(123450);
    expect(ghsToPesewas("0.01")).toBe(1);
    for (const s of ["1,2", "3.333", "NaN", "-5", "1e4", "=1+2"])
      expect(ghsToPesewas(s)).toBeNull();
  });
  it("rejects invalid, future and reversed date ranges", () => {
    expect(rangeError("2026-02-30", "2026-12-30")).not.toBeNull();
    expect(rangeError("2026-12-31", "2026-12-30")).not.toBeNull();
    expect(validateEntry(entry({ occurredOn: "2027-01-01" }), "2026-12-30")).toContain("future");
  });
  it("requires a reference and allows charges only on supplier top-ups", () => {
    expect(validateEntry(entry({ reference: "" }), "2026-12-30")).toContain("reference");
    expect(validateEntry(entry({ kind: "other_expense" }), "2026-12-30")).toContain(
      "separate charge",
    );
  });
  it("parses historical CSV with quoted commas and labels without turning it into provider evidence", () => {
    const r = parseEntriesCsv(
      'date,type,amount,charge,reference,note\r\n2026-12-30,topup,100,3,TOP-1,"Receipt, paid"\r\n2026-12-29,expense,10,0,EXP-1,Paper',
      "2026-12-30",
    );
    expect(r.errors).toEqual([]);
    expect(r.entries).toHaveLength(2);
    expect(r.entries[0]).toMatchObject({
      kind: "supplier_topup",
      amountPesewas: 10000,
      chargePesewas: 300,
      note: "Receipt, paid",
    });
  });
  it("does not save an invalid row; reports its actual row number", () => {
    const r = parseEntriesCsv(
      "date,type,amount,reference\n2026-12-30,topup,100,A\n2026-02-30,expense,10,B",
      "2026-12-30",
    );
    expect(r.entries).toHaveLength(1);
    expect(r.errors[0]).toContain("Row 3");
  });
  it("rejects missing/duplicate headings and malformed quotes", () => {
    expect(parseEntriesCsv("date,amount\n2026-12-30,10", "2026-12-30").errors.join(" ")).toContain(
      "reference",
    );
    expect(
      parseEntriesCsv("date,type,amount,reference,reference\n2026-12-30,topup,10,A,A", "2026-12-30")
        .errors,
    ).toContain("Duplicate column headings.");
    expect(() => parseCsv('a,b\n"unclosed,1')).toThrow("Unclosed quote");
  });
  it("caps imports at 500 records without silently dropping rows", () => {
    expect(
      parseEntriesCsv(
        "date,type,amount,reference\n" +
          Array.from({ length: 501 }, (_, i) => `2026-12-30,topup,1,R${i}`).join("\n"),
        "2026-12-30",
      ).errors,
    ).toContain("Import at most 500 records at a time.");
  });
  it("exports actual figures, leaves unknown values blank and blocks spreadsheet formulas in text", () => {
    const csv = toCsv(
      ["Reference", "Amount", "Unknown"],
      [
        ['=HYPERLINK("evil")', 12.5, null],
        ["normal", -4, 0],
      ],
    );
    expect(csv).toContain("'=HYPERLINK");
    expect(parseCsv(csv)[1]?.[2]).toBe("");
    expect(parseCsv(csv)[2]?.[1]).toBe("-4");
  });
});

describe("manual evidence remains distinct", () => {
  it("fills missing provider figures but retains the manual source in records and exports", () => {
    const p = {
      id: "p",
      reference: "PAY-1",
      order_id: "o",
      amount_pesewas: 10000,
      currency: "GHS",
      status: "success",
      purpose: "order_payment",
      created_at: date,
    };
    const o = {
      id: "o",
      reference: "ORDER-1",
      amount_pesewas: 10000,
      currency: "GHS",
      payment_method: "paystack",
      payment_status: "success",
      status: "COMPLETED",
      created_at: date,
    };
    const entries = [
      entry({ kind: "paystack_fee", reference: "PAY-1", amountPesewas: 250, chargePesewas: 0 }),
      entry({
        kind: "supplier_purchase",
        reference: "ORDER-1",
        amountPesewas: 6000,
        chargePesewas: 0,
      }),
    ];
    const f = normalizeFacts([p], [o], [], [], entries, []);
    expect(f.payments[0]).toMatchObject({ feePesewas: 250, feeSource: "manual" });
    expect(f.orders[0]).toMatchObject({ supplierCostPesewas: 6000, costSource: "manual" });
    expect(report(f).summary.netProfit).toBe(3750);
  });
  it("does not store a fee from a transaction Paystack says was never successful", () => {
    expect(() =>
      transactionSnapshot(
        { reference: "P", amount: 100, currency: "GHS", status: "failed", fees: 0 },
        { reference: "P", amount_pesewas: 100 },
        null,
        date,
      ),
    ).toThrow("does not confirm");
  });
});
