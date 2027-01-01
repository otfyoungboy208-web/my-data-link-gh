import { describe, expect, it } from "vitest";
import { checkoutQuote, walletCovers } from "@/lib/checkout-quote";
import { defaultDeliveryNotices, noticeFor, parseDeliveryNotices } from "@/lib/delivery-notices";
import { parseDeliveryTracker } from "@/lib/delivery-tracker";

describe("checkout amounts", () => {
  it("adds 3% for MoMo Direct and nothing for a wallet purchase", () => {
    expect(checkoutQuote("wallet", 10000)).toEqual({ price: 10000, charge: 0, total: 10000 });
    expect(checkoutQuote("momo", 10000)).toEqual({ price: 10000, charge: 300, total: 10300 });
    expect(checkoutQuote("wallet", 399)).toEqual({ price: 399, charge: 0, total: 399 });
    expect(checkoutQuote("momo", 399)).toEqual({ price: 399, charge: 12, total: 411 });
  });
  it("lets a wallet pay only when the balance covers the whole total", () => {
    expect(walletCovers(399, 399)).toBe(true);
    expect(walletCovers(398, 399)).toBe(false);
  });
});

describe("delivery notices", () => {
  it("shows each network its own approved notice and nothing when left blank", () => {
    const notices = parseDeliveryNotices({ mtn: "MTN notice", telecel: "", airteltigo: "AT notice" });
    expect(noticeFor(notices, "mtn")).toBe("MTN notice");
    expect(noticeFor(notices, "telecel")).toBe("");
    expect(noticeFor(notices, "airteltigo")).toBe("AT notice");
  });
  it("falls back to the standing notices when the stored record is unusable", () => {
    expect(parseDeliveryNotices(null)).toEqual(defaultDeliveryNotices);
    expect(parseDeliveryNotices({ mtn: 42 })).toEqual(defaultDeliveryNotices);
  });
});

describe("general delivery tracker", () => {
  it("keeps only the documented fields and never the reseller's order list", () => {
    const tracker = parseDeliveryTracker({
      message: "Delivery scanner is actively checking orders...",
      scanner: { active: true, waiting: false, waitSeconds: 0 },
      stats: { checked: 45, delivered: 38, partial: 3, pending: 4, failed: 0 },
      lastDelivered: { trackingId: "1557392", summary: "Tracking #1557392 — delivered" },
      checkingNow: { summary: "Checking now: Batch #1557079" },
      yourOrders: { inCurrentBatch: [{ phone: "055****567", network: "YELLO" }] },
    });
    expect(tracker.scanner).toBe("active");
    expect(tracker.stats).toEqual([{ key: "checked", value: 45 }, { key: "delivered", value: 38 }, { key: "partial", value: 3 }, { key: "pending", value: 4 }, { key: "failed", value: 0 }]);
    expect(tracker.lastDelivered).toBe("Tracking #1557392 — delivered");
    expect(tracker.checkingNow).toBe("Checking now: Batch #1557079");
    expect(JSON.stringify(tracker)).not.toContain("055");
  });
  it("invents nothing when the provider leaves fields out", () => {
    expect(parseDeliveryTracker({ stats: { delivered: "many" } })).toEqual({ message: "", scanner: null, stats: [], lastDelivered: "", checkingNow: "" });
  });
});
