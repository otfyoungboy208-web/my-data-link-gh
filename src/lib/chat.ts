// Support chat shapes and rules shared by the browser and the server.
export const CHAT_MESSAGE_MAX = 2000;
export const SUPPORT_ONLINE_WINDOW_MS = 150_000;
export const SUPPORT_PRESENCE_KEY = "support_presence";

export type ChatStatus = "open" | "pending" | "resolved" | "closed";
export interface ChatMessage {
  id: string;
  role: "customer" | "admin";
  message: string;
  createdAt: string;
}
export interface ChatView {
  id: string;
  reference: string;
  status: ChatStatus;
  name: string;
  messages: ChatMessage[];
  /** When the support team last opened the conversation; customer messages up to here are "Seen". */
  adminLastReadAt: string | null;
  customerLastReadAt: string | null;
}

/** The team counts as online while an administrator has had the support inbox open recently. */
export function isSupportOnline(
  lastSeenAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastSeenAt) return false;
  const seen = Date.parse(lastSeenAt);
  if (Number.isNaN(seen)) return false;
  const age = now.getTime() - seen;
  return age >= -60_000 && age <= SUPPORT_ONLINE_WINDOW_MS;
}

/** Messages from the other side that arrived after the reader last opened the conversation. */
export function unreadCount(
  messages: ChatMessage[],
  reader: "customer" | "admin",
  lastReadAt: string | null,
): number {
  const other = reader === "customer" ? "admin" : "customer";
  const since = lastReadAt ? Date.parse(lastReadAt) : 0;
  return messages.filter((m) => m.role === other && Date.parse(m.createdAt) > since).length;
}

export function chatStatusLabel(status: ChatStatus, viewer: "customer" | "admin"): string {
  if (status === "resolved") return "Resolved";
  if (status === "closed") return "Closed";
  if (status === "pending")
    return viewer === "customer" ? "Support replied" : "Waiting for customer";
  return viewer === "customer" ? "Waiting for support" : "Needs a reply";
}
