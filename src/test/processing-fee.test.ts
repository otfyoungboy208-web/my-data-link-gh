import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHARGE_KEY, chargeFor, expectedTotalPesewas, paymentBreakdown, readCharge } from "@/lib/processing-fee";
import { isVerifiedPayment } from "@/lib/payment-rules";
import { db, table } from "./fake-supabase";

describe("processing fee rules", () => {
  it("charges 3% on MoMo Direct: GH₵100.00 bundle, GH₵3.00 fee, GH₵103.00 total", () => {
    expect(chargeFor("momo", 10000)).toMatchObject({ original: 10000, fee: 300, total: 10300 });
  });
  it("charges 3% on a wallet top-up: GH₵100.00 requested, GH₵3.00 fee, GH₵103.00 charged", () => {
    expect(chargeFor("wallet_topup", 10000)).toMatchObject({ original: 10000, fee: 300, total: 10300 });
  });
  it("charges nothing extra on a MyDataLinkGH Wallet purchase", () => {
    expect(chargeFor("wallet", 10000)).toMatchObject({ original: 10000, fee: 0, total: 10000 });
  });
  it("rounds the fee to the nearest pesewa", () => {
    expect(chargeFor("momo", 399).fee).toBe(12);
    expect(chargeFor("momo", 1).fee).toBe(0);
  });
});

describe("what Paystack must report before a payment counts", () => {
  const paid = (amount: number) => ({ status: "success", amount, currency: "GHS" });
  const withFee = { amount_pesewas: 10000, currency: "GHS", gateway_response: { [CHARGE_KEY]: chargeFor("momo", 10000) } };
  it("accepts only the full total including the fee", () => {
    expect(isVerifiedPayment(paid(10300), withFee)).toBe(true);
    expect(isVerifiedPayment(paid(10000), withFee)).toBe(false);
    expect(isVerifiedPayment(paid(10301), withFee)).toBe(false);
    expect(isVerifiedPayment({ status: "success", amount: 10300, currency: "NGN" }, withFee)).toBe(false);
    expect(isVerifiedPayment({ status: "abandoned", amount: 10300, currency: "GHS" }, withFee)).toBe(false);
  });
  it("leaves payments made before fees existed at their original amount", () => {
    const old = { amount_pesewas: 10000, currency: "GHS", gateway_response: { access_code: "ac_old" } };
    expect(expectedTotalPesewas(old)).toBe(10000);
    expect(isVerifiedPayment(paid(10000), old)).toBe(true);
    expect(paymentBreakdown(old)).toEqual({ original: 10000, fee: 0, total: 10000 });
  });
  it("ignores a stored breakdown that does not belong to the payment's own amount", () => {
    expect(expectedTotalPesewas({ amount_pesewas: 10000, gateway_response: { [CHARGE_KEY]: chargeFor("momo", 100) } })).toBe(10000);
    expect(readCharge({ [CHARGE_KEY]: { method: "momo", original: 100, fee: 3, total: 999, rateBps: 300 } })).toBeNull();
  });
  it("reports original amount, fee and total separately", () => {
    expect(paymentBreakdown(withFee)).toEqual({ original: 10000, fee: 300, total: 10300 });
  });
});

describe("confirming a Paystack payment with a fee", () => {
  let paystackAnswer: { status: string; amount: number; currency: string };
  beforeEach(() => {
    for (const key of Object.keys(db)) delete db[key];
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_example_key_for_tests_only");
    table("wallets").push({ user_id: "user-1", balance_pesewas: 500 });
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).includes("api.paystack.co/transaction/verify/")) return new Response(JSON.stringify({ status: true, message: "ok", data: paystackAnswer }), { status: 200 });
      return new Response(JSON.stringify({ status: "error" }), { status: 500 });
    });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const topUp = () => table("payments").push({ reference: "wallet-1", user_id: "user-1", amount_pesewas: 10000, currency: "GHS", purpose: "wallet_funding", status: "initialized", order_id: null, gateway_response: { [CHARGE_KEY]: chargeFor("wallet_topup", 10000) } });
  const verify = async (reference: string) => (await import("@/lib/payment-verification.server")).verifyPaymentAndFulfil(reference);
  const balance = () => table("wallets")[0]!["balance_pesewas"];

  it("credits the wallet GH₵100.00 when GH₵103.00 was charged, and keeps the breakdown on the record", async () => {
    topUp(); paystackAnswer = { status: "success", amount: 10300, currency: "GHS" };
    expect((await verify("wallet-1")).status).toBe("success");
    expect(balance()).toBe(10500);
    expect(paymentBreakdown(table("payments")[0] as never)).toEqual({ original: 10000, fee: 300, total: 10300 });
  });
  it("credits the wallet once when the return page and the webhook both confirm", async () => {
    topUp(); paystackAnswer = { status: "success", amount: 10300, currency: "GHS" };
    await verify("wallet-1"); await verify("wallet-1"); await verify("wallet-1");
    expect(balance()).toBe(10500);
    expect(table("wallet_transactions")).toHaveLength(1);
  });
  it("does not credit the wallet when Paystack reports less than the full total", async () => {
    topUp(); paystackAnswer = { status: "success", amount: 10000, currency: "GHS" };
    expect((await verify("wallet-1")).status).toBe("pending");
    expect(balance()).toBe(500);
  });
  it("does not credit the wallet for an abandoned or failed payment", async () => {
    topUp(); paystackAnswer = { status: "abandoned", amount: 10300, currency: "GHS" };
    expect((await verify("wallet-1")).status).toBe("pending");
    paystackAnswer = { status: "failed", amount: 10300, currency: "GHS" };
    expect((await verify("wallet-1")).status).toBe("failed");
    expect(balance()).toBe(500);
    expect(table("payments")[0]!["status"]).toBe("failed");
  });
  it("marks a MoMo order paid only for the bundle price plus the fee, and the order keeps the bundle price", async () => {
    table("orders").push({ id: "order-1", reference: "MDL-1", amount_pesewas: 10000, payment_method: "paystack", payment_status: "initialized", status: "PENDING" });
    table("payments").push({ reference: "order-order-1", order_id: "order-1", amount_pesewas: 10000, currency: "GHS", purpose: "order_payment", status: "initialized", gateway_response: { [CHARGE_KEY]: chargeFor("momo", 10000) } });
    paystackAnswer = { status: "success", amount: 10000, currency: "GHS" };
    expect((await verify("order-order-1")).status).toBe("pending");
    expect(table("orders")[0]!["payment_status"]).toBe("initialized");
    paystackAnswer = { status: "success", amount: 10300, currency: "GHS" };
    expect((await verify("order-order-1")).status).toBe("success");
    expect(table("orders")[0]!["payment_status"]).toBe("success");
    expect(table("orders")[0]!["amount_pesewas"]).toBe(10000);
  });
});
