import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { audit } from "./admin.server";
import { requirePart4Admin } from "./part4-auth.server";
import { isMissingSchema, part4Admin } from "./part4-db.server";
import {
  CHAT_MESSAGE_MAX,
  SUPPORT_PRESENCE_KEY,
  isSupportOnline,
  unreadCount,
  type ChatMessage,
  type ChatStatus,
  type ChatView,
} from "./chat";

interface TicketRow {
  id: string;
  reference: string;
  user_id: string | null;
  customer_email: string;
  subject: string;
  status: ChatStatus;
  channel: "ticket" | "chat";
  guest_name: string | null;
  customer_last_read_at: string | null;
  admin_last_read_at: string | null;
  last_message_at: string | null;
  created_at: string;
}
interface MessageRow {
  id: string;
  ticket_id: string;
  sender_role: "customer" | "admin";
  message: string;
  created_at: string;
}

const UNAVAILABLE = "Live chat is not available yet. Please use the contact page.";
const messageSchema = z.string().trim().min(1, "Type a message first.").max(CHAT_MESSAGE_MAX);
const guestSchema = z.object({ id: z.string().uuid(), token: z.string().min(32).max(128) });

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const toMessage = (m: MessageRow): ChatMessage => ({
  id: m.id,
  role: m.sender_role,
  message: m.message,
  createdAt: m.created_at,
});

async function loadMessages(ticketId: string): Promise<ChatMessage[]> {
  const db = await part4Admin();
  const { data, error } = await db
    .from("support_messages")
    .select("id,ticket_id,sender_role,message,created_at")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as MessageRow[]).reverse().map(toMessage);
}

async function toView(ticket: TicketRow, name: string): Promise<ChatView> {
  return {
    id: ticket.id,
    reference: ticket.reference,
    status: ticket.status,
    name,
    messages: await loadMessages(ticket.id),
    adminLastReadAt: ticket.admin_last_read_at,
    customerLastReadAt: ticket.customer_last_read_at,
  };
}

/**
 * A conversation belongs to the signed-in customer who started it, or to the guest holding its secret
 * access token. Anything else is refused with the same message, so ids cannot be probed.
 */
async function authorizeChat(
  id: string,
  token: string | null,
  userId: string | null,
): Promise<TicketRow> {
  const db = await part4Admin();
  const { data, error } = await db
    .from("support_tickets")
    .select("*")
    .eq("id", id)
    .eq("channel", "chat")
    .maybeSingle();
  if (error) throw new Error(isMissingSchema(error) ? UNAVAILABLE : error.message);
  const ticket = data as TicketRow | null;
  const denied = new Error("This conversation is not available.");
  if (!ticket) throw denied;
  if (ticket.user_id) {
    if (!userId || ticket.user_id !== userId) throw denied;
    return ticket;
  }
  if (!token) throw denied;
  const { data: guest } = await db
    .from("support_chat_guests")
    .select("token_hash")
    .eq("ticket_id", id)
    .maybeSingle();
  if (!guest || !sameText(guest.token_hash as string, await sha256Hex(token))) throw denied;
  return ticket;
}

async function currentUserId(): Promise<string | null> {
  const { optionalUserId } = await import("./optional-auth.server");
  return optionalUserId();
}

/** Public: whether the support team is online right now. */
export const getSupportStatus = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const db = await part4Admin();
    const { data } = await db
      .from("website_settings")
      .select("value")
      .eq("key", SUPPORT_PRESENCE_KEY)
      .maybeSingle();
    const lastSeenAt = (data?.value as { lastSeenAt?: string } | null)?.lastSeenAt ?? null;
    return { online: isSupportOnline(lastSeenAt) };
  } catch {
    return { online: false };
  }
});

/** Returns the visitor's current conversation, if any, and records that they have read it. */
export const chatResume = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ guest: guestSchema.nullable(), markRead: z.boolean() }).parse(d),
  )
  .handler(async ({ data }): Promise<{ chat: ChatView | null; signedIn: boolean }> => {
    const userId = await currentUserId();
    const db = await part4Admin();
    let ticket: TicketRow | null = null;
    let name = "";
    if (userId) {
      const { data: rows, error } = await db
        .from("support_tickets")
        .select("*")
        .eq("user_id", userId)
        .eq("channel", "chat")
        .neq("status", "closed")
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw new Error(isMissingSchema(error) ? UNAVAILABLE : error.message);
      ticket = ((rows ?? [])[0] as TicketRow | undefined) ?? null;
      const { data: profile } = await db
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .maybeSingle();
      name = (profile?.full_name as string | undefined)?.trim() || "Customer";
    } else if (data.guest) {
      try {
        ticket = await authorizeChat(data.guest.id, data.guest.token, null);
      } catch (error) {
        if (error instanceof Error && error.message === UNAVAILABLE) throw error;
        ticket = null;
      }
      if (ticket?.status === "closed") ticket = null;
      name = ticket?.guest_name ?? "";
    }
    if (!ticket) return { chat: null, signedIn: Boolean(userId) };
    if (data.markRead) {
      const now = new Date().toISOString();
      await db.from("support_tickets").update({ customer_last_read_at: now }).eq("id", ticket.id);
      ticket.customer_last_read_at = now;
    }
    return { chat: await toView(ticket, name), signedIn: Boolean(userId) };
  });

/** Starts a conversation: on the customer's account when signed in, otherwise as a named guest. */
export const chatStart = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        name: z.string().trim().max(120),
        email: z.union([
          z.literal(""),
          z.string().trim().email("Enter a valid email or leave it blank.").max(200),
        ]),
        message: z.string().trim().max(CHAT_MESSAGE_MAX),
        trap: z.string().max(200),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ chat: ChatView; guestToken: string | null }> => {
    const userId = await currentUserId();
    const db = await part4Admin();
    let name = data.name;
    let email = data.email.toLowerCase();
    if (userId) {
      const { data: profile, error } = await db
        .from("profiles")
        .select("email,full_name,account_status")
        .eq("id", userId)
        .maybeSingle();
      if (error || !profile) throw new Error("Your account could not be loaded. Please retry.");
      if (profile.account_status !== "active")
        throw new Error("An active account is required to chat.");
      name = (profile.full_name as string).trim() || "Customer";
      email = profile.email as string;
    } else if (name.length < 2) throw new Error("Please tell us your name.");
    if (data.trap) throw new Error("Your message could not be sent. Please retry.");

    const now = new Date().toISOString();
    const { data: created, error } = await db
      .from("support_tickets")
      .insert({
        reference: `CHAT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        user_id: userId,
        customer_email: email,
        subject: "Live chat",
        channel: "chat",
        guest_name: userId ? null : name,
        last_message_at: now,
        customer_last_read_at: now,
      })
      .select("*")
      .single();
    if (error)
      throw new Error(
        isMissingSchema(error)
          ? UNAVAILABLE
          : "The conversation could not be started. Please retry.",
      );
    const ticket = created as TicketRow;
    let guestToken: string | null = null;
    if (!userId) {
      guestToken =
        crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      const { error: guestError } = await db
        .from("support_chat_guests")
        .insert({ ticket_id: ticket.id, token_hash: await sha256Hex(guestToken) });
      if (guestError) {
        await db.from("support_tickets").delete().eq("id", ticket.id);
        throw new Error("The conversation could not be started. Please retry.");
      }
    }
    const { error: messageError } = data.message
      ? await db.from("support_messages").insert({
          ticket_id: ticket.id,
          sender_id: userId,
          sender_role: "customer",
          message: data.message,
        })
      : { error: null };
    if (messageError) {
      await db.from("support_tickets").delete().eq("id", ticket.id);
      throw new Error("Your message could not be sent. Please retry.");
    }
    try {
      const { notifyOwner } = await import("@lovable.dev/email-js");
      await notifyOwner(
        {
          subject: "New My Data Link GH support chat",
          text: `Conversation: ${ticket.reference}\nFrom: ${name}${email ? ` <${email}>` : ""}\n\n${data.message}`,
          ...(email ? { replyTo: email } : {}),
        },
        { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `chat-${ticket.id}` },
      );
    } catch (notifyError) {
      console.error(
        "Support chat email notice failed",
        notifyError instanceof Error ? notifyError.message : notifyError,
      );
    }
    return { chat: await toView(ticket, name), guestToken };
  });

/** Sends a customer message. Writing to a resolved conversation reopens it. */
export const chatSend = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        token: z.string().min(32).max(128).nullable(),
        message: messageSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ chat: ChatView }> => {
    const userId = await currentUserId();
    const ticket = await authorizeChat(data.id, data.token, userId);
    if (ticket.status === "closed")
      throw new Error("This conversation is closed. Start a new one.");
    const db = await part4Admin();
    const { error } = await db.from("support_messages").insert({
      ticket_id: ticket.id,
      sender_id: ticket.user_id,
      sender_role: "customer",
      message: data.message,
    });
    if (error) throw new Error("Your message could not be sent. Please retry.");
    const now = new Date().toISOString();
    await db
      .from("support_tickets")
      .update({ status: "open", last_message_at: now, customer_last_read_at: now })
      .eq("id", ticket.id);
    ticket.status = "open";
    ticket.customer_last_read_at = now;
    let name = ticket.guest_name ?? "Customer";
    if (ticket.user_id) {
      const { data: profile } = await db
        .from("profiles")
        .select("full_name")
        .eq("id", ticket.user_id)
        .maybeSingle();
      name = (profile?.full_name as string | undefined)?.trim() || "Customer";
    }
    return { chat: await toView(ticket, name) };
  });

// ------------------------------------------------------------------------------------------------
// Administrator inbox
// ------------------------------------------------------------------------------------------------
export interface AdminConversationSummary {
  id: string;
  reference: string;
  channel: "ticket" | "chat";
  subject: string;
  status: ChatStatus;
  customerName: string;
  customerEmail: string;
  isGuest: boolean;
  lastMessage: string;
  lastMessageAt: string;
  unread: number;
}

async function customerNames(userIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!userIds.length) return names;
  const db = await part4Admin();
  const { data } = await db.from("profiles").select("id,full_name").in("id", userIds);
  for (const p of (data ?? []) as Array<{ id: string; full_name: string }>)
    names.set(p.id, p.full_name.trim());
  return names;
}

async function touchPresence() {
  const db = await part4Admin();
  await db.from("website_settings").upsert({
    key: SUPPORT_PRESENCE_KEY,
    value: { lastSeenAt: new Date().toISOString() },
    description:
      "When an administrator last had the support inbox open (drives the chat online status)",
  });
}

export const adminListConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ filter: z.enum(["active", "resolved", "all"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    let query = db.from("support_tickets").select("*");
    if (data.filter === "active") query = query.in("status", ["open", "pending"]);
    if (data.filter === "resolved") query = query.in("status", ["resolved", "closed"]);
    const { data: rows, error } = await query
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      if (isMissingSchema(error))
        return { ready: false as const, conversations: [] as AdminConversationSummary[] };
      throw new Error(error.message);
    }
    await touchPresence();
    const tickets = (rows ?? []) as TicketRow[];
    const byTicket = new Map<string, ChatMessage[]>();
    if (tickets.length) {
      const { data: messages, error: messageError } = await db
        .from("support_messages")
        .select("id,ticket_id,sender_role,message,created_at")
        .in(
          "ticket_id",
          tickets.map((t) => t.id),
        )
        .order("created_at", { ascending: false })
        .limit(3000);
      if (messageError) throw new Error(messageError.message);
      for (const m of (messages ?? []) as MessageRow[]) {
        const list = byTicket.get(m.ticket_id) ?? [];
        list.push(toMessage(m));
        byTicket.set(m.ticket_id, list);
      }
    }
    const names = await customerNames([
      ...new Set(tickets.map((t) => t.user_id).filter((id): id is string => Boolean(id))),
    ]);
    const conversations: AdminConversationSummary[] = tickets.map((t) => {
      const messages = byTicket.get(t.id) ?? [];
      const latest = messages[0];
      return {
        id: t.id,
        reference: t.reference,
        channel: t.channel,
        subject: t.subject,
        status: t.status,
        customerName: (t.user_id ? names.get(t.user_id) : t.guest_name) || "Customer",
        customerEmail: t.customer_email,
        isGuest: !t.user_id,
        lastMessage: latest?.message.slice(0, 140) ?? "",
        lastMessageAt: latest?.createdAt ?? t.last_message_at ?? t.created_at,
        unread: unreadCount(messages, "admin", t.admin_last_read_at),
      };
    });
    return { ready: true as const, conversations };
  });

export const adminGetConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    const { data: row, error } = await db
      .from("support_tickets")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This conversation no longer exists.");
    const ticket = row as TicketRow;
    const now = new Date().toISOString();
    await db.from("support_tickets").update({ admin_last_read_at: now }).eq("id", ticket.id);
    await touchPresence();
    const names = await customerNames(ticket.user_id ? [ticket.user_id] : []);
    return {
      id: ticket.id,
      reference: ticket.reference,
      channel: ticket.channel,
      subject: ticket.subject,
      status: ticket.status,
      customerName: (ticket.user_id ? names.get(ticket.user_id) : ticket.guest_name) || "Customer",
      customerEmail: ticket.customer_email,
      customerId: ticket.user_id,
      isGuest: !ticket.user_id,
      createdAt: ticket.created_at,
      customerLastReadAt: ticket.customer_last_read_at,
      messages: await loadMessages(ticket.id),
    };
  });

export const adminReplyConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), message: messageSchema }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    const { data: row, error } = await db
      .from("support_tickets")
      .select("id,user_id,status")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This conversation no longer exists.");
    if (row.status === "closed")
      throw new Error("This conversation is closed. Reopen it before replying.");
    const { error: messageError } = await db.from("support_messages").insert({
      ticket_id: data.id,
      sender_id: context.userId,
      sender_role: "admin",
      message: data.message,
    });
    if (messageError) throw new Error(messageError.message);
    const now = new Date().toISOString();
    await db
      .from("support_tickets")
      .update({ status: "pending", last_message_at: now, admin_last_read_at: now })
      .eq("id", data.id);
    if (row.user_id)
      await db.from("notifications").insert({
        user_id: row.user_id,
        title: "Support replied",
        message: "There is a new reply in your support conversation.",
        kind: "support",
      });
    return { ok: true };
  });

export const adminSetConversationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), status: z.enum(["open", "resolved"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    const { data: updated, error } = await db
      .from("support_tickets")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!updated?.length) throw new Error("This conversation no longer exists.");
    await audit(
      context.userId,
      data.status === "resolved" ? "admin.support.resolve" : "admin.support.reopen",
      "support_ticket",
      data.id,
    );
    return { ok: true };
  });
