import { dataMart, dataMartConfigured } from "./datamart.server";
import { parseDeliveryTracker, type DeliveryTrackerResult } from "./delivery-tracker";

// One shared answer for all visitors, so page views never multiply calls to the provider.
const FRESH_MS = 30_000;
let cached: { at: number; result: DeliveryTrackerResult } | null = null;
let inFlight: Promise<DeliveryTrackerResult> | null = null;

async function load(): Promise<DeliveryTrackerResult> {
  const fetchedAt = new Date().toISOString();
  if (!dataMartConfigured()) return { available: false, reason: "not_configured", fetchedAt };
  try {
    const payload = await dataMart("delivery-tracker", { timeoutMs: 8000 });
    return { available: true, fetchedAt, tracker: parseDeliveryTracker(payload["data"]) };
  } catch (error) {
    console.error("Delivery tracker unavailable", error instanceof Error ? error.message : "");
    return { available: false, reason: "unreachable", fetchedAt };
  }
}

export async function readDeliveryTracker(): Promise<DeliveryTrackerResult> {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.result;
  inFlight ??= load().then((result) => {
    cached = { at: Date.now(), result };
    inFlight = null;
    return result;
  });
  return inFlight;
}
