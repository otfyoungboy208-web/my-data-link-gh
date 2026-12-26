/**
 * The provider's general delivery tracker, reduced to the fields its documentation describes.
 * It covers the provider's whole delivery scan: it has no per-network figures, estimates or queues,
 * and the reseller's own order list is deliberately left out of what the public page receives.
 */
export interface DeliveryTracker {
  message: string;
  scanner: "active" | "waiting" | "idle" | null;
  stats: Array<{ key: "checked" | "delivered" | "partial" | "pending" | "failed"; value: number }>;
  lastDelivered: string;
  checkingNow: string;
}
export type DeliveryTrackerResult =
  | { available: true; fetchedAt: string; tracker: DeliveryTracker }
  | { available: false; reason: "not_configured" | "unreachable"; fetchedAt: string };

const STAT_KEYS = ["checked", "delivered", "partial", "pending", "failed"] as const;
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
function text(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 300) : "";
}

/** Keeps only what the provider actually sent. A missing field stays missing; nothing is filled in. */
export function parseDeliveryTracker(data: unknown): DeliveryTracker {
  const source = record(data);
  const scanner = record(source["scanner"]);
  const stats = record(source["stats"]);
  const hasScanner = typeof scanner["active"] === "boolean" || typeof scanner["waiting"] === "boolean";
  return {
    message: text(source["message"]),
    scanner: !hasScanner ? null : scanner["active"] === true ? "active" : scanner["waiting"] === true ? "waiting" : "idle",
    stats: STAT_KEYS.flatMap((key) => {
      const value = stats[key];
      return typeof value === "number" && Number.isFinite(value) && value >= 0 ? [{ key, value }] : [];
    }),
    lastDelivered: text(record(source["lastDelivered"])["summary"]),
    checkingNow: text(record(source["checkingNow"])["summary"]),
  };
}
