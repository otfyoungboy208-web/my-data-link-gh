import { describe, expect, it } from "vitest";
import { entryDestination } from "@/lib/entry";
import { bundleSizeToMb, formatDataAmount, ghanaGreeting, summariseOrders } from "@/lib/dashboard-stats";

describe("opening the root address", () => {
  it("sends a first-time visitor to registration", () => {
    expect(entryDestination({ signedIn: false, isAdmin: false, visitedBefore: false })).toBe("/SignUp");
  });
  it("sends a returning, logged-out visitor to sign in", () => {
    expect(entryDestination({ signedIn: false, isAdmin: false, visitedBefore: true })).toBe("/SignIn");
  });
  it("sends a signed-in customer to the customer dashboard", () => {
    expect(entryDestination({ signedIn: true, isAdmin: false, visitedBefore: false })).toBe("/dashboard");
  });
  it("sends a signed-in administrator to the admin dashboard", () => {
    expect(entryDestination({ signedIn: true, isAdmin: true, visitedBefore: true })).toBe("/admin");
  });
  it("never treats a logged-out visitor as an administrator", () => {
    expect(entryDestination({ signedIn: false, isAdmin: true, visitedBefore: true })).toBe("/SignIn");
  });
});

describe("customer dashboard figures", () => {
  const order = (patch: Partial<Parameters<typeof summariseOrders>[0][number]>) => ({ amount_pesewas: 399, bundle_size: "1GB", status: "COMPLETED", payment_status: "success", created_at: "2026-12-25T09:00:00Z", ...patch });
  const now = new Date("2026-12-25T18:00:00Z");

  it("counts only orders placed today in Ghana time", () => {
    const stats = summariseOrders([order({}), order({ created_at: "2026-12-25T00:00:00Z" }), order({ created_at: "2026-12-24T23:59:59Z" })], now);
    expect(stats.ordersToday).toBe(2);
  });
  it("counts data only for delivered bundles", () => {
    const stats = summariseOrders([order({ bundle_size: "2GB" }), order({ bundle_size: "500MB" }), order({ bundle_size: "10GB", status: "PENDING" }), order({ bundle_size: "5GB", status: "FAILED" })], now);
    expect(stats.dataPurchasedMb).toBe(2048 + 500);
  });
  it("counts spending only for verified payments that were not refunded", () => {
    const stats = summariseOrders([order({ amount_pesewas: 850 }), order({ amount_pesewas: 2250, payment_status: "initialized", status: "PENDING" }), order({ amount_pesewas: 4250, payment_status: "failed", status: "FAILED" }), order({ amount_pesewas: 399, status: "REFUNDED" })], now);
    expect(stats.totalSpentPesewas).toBe(850);
  });
  it("reads bundle sizes and shows totals", () => {
    expect(bundleSizeToMb("1.5GB")).toBe(1536);
    expect(bundleSizeToMb("MTN 500 MB")).toBe(500);
    expect(bundleSizeToMb("unknown")).toBe(0);
    expect(formatDataAmount(0)).toBe("0 GB");
    expect(formatDataAmount(500)).toBe("500 MB");
    expect(formatDataAmount(2548)).toBe("2.5 GB");
    expect(formatDataAmount(3072)).toBe("3 GB");
  });
  it("greets by Ghana local time", () => {
    expect(ghanaGreeting(new Date("2026-12-25T08:30:00Z"))).toBe("Good morning");
    expect(ghanaGreeting(new Date("2026-12-25T13:00:00Z"))).toBe("Good afternoon");
    expect(ghanaGreeting(new Date("2026-12-25T20:00:00Z"))).toBe("Good evening");
  });
});
