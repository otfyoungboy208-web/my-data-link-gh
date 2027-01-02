import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCheck,
  ChevronDown,
  LoaderCircle,
  MessageCircle,
  RefreshCw,
  SendHorizontal,
  WifiOff,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/auth-context";
import { chatResume, chatSend, chatStart, getSupportStatus } from "@/lib/chat.functions";
import { CHAT_MESSAGE_MAX, chatStatusLabel, unreadCount, type ChatView } from "@/lib/chat";
import { cn } from "@/lib/utils";

const GUEST_KEY = "mdl:support-chat";
type Guest = { id: string; token: string };

function readGuest(): Guest | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null") as Guest | null;
    return value && typeof value.id === "string" && typeof value.token === "string" ? value : null;
  } catch {
    return null;
  }
}
function writeGuest(value: Guest | null) {
  try {
    if (value) window.localStorage.setItem(GUEST_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(GUEST_KEY);
  } catch {
    /* private browsing: the conversation lasts until the page is closed */
  }
}
const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("en-GH", { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat("en-GH", { weekday: "short", day: "numeric", month: "short" }).format(
    new Date(iso),
  );

/** Floating customer support chat. Conversations are stored on the server and answered from the admin dashboard. */
export function SupportChat() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [guest, setGuest] = useState<Guest | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [trap, setTrap] = useState("");
  const [draft, setDraft] = useState("");
  const [online, setOnline] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    setGuest(readGuest());
    setReady(true);
    setOnline(navigator.onLine);
  }, []);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const identity = user ? `user:${user.id}` : guest ? `guest:${guest.id}` : "none";
  const chatKey = ["support-chat", identity] as const;
  const enabled = ready && !loading && (Boolean(user) || Boolean(guest));
  const chatQuery = useQuery({
    queryKey: chatKey,
    queryFn: () => chatResume({ data: { guest: user ? null : guest, markRead: openRef.current } }),
    enabled,
    refetchInterval: open ? 4000 : 25000,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
  const status = useQuery({
    queryKey: ["support-status"],
    queryFn: () => getSupportStatus(),
    enabled: open,
    refetchInterval: open ? 30000 : false,
    staleTime: 15000,
  });
  const chat: ChatView | null = chatQuery.data?.chat ?? null;

  // A guest conversation the server no longer recognises (for example, closed) is forgotten here too.
  useEffect(() => {
    if (!user && guest && chatQuery.isSuccess && !chatQuery.data.chat) {
      writeGuest(null);
      setGuest(null);
    }
  }, [user, guest, chatQuery.isSuccess, chatQuery.data]);

  // Signed-in customers also get replies pushed live; the timed refresh above covers everyone else.
  const chatId = chat?.id;
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !chatId) return;
    const channel = supabase
      .channel(`support-chat-${chatId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `ticket_id=eq.${chatId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["support-chat"] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, chatId, queryClient]);

  const refetch = chatQuery.refetch;
  useEffect(() => {
    if (open && enabled) refetch();
  }, [open, enabled, refetch]);
  const count = chat?.messages.length ?? 0;
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, count]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const start = useMutation({
    mutationFn: (message: string) =>
      chatStart({ data: { name: name.trim(), email: email.trim(), message, trap } }),
    onSuccess: (result) => {
      setDraft("");
      if (result.guestToken) {
        const next = { id: result.chat.id, token: result.guestToken };
        writeGuest(next);
        setGuest(next);
        queryClient.setQueryData(["support-chat", `guest:${next.id}`], {
          chat: result.chat,
          signedIn: false,
        });
      } else queryClient.setQueryData(chatKey, { chat: result.chat, signedIn: true });
    },
  });
  const send = useMutation({
    mutationFn: (message: string) =>
      chatSend({ data: { id: chat!.id, token: user ? null : (guest?.token ?? null), message } }),
    onSuccess: (result) => {
      setDraft("");
      queryClient.setQueryData(chatKey, { chat: result.chat, signedIn: Boolean(user) });
    },
  });
  const busy = start.isPending || send.isPending;
  const failure = start.error ?? send.error;
  const needsName = !user && !chat;
  const canStart = !needsName || name.trim().length >= 2;

  const submit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const message = draft.trim();
      if (!message || busy || !online) return;
      if (chat) send.mutate(message);
      else if (canStart) start.mutate(message);
    },
    [draft, busy, online, chat, canStart, send, start],
  );

  const unread =
    chat && !open ? unreadCount(chat.messages, "customer", chat.customerLastReadAt) : 0;
  const supportOnline = status.data?.online ?? false;
  const loadingChat = enabled && chatQuery.isPending;

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="Customer support chat"
          data-testid="support-chat-panel"
          className="fixed inset-x-2 bottom-[5.25rem] z-50 flex max-h-[min(36rem,calc(100dvh-6.5rem))] flex-col overflow-hidden rounded-3xl border bg-card shadow-lift sm:inset-x-auto sm:right-5 sm:w-[23.5rem]"
        >
          <header className="flex items-center gap-3 bg-navy px-4 py-3.5 text-navy-foreground">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-card p-1">
              <img src="/logo.png" alt="" className="h-full w-full object-contain" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-extrabold">My Data Link GH</p>
              <p className="flex items-center gap-1.5 text-xs" data-testid="support-status">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    status.isPending
                      ? "bg-white/40"
                      : supportOnline
                        ? "bg-[oklch(0.75_0.19_150)]"
                        : "bg-white/50",
                  )}
                  aria-hidden="true"
                />
                {status.isPending
                  ? "Checking…"
                  : supportOnline
                    ? "Online"
                    : "Offline — we'll reply as soon as we're back"}
              </p>
            </div>
            <button
              type="button"
              aria-label="Minimise chat"
              onClick={() => setOpen(false)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 transition-colors hover:bg-white/25"
            >
              <ChevronDown size={20} />
            </button>
          </header>

          {!online && (
            <p
              role="status"
              className="flex items-center gap-2 bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive"
            >
              <WifiOff size={14} />
              You are offline. Messages will send when you reconnect.
            </p>
          )}

          <div
            ref={listRef}
            className="min-h-0 flex-1 overflow-y-auto bg-[oklch(0.975_0.004_250)] px-4 py-4"
            aria-live="polite"
          >
            {loadingChat ? (
              <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                <LoaderCircle className="animate-spin" size={18} />
                Loading your conversation…
              </p>
            ) : chatQuery.isError && !chat ? (
              <div className="py-12 text-center">
                <p className="text-sm font-semibold">The chat could not be loaded</p>
                <p className="mt-1 text-xs text-muted-foreground">{chatQuery.error.message}</p>
                <button
                  type="button"
                  onClick={() => chatQuery.refetch()}
                  className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-4 text-sm font-semibold"
                >
                  <RefreshCw size={15} />
                  Try again
                </button>
              </div>
            ) : !chat ? (
              <div className="flex flex-col items-center py-6 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-card p-2 shadow-soft">
                  <img src="/logo.png" alt="" className="h-full w-full object-contain" />
                </span>
                <h2 className="mt-4 text-xl font-extrabold">My Data Link GH</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {user
                    ? "Hi there! Send us a message and we'll help you."
                    : "Hi there! How can we help you today?"}
                </p>
                {!user && (
                  <div className="mt-5 grid w-full gap-3">
                    <input
                      aria-label="Your name"
                      placeholder="Your name"
                      autoComplete="name"
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="h-12 w-full rounded-xl border bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <input
                      aria-label="Your email (optional)"
                      placeholder="Your email (optional)"
                      type="email"
                      autoComplete="email"
                      maxLength={200}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-12 w-full rounded-xl border bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <input
                      tabIndex={-1}
                      aria-hidden="true"
                      autoComplete="off"
                      value={trap}
                      onChange={(e) => setTrap(e.target.value)}
                      className="hidden"
                      name="company"
                    />
                    <button
                      type="button"
                      disabled={!canStart || busy || !online}
                      onClick={() => start.mutate(draft.trim())}
                      className="h-12 w-full rounded-xl bg-navy text-base font-bold text-navy-foreground transition-opacity disabled:opacity-50"
                    >
                      {start.isPending ? "Starting…" : "Start Chat"}
                    </button>
                    <p className="text-xs text-muted-foreground">
                      {!canStart ? "Enter your name to get started." : "Ready when you are."}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <ul className="grid gap-2.5">
                {!chat.messages.length && (
                  <li className="rounded-2xl bg-card p-4 text-sm leading-6">
                    Hi {chat.name}! How can we help you today? Type your message below.
                  </li>
                )}
                {chat.messages.map((m, index) => {
                  const mine = m.role === "customer";
                  const previous = chat.messages[index - 1];
                  const newDay = !previous || dayOf(previous.createdAt) !== dayOf(m.createdAt);
                  const seen =
                    mine &&
                    chat.adminLastReadAt !== null &&
                    Date.parse(chat.adminLastReadAt) >= Date.parse(m.createdAt);
                  return (
                    <li key={m.id} className="grid gap-2.5">
                      {newDay && (
                        <p className="text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {dayOf(m.createdAt)}
                        </p>
                      )}
                      <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                        <div
                          data-testid={mine ? "chat-message-customer" : "chat-message-admin"}
                          className={cn(
                            "max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 shadow-soft",
                            mine
                              ? "rounded-br-md bg-navy text-navy-foreground"
                              : "rounded-bl-md bg-card",
                          )}
                        >
                          {!mine && (
                            <p className="text-[11px] font-bold text-[oklch(0.55_0.16_60)]">
                              Support team
                            </p>
                          )}
                          <p className="whitespace-pre-wrap break-words">{m.message}</p>
                          <p
                            className={cn(
                              "mt-1 flex items-center justify-end gap-1 text-[10px]",
                              mine ? "text-navy-foreground/70" : "text-muted-foreground",
                            )}
                          >
                            <time dateTime={m.createdAt}>{timeOf(m.createdAt)}</time>
                            {mine &&
                              (seen ? (
                                <>
                                  <CheckCheck size={13} aria-hidden="true" />
                                  <span>Seen</span>
                                </>
                              ) : (
                                <>
                                  <Check size={13} aria-hidden="true" />
                                  <span>Sent</span>
                                </>
                              ))}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
                <li
                  className="pt-1 text-center text-[11px] text-muted-foreground"
                  data-testid="chat-status"
                >
                  {chat.reference} · {chatStatusLabel(chat.status, "customer")}
                  {chat.status === "resolved" ? " — send a message to reopen it" : ""}
                </li>
              </ul>
            )}
          </div>

          {failure && (
            <p
              role="alert"
              className="border-t bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive"
            >
              {failure.message}
            </p>
          )}
          <form onSubmit={submit} className="flex items-end gap-2 border-t bg-card p-3">
            <textarea
              aria-label="Message"
              rows={1}
              maxLength={CHAT_MESSAGE_MAX}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit(e);
                }
              }}
              placeholder={
                needsName && !canStart ? "Enter your name above to start…" : "Type your message…"
              }
              className="max-h-28 min-h-12 flex-1 resize-none rounded-2xl border bg-card px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!draft.trim() || busy || !online || (!chat && !canStart)}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-navy text-navy-foreground transition-opacity disabled:opacity-50"
            >
              {busy ? (
                <LoaderCircle className="animate-spin" size={19} />
              ) : (
                <SendHorizontal size={19} />
              )}
            </button>
          </form>
        </section>
      )}
      <button
        type="button"
        data-testid="support-chat-toggle"
        aria-label={
          open
            ? "Close support chat"
            : unread
              ? `Open support chat, ${unread} new ${unread === 1 ? "reply" : "replies"}`
              : "Open support chat"
        }
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="fixed bottom-5 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-navy text-navy-foreground shadow-lift transition-transform hover:scale-105 sm:right-5"
      >
        {open ? <X size={24} /> : <MessageCircle size={24} />}
        {unread > 0 && (
          <span
            data-testid="support-chat-unread"
            className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-bold text-destructive-foreground"
          >
            {unread}
          </span>
        )}
      </button>
    </>
  );
}
