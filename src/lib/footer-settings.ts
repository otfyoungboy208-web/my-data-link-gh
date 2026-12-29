import { z } from "zod";

/** Key of the footer record in the existing website settings storage. */
export const FOOTER_SETTINGS_KEY = "footer";

const link = z.object({
  label: z.string().trim().min(1, "Give every link a label").max(60),
  href: z
    .string()
    .trim()
    .max(300)
    .regex(/^(\/(?!\/)|https:\/\/)/, "Links must start with / or https://"),
});
/** Blank, or a full https:// address. */
const optionalUrl = z
  .string()
  .trim()
  .max(300)
  .refine(
    (value) => value === "" || /^https:\/\/\S+$/.test(value),
    "Enter a full address starting with https://",
  );

export const footerSettingsSchema = z.object({
  logoUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      (value) => value === "" || /^(\/(?!\/)|https:\/\/)\S*$/.test(value),
      "Enter an image address starting with / or https://",
    ),
  description: z.string().trim().min(10, "Write at least 10 characters").max(400),
  supportEmail: z.string().trim().email("Enter a valid email address").max(200),
  whatsappUrl: optionalUrl,
  /** Invite link opened by the floating WhatsApp Community button. Blank falls back to the WhatsApp link. */
  whatsappCommunityUrl: optionalUrl,
  location: z.string().trim().min(2, "Enter a location").max(120),
  hours: z.string().trim().min(2, "Enter your opening hours").max(120),
  quickLinks: z.array(link).max(8),
  networkLinks: z.array(link).max(8),
  copyright: z.string().trim().min(2, "Enter the copyright line").max(160),
  facebookUrl: optionalUrl,
  instagramUrl: optionalUrl,
  xUrl: optionalUrl,
  tiktokUrl: optionalUrl,
});
export type FooterSettings = z.infer<typeof footerSettingsSchema>;
export type FooterLink = z.infer<typeof link>;

export const defaultFooterSettings: FooterSettings = {
  logoUrl: "/logo.png",
  description:
    "Your Trusted Data Marketplace. Affordable MTN, Telecel and AirtelTigo bundles with secure payment and clear order tracking.",
  supportEmail: "support@mydatalinkgh.com",
  whatsappUrl: "",
  whatsappCommunityUrl: "",
  location: "Ghana",
  hours: "Monday–Sunday, 8:00 AM–9:00 PM",
  quickLinks: [
    { label: "Buy data", href: "/marketplace" },
    { label: "Track an order", href: "/track-order" },
    { label: "About us", href: "/about" },
    { label: "FAQs", href: "/faq" },
    { label: "Terms & conditions", href: "/terms" },
    { label: "Privacy policy", href: "/privacy" },
  ],
  networkLinks: [
    { label: "MTN bundles", href: "/networks/mtn" },
    { label: "Telecel bundles", href: "/networks/telecel" },
    { label: "AirtelTigo bundles", href: "/networks/airteltigo" },
  ],
  copyright: "My Data Link GH. All rights reserved.",
  facebookUrl: "",
  instagramUrl: "",
  xUrl: "",
  tiktokUrl: "",
};

/** Reads a stored footer record. Anything missing or invalid falls back to the defaults as a whole. */
export function parseFooterSettings(value: unknown): FooterSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaultFooterSettings;
  const parsed = footerSettingsSchema.safeParse({
    ...defaultFooterSettings,
    ...(value as Record<string, unknown>),
  });
  return parsed.success ? parsed.data : defaultFooterSettings;
}
