import { describe, it, expect, beforeEach, vi } from "vitest";
import { classifyProviderFailure, findProviderPackage, nextDeliveryStep, numberCheckRequired, retryKeys, MAX_DELIVERY_ATTEMPTS } from "@/lib/datamart-rules";

import { supabaseAdmin as fakeSupabase, db, rpcCalls, table } from "./fake-supabase";
type Row = Record<string, unknown>;

// ---- A stand-in for the data provider. Each test decides how every endpoint answers. ----
type Answer = { status?: number; body?: unknown; fail?: "timeout" | "network" };
let provider: Record<string, Answer | (() => Answer)> = {};
const calls: Array<{ path: string; method: string; headers: Record<string, string>; body: Row | null }> = [];
const json = (data: unknown): Answer => ({ status: 200, body: { status: "success", data } });
const refusal = (status: number, code: string, message: string): Answer => ({ status, body: { status: "error", code, message } });
function countCalls(path: string) { return calls.filter((call) => call.path.startsWith(path)).length; }

const MTN_1GB = "bundle-mtn-1gb"; const MTN_5GB = "bundle-mtn-5gb"; const PHONE = "0241234567";
function seed(balance = 1000) {
  for (const key of Object.keys(db)) delete db[key];
  rpcCalls.length = 0; calls.length = 0;
  table("networks").push({ id: "net-mtn", slug: "mtn", active: true });
  table("bundles").push({ id: MTN_1GB, network_id: "net-mtn", capacity_mb: 1024, price_pesewas: 399, active: true }, { id: MTN_5GB, network_id: "net-mtn", capacity_mb: 5120, price_pesewas: 2250, active: true });
  table("wallets").push({ user_id: "user-1", balance_pesewas: balance });
  provider = {
    balance: json({ balance: 500 }),
    "data-packages": json({ YELLO: [{ capacity: "1", price: "4.10" }, { capacity: "5", price: "21.00" }] }),
    "verify-number": json({ servable: true }),
    purchase: json({ orderReference: "DM-1", orderStatus: "pending" }),
    "order-status": json({ orderReference: "DM-1", orderStatus: "processing" }),
  };
}
beforeEach(() => {
  seed();
  process.env["DATAMART_API_KEY"] = "test-key";
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const path = url.split("/api/developer/")[1] ?? "";
    calls.push({ path, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : null });
    const key = Object.keys(provider).find((name) => path.startsWith(name));
    const entry = key ? provider[key]! : refusal(404, "NOT_FOUND", "Unknown endpoint");
    const answer = typeof entry === "function" ? entry() : entry;
    if (answer.fail) { const error = new Error(answer.fail); error.name = answer.fail === "timeout" ? "TimeoutError" : "TypeError"; throw error; }
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  });
});
function order() { return table("orders")[0]!; }
function walletBalance() { return table("wallets")[0]!["balance_pesewas"]; }
function makeRetryDue() { order()["provider_checked_at"] = new Date(Date.now() - 5 * 60 * 1000).toISOString(); }
async function buyWithWallet(bundleId = MTN_1GB, key = "checkout-key-1") {
  const { purchaseWithWalletSafely } = await import("@/lib/wallet-purchase.server");
  return purchaseWithWalletSafely(fakeSupabase as never, "user-1", { bundleId, recipientPhone: PHONE, idempotencyKey: key });
}
async function recover() { const { recoverOrder } = await import("@/lib/provider.server"); return recoverOrder(String(order()["id"])); }
async function canDeliver(capacityMb: number) { const { assertProviderCanDeliver } = await import("@/lib/provider-availability.server"); return assertProviderCanDeliver({ networkSlug: "mtn", capacityMb, recipientPhone: PHONE }); }

describe("MTN number check", () => {
  it("is only required above 1GB", () => { expect(numberCheckRequired("mtn", 1024)).toBe(false); expect(numberCheckRequired("mtn", 2048)).toBe(true); expect(numberCheckRequired("telecel", 5120)).toBe(false); });
  it("does not block an MTN 1GB checkout when the number check service is overloaded", async () => {
    provider["verify-number"] = refusal(503, "VERIFY_UNAVAILABLE", "probe_overloaded");
    await expect(canDeliver(1024)).resolves.toBeUndefined();
    expect(countCalls("verify-number")).toBe(0);
  });
  it("still blocks a larger MTN bundle when the required number check is unavailable", async () => {
    provider["verify-number"] = refusal(503, "VERIFY_UNAVAILABLE", "probe_overloaded");
    await expect(canDeliver(5120)).rejects.toThrow(/number check is temporarily unavailable.*No payment has been taken/);
  });
  it("still blocks a larger MTN bundle for a number the provider cannot serve", async () => {
    provider["verify-number"] = json({ servable: false, message: "Activate this number first." });
    await expect(canDeliver(5120)).rejects.toThrow("Activate this number first.");
  });
});

describe("Provider package matching", () => {
  it("finds MTN 1GB whether packages arrive grouped by network, as a plain list, or under 'packages'", () => {
    expect(findProviderPackage({ YELLO: [{ capacity: "1", price: "4.1" }] }, "YELLO", 1)).toEqual({ kind: "found", price: 4.1 });
    expect(findProviderPackage([{ network: "YELLO", capacity: 1, price: 4.1 }, { network: "TELECEL", capacity: 1, price: 9 }], "YELLO", 1)).toEqual({ kind: "found", price: 4.1 });
    expect(findProviderPackage({ packages: [{ capacity: "1GB", price: 4.1 }] }, "YELLO", 1)).toEqual({ kind: "found", price: 4.1 });
  });
  it("never reports a missing, other-network or out-of-stock package as available", () => {
    expect(findProviderPackage({ YELLO: [{ capacity: "2", price: "8" }] }, "YELLO", 1).kind).toBe("not_listed");
    expect(findProviderPackage([{ network: "TELECEL", capacity: 1, price: 4 }], "YELLO", 1).kind).toBe("not_listed");
    expect(findProviderPackage({ YELLO: [{ capacity: "1", price: "4", inStock: false }] }, "YELLO", 1).kind).toBe("out_of_stock");
    expect(findProviderPackage({ something: "else" }, "YELLO", 1).kind).toBe("unrecognised");
    expect(findProviderPackage("nonsense", "YELLO", 1).kind).toBe("unrecognised");
  });
  it("accepts MTN 1GB when only the full catalogue (not the filtered answer) lists it", async () => {
    provider["data-packages?network"] = json([]);
    provider["data-packages"] = json({ YELLO: [{ capacity: "1", price: "4.10" }] });
    await expect(canDeliver(1024)).resolves.toBeUndefined();
  });
  it("blocks an unavailable bundle before any payment", async () => {
    provider["data-packages"] = json({ YELLO: [{ capacity: "2", price: "8" }] });
    await expect(canDeliver(1024)).rejects.toThrow(/not available from the provider right now. No payment has been taken/);
  });
  it("blocks when the provider wallet cannot cover the bundle or the catalogue cannot be read", async () => {
    provider["balance"] = json({ balance: 1 });
    await expect(canDeliver(1024)).rejects.toThrow(/Delivery is temporarily unavailable/);
    provider["balance"] = json({ balance: 500 }); provider["data-packages"] = { fail: "timeout" };
    await expect(canDeliver(1024)).rejects.toThrow(/could not confirm this bundle.*try again in a minute/);
  });
});

describe("Wallet purchases", () => {
  it("does not debit the wallet when the provider cannot deliver", async () => {
    provider["data-packages"] = json({ YELLO: [] });
    await expect(buyWithWallet()).rejects.toThrow(/No payment has been taken/);
    expect(rpcCalls).not.toContain("create_wallet_order");
    expect(walletBalance()).toBe(1000); expect(table("wallet_transactions")).toHaveLength(0); expect(table("orders")).toHaveLength(0);
    expect(countCalls("purchase")).toBe(0);
  });
  it("does not debit the wallet when a required number check is down", async () => {
    provider["verify-number"] = { fail: "timeout" };
    await expect(buyWithWallet(MTN_5GB)).rejects.toThrow(/number check is temporarily unavailable/);
    expect(walletBalance()).toBe(1000); expect(countCalls("purchase")).toBe(0);
  });
  it("debits once and sends one delivery request, even when the same checkout is submitted twice", async () => {
    const first = await buyWithWallet(); const second = await buyWithWallet();
    expect(second.orderId).toBe(first.orderId);
    expect(walletBalance()).toBe(601); expect(table("wallet_transactions").filter((row) => row["kind"] === "debit")).toHaveLength(1);
    expect(countCalls("purchase")).toBe(1); expect(order()["provider_reference"]).toBe("DM-1"); expect(order()["status"]).toBe("PROCESSING");
  });
  it("leaves the wallet untouched when the balance is too low", async () => {
    seed(100);
    await expect(buyWithWallet()).rejects.toThrow("Insufficient wallet balance");
    expect(walletBalance()).toBe(100); expect(countCalls("purchase")).toBe(0);
  });
});

describe("Delivery recovery", () => {
  it("retries a delivery the provider clearly refused, with the same reference and idempotency key, only after waiting", async () => {
    provider["purchase"] = refusal(503, "BUSY", "Service unavailable");
    const result = await buyWithWallet();
    expect(result.fulfilment).toMatchObject({ status: "PROCESSING", retryScheduled: true });
    expect(order()["provider_status"]).toBe("retry_safe"); expect(walletBalance()).toBe(601);
    await recover(); expect(countCalls("purchase")).toBe(1); // too soon: nothing is re-sent
    provider["purchase"] = json({ orderReference: "DM-1", orderStatus: "pending" });
    makeRetryDue(); await recover();
    const sent = calls.filter((call) => call.path === "purchase");
    expect(sent).toHaveLength(2);
    expect(sent[1]!.headers["X-Idempotency-Key"]).toBe(sent[0]!.headers["X-Idempotency-Key"]);
    expect(sent[1]!.body!["ref"]).toBe(sent[0]!.body!["ref"]);
    expect(order()["provider_reference"]).toBe("DM-1");
  });
  it("never re-sends a delivery whose outcome is unknown (timeout)", async () => {
    provider["purchase"] = { fail: "timeout" };
    const result = await buyWithWallet();
    expect(result.fulfilment).toMatchObject({ status: "PROCESSING", confirmationRequired: true });
    expect(order()["provider_status"]).toBe("confirmation_required");
    provider["purchase"] = json({ orderReference: "DM-2", orderStatus: "pending" });
    makeRetryDue(); await recover(); await recover(); await buyWithWallet();
    expect(countCalls("purchase")).toBe(1);
    expect(order()["status"]).toBe("PROCESSING"); expect(walletBalance()).toBe(601); // kept for review, not refunded or re-sent
  });
  it("never re-sends after an unknown server error or an unreadable answer", async () => {
    provider["purchase"] = refusal(500, "", "Internal error");
    await buyWithWallet(); makeRetryDue(); await recover();
    expect(countCalls("purchase")).toBe(1); expect(order()["provider_status"]).toBe("confirmation_required");
  });
  it("refunds the wallet exactly once after repeated clear refusals", async () => {
    provider["purchase"] = refusal(400, "REJECTED", "Cannot process");
    await buyWithWallet();
    for (let attempt = 0; attempt < 6; attempt++) { if (order()["status"] !== "REFUNDED") makeRetryDue(); await recover(); }
    expect(countCalls("purchase")).toBe(MAX_DELIVERY_ATTEMPTS);
    expect(order()["status"]).toBe("REFUNDED"); expect(walletBalance()).toBe(1000);
    expect(table("wallet_transactions").map((row) => row["kind"])).toEqual(["debit", "refund"]);
  });
  it("submits a paid but undelivered order once, even when two recoveries run together", async () => {
    table("orders").push({ id: "order-paid", reference: "MDL-PAID", network_id: "net-mtn", bundle_id: MTN_1GB, bundle_name: "MTN 1GB", recipient_phone: PHONE, amount_pesewas: 399, payment_method: "paystack", payment_status: "success", status: "PROCESSING", provider_reference: null, provider_status: null, provider_checked_at: null, delivery_claimed_at: null, user_id: null });
    provider["order-status"] = json({ orderReference: "DM-1", orderStatus: "completed" });
    const results = await Promise.all([recover(), recover(), recover()]);
    expect(results.filter((result) => "providerStatus" in result && result.providerStatus === "submission_pending")).toHaveLength(2);
    expect(countCalls("purchase")).toBe(1);
    await recover(); expect(order()["status"]).toBe("COMPLETED"); expect(countCalls("purchase")).toBe(1);
  });
  it("does not deliver an order whose payment is not verified", async () => {
    table("orders").push({ id: "order-unpaid", payment_status: "initialized", status: "PENDING", provider_reference: null, delivery_claimed_at: null, provider_status: null, provider_checked_at: null });
    await expect(recover()).rejects.toThrow("Payment must be verified before delivery.");
    expect(countCalls("purchase")).toBe(0);
  });
});

describe("Recovery rules", () => {
  it("treats only clear refusals as safe to retry", () => {
    expect(classifyProviderFailure({ httpStatus: 400, readable: true })).toBe("refused");
    expect(classifyProviderFailure({ httpStatus: 429, readable: true })).toBe("refused");
    expect(classifyProviderFailure({ httpStatus: 503, readable: true })).toBe("refused");
    expect(classifyProviderFailure({ httpStatus: 409, readable: true })).toBe("ambiguous");
    expect(classifyProviderFailure({ httpStatus: 500, readable: true })).toBe("ambiguous");
    expect(classifyProviderFailure({ httpStatus: 200, readable: true })).toBe("ambiguous");
    expect(classifyProviderFailure({ httpStatus: 0, readable: false })).toBe("ambiguous");
    expect(classifyProviderFailure({})).toBe("ambiguous");
  });
  it("never resubmits an order that needs confirmation, and leaves finished or unpaid orders alone", () => {
    const base = { status: "PROCESSING", payment_status: "success", provider_reference: null, delivery_claimed_at: "2020-01-01T00:00:00Z", provider_checked_at: "2020-01-01T00:00:00Z" };
    expect(nextDeliveryStep({ ...base, provider_status: "confirmation_required" }, 1)).toBe("needs_review");
    expect(nextDeliveryStep({ ...base, provider_status: "awaiting_reference" }, 1)).toBe("needs_review");
    expect(nextDeliveryStep({ ...base, provider_status: "retry_safe" }, 1)).toBe("resubmit");
    expect(nextDeliveryStep({ ...base, provider_status: "retry_safe" }, MAX_DELIVERY_ATTEMPTS)).toBe("refund");
    expect(nextDeliveryStep({ ...base, provider_status: "retry_safe", provider_checked_at: new Date().toISOString() }, 1)).toBe("wait");
    expect(nextDeliveryStep({ ...base, provider_reference: "DM-1", provider_status: "pending" }, 0)).toBe("check_status");
    expect(nextDeliveryStep({ ...base, status: "COMPLETED", provider_status: null }, 0)).toBe("none");
    expect(nextDeliveryStep({ ...base, payment_status: "initialized", provider_status: null }, 0)).toBe("none");
  });
  it("gives a failed checkout start a small, fixed set of fresh attempts", () => { expect(retryKeys("abc")).toEqual(["abc", "abc-r1", "abc-r2", "abc-r3"]); });
});
