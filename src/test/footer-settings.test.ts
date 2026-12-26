import { describe, expect, it } from "vitest";
import {
  defaultFooterSettings,
  footerSettingsSchema,
  parseFooterSettings,
} from "@/lib/footer-settings";

describe("Footer settings", () => {
  it("uses the temporary contact details and a blank WhatsApp link until real ones are saved", () => {
    const footer = parseFooterSettings(undefined);
    expect(footer.supportEmail).toBe("support@mydatalinkgh.com");
    expect(footer.location).toBe("Ghana");
    expect(footer.hours).toBe("Monday–Sunday, 8:00 AM–9:00 PM");
    expect(footer.whatsappUrl).toBe("");
  });

  it("keeps saved details and fills in anything not saved yet", () => {
    const footer = parseFooterSettings({
      supportEmail: "help@example.com",
      whatsappUrl: "https://wa.me/233240000000",
    });
    expect(footer.supportEmail).toBe("help@example.com");
    expect(footer.whatsappUrl).toBe("https://wa.me/233240000000");
    expect(footer.networkLinks).toEqual(defaultFooterSettings.networkLinks);
  });

  it("falls back to the defaults when the stored record is not usable", () => {
    expect(parseFooterSettings({ supportEmail: "not-an-email" })).toEqual(defaultFooterSettings);
    expect(parseFooterSettings("broken")).toEqual(defaultFooterSettings);
  });

  it("rejects unsafe or malformed links before saving", () => {
    expect(
      footerSettingsSchema.safeParse({
        ...defaultFooterSettings,
        whatsappUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);
    expect(
      footerSettingsSchema.safeParse({
        ...defaultFooterSettings,
        quickLinks: [{ label: "Bad", href: "//evil.example" }],
      }).success,
    ).toBe(false);
    expect(footerSettingsSchema.safeParse(defaultFooterSettings).success).toBe(true);
  });
});
