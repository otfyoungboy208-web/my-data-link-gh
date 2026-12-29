// Rules for the two floating buttons (WhatsApp Community and Customer Support):
// where they may sit, how a dropped button docks, and when the support welcome message shows.

export type Side = "left" | "right";
/** A resting place: which edge, and how far down the free height (0 = top, 1 = bottom). */
export type Dock = { side: Side; y: number; /** Whole button places above that spot. */ lift?: number };
export type Point = { x: number; y: number };

export const SUPPORT_WELCOME = "👋 MyDataLinkGH support is here!";
export const WHATSAPP_HOVER = "🔔 Join 40K+ Community!";
/** How long the welcome message stays on a customer's first arrival. */
export const WELCOME_VISIBLE_MS = 4000;
export const WELCOME_SEEN_KEY = "mdl-support-welcome-seen";
export const DOCK_KEYS = { support: "mdl-fab-support", whatsapp: "mdl-fab-whatsapp" } as const;
export const DEFAULT_DOCK: Dock = { side: "right", y: 1 };
/** WhatsApp starts one place above the support button, and stays there when support is moved away. */
export const DEFAULT_WHATSAPP_DOCK: Dock = { side: "right", y: 1, lift: 1 };
/** Pointer travel below this many pixels is a tap, not a drag. */
export const DRAG_THRESHOLD_PX = 6;

/** Button size and the area it may occupy: clear of the page header and of the screen edges. */
export function metrics(width: number, height: number) {
  const size = width < 640 ? 48 : 56;
  const margin = 16;
  const top = 88;
  return { size, margin, top, maxX: Math.max(margin, width - size - margin), maxY: Math.max(top, height - size - margin) };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Keeps a dragged button fully on screen and below the page header. */
export function clampPoint(point: Point, width: number, height: number): Point {
  const m = metrics(width, height);
  return { x: clamp(point.x, m.margin, m.maxX), y: clamp(point.y, m.top, m.maxY) };
}

export function dockToPoint(dock: Dock, width: number, height: number): Point {
  const m = metrics(width, height);
  return { x: dock.side === "left" ? m.margin : m.maxX, y: clamp(m.top + clamp(dock.y, 0, 1) * (m.maxY - m.top) - (dock.lift ?? 0) * (m.size + 12), m.top, m.maxY) };
}

/** A dropped button settles on the nearest screen edge, so it never rests on top of page content. */
export function pointToDock(point: Point, width: number, height: number): Dock {
  const m = metrics(width, height);
  const p = clampPoint(point, width, height);
  const range = m.maxY - m.top;
  return { side: p.x + m.size / 2 < width / 2 ? "left" : "right", y: range > 0 ? (p.y - m.top) / range : 1 };
}

/** Moves one button clear of the other when they would overlap. */
export function separate(fixed: Point, moving: Point, width: number, height: number): Point {
  const m = metrics(width, height);
  const gap = m.size + 12;
  if (Math.abs(fixed.x - moving.x) >= gap || Math.abs(fixed.y - moving.y) >= gap) return moving;
  const above = fixed.y - gap;
  const below = fixed.y + gap;
  const options = moving.y <= fixed.y ? [above, below] : [below, above];
  const y = options.find((value) => value >= m.top && value <= m.maxY) ?? clamp(above, m.top, m.maxY);
  return { x: moving.x, y };
}

/** Reads a remembered position; anything unreadable falls back to the default corner. */
export function parseDock(raw: string | null | undefined, fallback: Dock = DEFAULT_DOCK): Dock {
  if (!raw) return fallback;
  try {
    const value = JSON.parse(raw) as Partial<Dock> | null;
    if (!value || (value.side !== "left" && value.side !== "right")) return fallback;
    if (typeof value.y !== "number" || !Number.isFinite(value.y)) return fallback;
    return { side: value.side, y: clamp(value.y, 0, 1) };
  } catch {
    return fallback;
  }
}

/**
 * Support welcome message:
 * - first arrival of a visit: shown briefly, then hidden;
 * - desktop pointer over the icon: shown, hidden when the pointer leaves;
 * - chat opened, chat closed or the icon dragged: hidden, and never shown again on its own.
 */
export type WelcomeState = { bubble: "none" | "auto" | "hover"; chatOpen: boolean; dragging: boolean };
export type WelcomeEvent =
  | { type: "arrive"; alreadyWelcomed: boolean }
  | { type: "auto-timeout" }
  | { type: "hover-start" }
  | { type: "hover-end" }
  | { type: "drag-start" }
  | { type: "drag-end" }
  | { type: "open-chat" }
  | { type: "close-chat" };

export const initialWelcome: WelcomeState = { bubble: "none", chatOpen: false, dragging: false };

export function welcomeReducer(state: WelcomeState, event: WelcomeEvent): WelcomeState {
  switch (event.type) {
    case "arrive":
      return event.alreadyWelcomed || state.chatOpen ? state : { ...state, bubble: "auto" };
    case "auto-timeout":
      return state.bubble === "auto" ? { ...state, bubble: "none" } : state;
    case "hover-start":
      return state.chatOpen || state.dragging ? state : { ...state, bubble: "hover" };
    case "hover-end":
      return state.bubble === "hover" ? { ...state, bubble: "none" } : state;
    case "drag-start":
      return { ...state, bubble: "none", dragging: true };
    case "drag-end":
      return { ...state, dragging: false };
    case "open-chat":
      return { ...state, bubble: "none", chatOpen: true };
    case "close-chat":
      return { ...state, bubble: "none", chatOpen: false };
  }
}
