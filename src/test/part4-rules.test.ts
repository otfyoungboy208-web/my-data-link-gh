import { describe, it, expect } from "vitest";
import { adInputSchema, detectImageType, isAdLive, isSafeDestination } from "../lib/ads";
import { isSupportOnline, unreadCount } from "../lib/chat";
import { adminNeedsSecondFactor, relyingPartyFor } from "../lib/passkey-rules";
const now = new Date("2026-12-27T12:00:00Z");
describe("Advertisement rules", () => {
  it("never displays inactive ads", () =>
    expect(isAdLive({ is_active: false, starts_at: null, ends_at: null }, now)).toBe(false));
  it("hides before start and at the end time", () => {
    expect(
      isAdLive({ is_active: true, starts_at: "2026-12-28T00:00:00Z", ends_at: null }, now),
    ).toBe(false);
    expect(isAdLive({ is_active: true, starts_at: null, ends_at: now.toISOString() }, now)).toBe(
      false,
    );
    expect(
      isAdLive(
        { is_active: true, starts_at: now.toISOString(), ends_at: "2026-12-28T00:00:00Z" },
        now,
      ),
    ).toBe(true);
  });
  it("accepts only local page links or https destinations", () => {
    expect(isSafeDestination("/marketplace")).toBe(true);
    expect(isSafeDestination("https://example.org")).toBe(true);
    for (const bad of [
      "javascript:alert(1)",
      "//example.org",
      "/\\example.org",
      "http://example.org",
      "data:text/html,hi",
    ])
      expect(isSafeDestination(bad)).toBe(false);
  });
  it("recognises uploaded image signatures and rejects text or svg", () => {
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toBe("image/jpeg");
    expect(detectImageType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe("image/png");
    expect(detectImageType(new TextEncoder().encode("RIFF0000WEBP"))).toBe("image/webp");
    expect(detectImageType(new TextEncoder().encode('<svg onload="alert(1)"/>'))).toBeNull();
  });
  it("rejects reversed dates and active ads with no placement", () => {
    const base = {
      id: null,
      title: "Offer",
      description: "",
      destinationUrl: "/marketplace",
      placements: ["home"],
      startsAt: null,
      endsAt: null,
      isActive: false,
      imageBase64: null,
      removeImage: false,
    };
    expect(adInputSchema.safeParse(base).success).toBe(true);
    expect(adInputSchema.safeParse({ ...base, isActive: true, placements: [] }).success).toBe(
      false,
    );
    expect(
      adInputSchema.safeParse({
        ...base,
        startsAt: "2026-12-29T00:00:00Z",
        endsAt: "2026-12-28T00:00:00Z",
      }).success,
    ).toBe(false);
  });
});
describe("Support chat", () => {
  it("online only with a recent inbox heartbeat", () => {
    expect(isSupportOnline(null, now)).toBe(false);
    expect(isSupportOnline("invalid", now)).toBe(false);
    expect(isSupportOnline("2026-12-27T11:59:00Z", now)).toBe(true);
    expect(isSupportOnline("2026-12-27T11:55:00Z", now)).toBe(false);
  });
  it("counts unread messages from the other side only", () => {
    const messages = [
      { id: "1", role: "customer" as const, message: "Help", createdAt: "2026-12-27T11:55:00Z" },
      { id: "2", role: "admin" as const, message: "Hello", createdAt: "2026-12-27T11:59:00Z" },
    ];
    expect(unreadCount(messages, "customer", null)).toBe(1);
    expect(unreadCount(messages, "admin", null)).toBe(1);
    expect(unreadCount(messages, "customer", "2026-12-27T12:00:00Z")).toBe(0);
  });
});
describe("Passkey origin binding", () => {
  it("accepts production and explicitly configured preview, not arbitrary origins", () => {
    const env = { NODE_ENV: "production", PASSKEY_ALLOWED_ORIGINS: "https://preview.example.org" };
    expect(relyingPartyFor("https://mydatalinkgh.vercel.app", env)?.rpId).toBe(
      "mydatalinkgh.vercel.app",
    );
    expect(relyingPartyFor("https://preview.example.org", env)?.rpId).toBe("preview.example.org");
    expect(relyingPartyFor("https://evil.example.org", env)).toBeNull();
    expect(relyingPartyFor(null, env)).toBeNull();
    expect(relyingPartyFor("http://localhost:8090", env)).toBeNull();
  });
  it("accepts localhost only in development and binds it to localhost", () =>
    expect(relyingPartyFor("http://localhost:8090", { NODE_ENV: "development" })).toEqual({
      origin: "http://localhost:8090",
      rpId: "localhost",
    }));
});

describe("Configured administrator verification", () => {
  it("keeps a configured verified factor mandatory after password or passkey sign-in", () => {
    expect(adminNeedsSecondFactor([{ status: "verified" }], "aal1")).toBe(true);
    expect(adminNeedsSecondFactor([{ status: "verified" }], undefined)).toBe(true);
    expect(adminNeedsSecondFactor([{ status: "verified" }], "aal2")).toBe(false);
  });
  it("does not create a new MFA requirement for an account without a verified factor", () => {
    expect(adminNeedsSecondFactor([], "aal1")).toBe(false);
    expect(adminNeedsSecondFactor([{ status: "unverified" }], "aal1")).toBe(false);
  });
});
