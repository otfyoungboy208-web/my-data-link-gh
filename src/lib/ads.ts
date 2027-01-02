// Advertisement rules shared by the browser and the server.
import { z } from "zod";

export const AD_PLACEMENTS = [
  { id: "home", label: "Home page", hint: "Banner near the top of the public home page." },
  {
    id: "marketplace",
    label: "Buy data pages",
    hint: "Banner above the network and bundle lists.",
  },
  {
    id: "dashboard",
    label: "Customer dashboard",
    hint: "Banner under the dashboard welcome area.",
  },
  {
    id: "site_bottom",
    label: "Above the footer",
    hint: "Banner above the footer on customer pages.",
  },
] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number]["id"];
const placementIds = AD_PLACEMENTS.map((p) => p.id) as [AdPlacement, ...AdPlacement[]];

export const AD_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const AD_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AdImageType = (typeof AD_IMAGE_TYPES)[number];
export const AD_BUCKET = "advertisements";

export interface PublicAd {
  id: string;
  title: string;
  description: string;
  destinationUrl: string;
  imageUrl: string | null;
  placements: AdPlacement[];
}

/** Destinations are a page on this site ("/marketplace") or a full https address. Nothing else. */
export function isSafeDestination(value: string): boolean {
  if (value === "") return true;
  if ([...value].some((c) => c.charCodeAt(0) <= 32 || c.charCodeAt(0) === 127 || c === "\\"))
    return false;
  if (value.startsWith("/")) return !value.startsWith("//") && !value.includes("\\");
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** An advertisement shows only while it is switched on and the current time is inside its dates. */
export function isAdLive(
  ad: { is_active: boolean; starts_at: string | null; ends_at: string | null },
  now: Date = new Date(),
): boolean {
  if (!ad.is_active) return false;
  if (ad.starts_at && new Date(ad.starts_at).getTime() > now.getTime()) return false;
  if (ad.ends_at && new Date(ad.ends_at).getTime() <= now.getTime()) return false;
  return true;
}

export type AdScheduleLabel = "Live" | "Scheduled" | "Ended" | "Switched off";
export function adScheduleLabel(
  ad: { is_active: boolean; starts_at: string | null; ends_at: string | null },
  now: Date = new Date(),
): AdScheduleLabel {
  if (!ad.is_active) return "Switched off";
  if (ad.starts_at && new Date(ad.starts_at).getTime() > now.getTime()) return "Scheduled";
  if (ad.ends_at && new Date(ad.ends_at).getTime() <= now.getTime()) return "Ended";
  return "Live";
}

/** Reads the real file type from the first bytes, so a renamed file cannot pass as an image. */
export function detectImageType(bytes: Uint8Array): AdImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "image/png";
  const ascii = (from: number, text: string) =>
    [...text].every((c, i) => bytes[from + i] === c.charCodeAt(0));
  if (bytes.length >= 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  return null;
}

const isoOrNull = z
  .string()
  .max(40)
  .nullable()
  .refine((v) => v === null || !Number.isNaN(Date.parse(v)), "Enter a valid date and time.");

export const adInputSchema = z
  .object({
    id: z.string().uuid().nullable(),
    title: z.string().trim().min(1, "Add a title.").max(120),
    description: z.string().trim().max(500),
    destinationUrl: z
      .string()
      .trim()
      .max(500)
      .refine(
        isSafeDestination,
        "Use a page on this site (starting with /) or a full https:// address.",
      ),
    placements: z.array(z.enum(placementIds)).max(placementIds.length),
    startsAt: isoOrNull,
    endsAt: isoOrNull,
    isActive: z.boolean(),
    /** New image as base64 (no data: prefix). Null keeps the current image. */
    imageBase64: z
      .string()
      .max(Math.ceil((AD_IMAGE_MAX_BYTES * 4) / 3) + 8, "The image must be 2 MB or smaller.")
      .nullable(),
    removeImage: z.boolean(),
  })
  .superRefine((ad, ctx) => {
    if (ad.startsAt && ad.endsAt && Date.parse(ad.endsAt) <= Date.parse(ad.startsAt))
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "The end date must be after the start date.",
      });
    if (ad.isActive && ad.placements.length === 0)
      ctx.addIssue({
        code: "custom",
        path: ["placements"],
        message: "Choose where the advertisement appears before switching it on.",
      });
  });
export type AdInput = z.infer<typeof adInputSchema>;
