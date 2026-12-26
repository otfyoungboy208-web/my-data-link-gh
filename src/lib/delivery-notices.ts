import { z } from "zod";

/** Key of the delivery notices record in the existing website settings storage. */
export const DELIVERY_NOTICES_KEY = "delivery_notices";

const notice = z.string().trim().max(300, "Keep each notice under 300 characters");
export const deliveryNoticesSchema = z.object({ mtn: notice, telecel: notice, airteltigo: notice });
export type DeliveryNotices = z.infer<typeof deliveryNoticesSchema>;

/** The delivery wording the checkout already showed before notices became editable. */
const STANDING_NOTICE = "Deliveries usually take 10 minutes to 24 hours.";
export const defaultDeliveryNotices: DeliveryNotices = {
  mtn: STANDING_NOTICE,
  telecel: STANDING_NOTICE,
  airteltigo: STANDING_NOTICE,
};

/** Reads a stored record. Anything missing or invalid falls back to the defaults as a whole. */
export function parseDeliveryNotices(value: unknown): DeliveryNotices {
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaultDeliveryNotices;
  const parsed = deliveryNoticesSchema.safeParse({ ...defaultDeliveryNotices, ...(value as Record<string, unknown>) });
  return parsed.success ? parsed.data : defaultDeliveryNotices;
}

/** The approved notice for a network page, or "" when the owner left it blank. */
export function noticeFor(notices: DeliveryNotices, networkSlug: string): string {
  const slug = networkSlug.toLowerCase();
  return slug.includes("mtn") ? notices.mtn : slug.includes("telecel") ? notices.telecel : notices.airteltigo;
}
