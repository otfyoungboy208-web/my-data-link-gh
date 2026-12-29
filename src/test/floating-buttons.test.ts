import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCK, DEFAULT_WHATSAPP_DOCK, SUPPORT_WELCOME, WHATSAPP_HOVER, clampPoint, dockToPoint, initialWelcome, metrics, parseDock, pointToDock, separate,
  welcomeReducer, type WelcomeEvent,
} from "@/lib/floating-buttons";
import { parseFooterSettings } from "@/lib/footer-settings";

const run = (...events: WelcomeEvent[]) => events.reduce(welcomeReducer, initialWelcome);

describe("Support welcome message", () => {
  it("uses the agreed wording", () => {
    expect(SUPPORT_WELCOME).toBe("👋 MyDataLinkGH support is here!");
    expect(WHATSAPP_HOVER).toBe("🔔 Join 40K+ Community!");
  });
  it("shows briefly on the first arrival, then hides on its own", () => {
    expect(run({ type: "arrive", alreadyWelcomed: false }).bubble).toBe("auto");
    expect(run({ type: "arrive", alreadyWelcomed: false }, { type: "auto-timeout" }).bubble).toBe("none");
  });
  it("does not show on its own again during the same visit", () => {
    expect(run({ type: "arrive", alreadyWelcomed: true }).bubble).toBe("none");
  });
  it("shows while the pointer is over the icon and hides when it leaves", () => {
    expect(run({ type: "hover-start" }).bubble).toBe("hover");
    expect(run({ type: "hover-start" }, { type: "hover-end" }).bubble).toBe("none");
  });
  it("a late timer never hides or re-shows a hover message", () => {
    expect(run({ type: "arrive", alreadyWelcomed: false }, { type: "hover-start" }, { type: "auto-timeout" }).bubble).toBe("hover");
    expect(run({ type: "arrive", alreadyWelcomed: false }, { type: "hover-start" }, { type: "hover-end" }, { type: "auto-timeout" }).bubble).toBe("none");
  });
  it("hides when the chat opens and stays hidden after it closes", () => {
    const opened = run({ type: "arrive", alreadyWelcomed: false }, { type: "open-chat" });
    expect(opened).toMatchObject({ bubble: "none", chatOpen: true });
    const later: WelcomeEvent[] = [{ type: "close-chat" }, { type: "auto-timeout" }, { type: "arrive", alreadyWelcomed: true }];
    expect(later.reduce(welcomeReducer, opened)).toMatchObject({ bubble: "none", chatOpen: false });
  });
  it("stays hidden while the icon is being dragged", () => {
    expect(run({ type: "hover-start" }, { type: "drag-start" }, { type: "hover-start" }).bubble).toBe("none");
  });
});

describe("Floating button positions", () => {
  const [w, h] = [390, 800];
  it("starts in the bottom-right corner with WhatsApp above support", () => {
    const support = dockToPoint(DEFAULT_DOCK, w, h);
    const m = metrics(w, h);
    expect(support).toEqual({ x: w - m.size - 16, y: h - m.size - 16 });
    const whatsapp = dockToPoint(DEFAULT_WHATSAPP_DOCK, w, h);
    expect(whatsapp).toEqual({ x: support.x, y: support.y - m.size - 12 });
    expect(separate(support, whatsapp, w, h)).toEqual(whatsapp);
  });
  it("keeps a dragged button on screen and below the page header", () => {
    expect(clampPoint({ x: -200, y: -200 }, w, h)).toEqual({ x: 16, y: 88 });
    const far = clampPoint({ x: 5000, y: 5000 }, w, h);
    expect(far.x + metrics(w, h).size).toBeLessThanOrEqual(w - 16);
    expect(far.y + metrics(w, h).size).toBeLessThanOrEqual(h - 16);
  });
  it("settles a dropped button on the nearest edge", () => {
    expect(pointToDock({ x: 60, y: 300 }, w, h).side).toBe("left");
    expect(pointToDock({ x: 300, y: 300 }, w, h).side).toBe("right");
    expect(dockToPoint(pointToDock({ x: 60, y: 300 }, w, h), w, h)).toEqual({ x: 16, y: 300 });
  });
  it("never leaves one button on top of the other", () => {
    const fixed = { x: 16, y: 88 };
    const moved = separate(fixed, { x: 16, y: 90 }, w, h);
    expect(Math.abs(moved.y - fixed.y)).toBeGreaterThanOrEqual(metrics(w, h).size);
    expect(moved.y).toBeGreaterThanOrEqual(88);
    expect(separate(fixed, { x: 326, y: 88 }, w, h)).toEqual({ x: 326, y: 88 });
  });
  it("ignores an unreadable remembered position", () => {
    expect(parseDock("not json")).toEqual(DEFAULT_DOCK);
    expect(parseDock('{"side":"middle","y":0.5}')).toEqual(DEFAULT_DOCK);
    expect(parseDock('{"side":"left","y":7}')).toEqual({ side: "left", y: 1 });
  });
  it("keeps footer details saved before the community link existed", () => {
    const footer = parseFooterSettings({ whatsappUrl: "https://wa.me/233240000000" });
    expect(footer.whatsappUrl).toBe("https://wa.me/233240000000");
    expect(footer.whatsappCommunityUrl).toBe("");
  });
});
