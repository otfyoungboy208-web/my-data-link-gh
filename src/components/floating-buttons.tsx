import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { Headphones, X } from "lucide-react";
import { footerQueryOptions } from "./site-footer";
import { SupportChatWindow } from "./support-chat-window";
import { cn } from "@/lib/utils";
import {
  DEFAULT_DOCK,
  DEFAULT_WHATSAPP_DOCK,
  DOCK_KEYS,
  DRAG_THRESHOLD_PX,
  SUPPORT_WELCOME,
  WELCOME_SEEN_KEY,
  WELCOME_VISIBLE_MS,
  WHATSAPP_HOVER,
  clampPoint,
  dockToPoint,
  initialWelcome,
  metrics,
  parseDock,
  pointToDock,
  separate,
  welcomeReducer,
  type Dock,
  type Point,
} from "@/lib/floating-buttons";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

type FabProps = {
  label: string;
  rest: Point;
  viewport: { width: number; height: number };
  message: string | null;
  className: string;
  children: ReactNode;
  onActivate: () => void;
  onDrop: (point: Point) => void;
  onHover?: (over: boolean) => void;
  onDragChange?: (dragging: boolean) => void;
};

/** A round button the customer can tap, or drag anywhere on screen. Hover only reacts to a real mouse pointer. */
function FloatingButton({ label, rest, viewport, message, className, children, onActivate, onDrop, onHover, onDragChange }: FabProps) {
  const drag = useRef<{ id: number; dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const [live, setLive] = useState<Point | null>(null);
  const point = live ?? rest;
  const { size } = metrics(viewport.width, viewport.height);
  const onRight = point.x + size / 2 >= viewport.width / 2;

  const finish = (event: React.PointerEvent, cancelled: boolean) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) return;
    swallowClick.current = true;
    window.setTimeout(() => { swallowClick.current = false; }, 0);
    setLive(null);
    onDragChange?.(false);
    if (!cancelled) onDrop(clampPoint({ x: event.clientX - current.dx, y: event.clientY - current.dy }, viewport.width, viewport.height));
  };

  return (
    <div
      className={cn("fixed z-40 select-none", !live && "transition-[left,top] duration-200 ease-out")}
      style={{ left: point.x, top: point.y, width: size, height: size }}
    >
      <button
        type="button"
        aria-label={label}
        style={{ touchAction: "none" }}
        className={cn(
          "flex h-full w-full items-center justify-center rounded-full shadow-lift outline-none ring-offset-2 ring-offset-background transition-transform focus-visible:ring-2 focus-visible:ring-ring",
          live ? "scale-110 cursor-grabbing" : "cursor-pointer hover:scale-105",
          className,
        )}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, dx: event.clientX - point.x, dy: event.clientY - point.y, sx: event.clientX, sy: event.clientY, moved: false };
        }}
        onPointerMove={(event) => {
          const current = drag.current;
          if (!current || current.id !== event.pointerId) return;
          if (!current.moved) {
            if (Math.hypot(event.clientX - current.sx, event.clientY - current.sy) < DRAG_THRESHOLD_PX) return;
            current.moved = true;
            onDragChange?.(true);
          }
          setLive(clampPoint({ x: event.clientX - current.dx, y: event.clientY - current.dy }, viewport.width, viewport.height));
        }}
        onPointerUp={(event) => finish(event, false)}
        onPointerCancel={(event) => finish(event, true)}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") onHover?.(true); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") onHover?.(false); }}
        onClick={(event) => {
          if (swallowClick.current) { swallowClick.current = false; event.preventDefault(); return; }
          onActivate();
        }}
        onKeyDown={(event) => {
          const steps: Record<string, Point> = { ArrowUp: { x: 0, y: -24 }, ArrowDown: { x: 0, y: 24 }, ArrowLeft: { x: -viewport.width, y: 0 }, ArrowRight: { x: viewport.width, y: 0 } };
          const step = steps[event.key];
          if (!step) return;
          event.preventDefault();
          onDrop(clampPoint({ x: point.x + step.x, y: point.y + step.y }, viewport.width, viewport.height));
        }}
      >
        {children}
      </button>
      {message && !live && (
        <span
          role="status"
          className={cn(
            "pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-navy px-4 py-2 text-sm font-semibold text-navy-foreground shadow-lift",
            onRight ? "right-full mr-3" : "left-full ml-3",
          )}
        >
          {message}
        </span>
      )}
    </div>
  );
}

function readStored(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function store(key: string, dock: Dock) {
  try { window.localStorage.setItem(key, JSON.stringify(dock)); } catch { /* private browsing: the position simply is not remembered */ }
}

/**
 * The WhatsApp Community and Customer Support buttons, shown on every public and customer page.
 * Each can be dragged on its own; a dropped button settles on the nearest screen edge, below the page header,
 * and its place is remembered on this device.
 */
export function FloatingButtons() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { data: footer } = useQuery(footerQueryOptions);
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null);
  const [docks, setDocks] = useState<{ support: Dock; whatsapp: Dock }>({ support: DEFAULT_DOCK, whatsapp: DEFAULT_WHATSAPP_DOCK });
  const [welcome, dispatch] = useReducer(welcomeReducer, initialWelcome);
  const [whatsappHover, setWhatsappHover] = useState(false);

  useEffect(() => {
    const measure = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    measure();
    setDocks({ support: parseDock(readStored(DOCK_KEYS.support)), whatsapp: parseDock(readStored(DOCK_KEYS.whatsapp), DEFAULT_WHATSAPP_DOCK) });
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // First arrival of this visit: show the welcome once, then hide it. Never repeated on its own.
  useEffect(() => {
    let alreadyWelcomed = false;
    try {
      alreadyWelcomed = window.sessionStorage.getItem(WELCOME_SEEN_KEY) === "1";
      window.sessionStorage.setItem(WELCOME_SEEN_KEY, "1");
    } catch { /* storage blocked: the welcome shows once for this page load */ }
    dispatch({ type: "arrive", alreadyWelcomed });
    const timer = window.setTimeout(() => dispatch({ type: "auto-timeout" }), WELCOME_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!viewport || pathname.startsWith("/admin")) return null;
  const { width, height } = viewport;
  const communityUrl = footer?.whatsappCommunityUrl || footer?.whatsappUrl || "";
  const supportPoint = dockToPoint(docks.support, width, height);
  const whatsappPoint = separate(supportPoint, dockToPoint(docks.whatsapp, width, height), width, height);

  const drop = (name: "support" | "whatsapp", point: Point) => {
    const other = name === "support" ? whatsappPoint : supportPoint;
    const settled = dockToPoint(pointToDock(point, width, height), width, height);
    const clear = communityUrl ? separate(other, settled, width, height) : settled;
    const dock = pointToDock(clear, width, height);
    setDocks((current) => ({ ...current, [name]: dock }));
    store(DOCK_KEYS[name], dock);
  };

  const chatOpen = welcome.chatOpen;
  // While the chat is open its button sits in the corner under the window and becomes the close button.
  const supportRest = chatOpen ? dockToPoint({ side: docks.support.side, y: 1 }, width, height) : supportPoint;

  return (
    <>
      {chatOpen && <SupportChatWindow side={docks.support.side} onClose={() => dispatch({ type: "close-chat" })} />}
      {communityUrl && !chatOpen && (
        <FloatingButton
          label="Join the MyDataLinkGH WhatsApp Community"
          rest={whatsappPoint}
          viewport={viewport}
          message={whatsappHover ? WHATSAPP_HOVER : null}
          className="bg-[#25D366] text-white"
          onActivate={() => { window.open(communityUrl, "_blank", "noopener,noreferrer"); }}
          onDrop={(point) => drop("whatsapp", point)}
          onHover={setWhatsappHover}
          onDragChange={(dragging) => { if (dragging) setWhatsappHover(false); }}
        >
          <WhatsAppIcon className="h-7 w-7" />
        </FloatingButton>
      )}
      <FloatingButton
        label={chatOpen ? "Close MyDataLinkGH customer support chat" : "Open MyDataLinkGH customer support chat"}
        rest={supportRest}
        viewport={viewport}
        message={welcome.bubble === "none" ? null : SUPPORT_WELCOME}
        className={chatOpen ? "z-[46] bg-navy text-navy-foreground" : "bg-primary text-primary-foreground"}
        onActivate={() => dispatch({ type: chatOpen ? "close-chat" : "open-chat" })}
        onDrop={(point) => { if (!chatOpen) drop("support", point); }}
        onHover={(over) => dispatch({ type: over ? "hover-start" : "hover-end" })}
        onDragChange={(dragging) => dispatch({ type: dragging ? "drag-start" : "drag-end" })}
      >
        {chatOpen ? <X className="h-6 w-6" /> : <Headphones className="h-6 w-6" />}
      </FloatingButton>
    </>
  );
}
