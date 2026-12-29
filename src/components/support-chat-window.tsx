import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ChevronDown, LoaderCircle, SendHorizontal } from "lucide-react";
import { footerQueryOptions } from "./site-footer";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useAuth } from "@/hooks/auth-context";
import { recordsOptions, ticketOptions } from "@/lib/customer-queries";
import { createTicket, replyTicket, submitContact } from "@/lib/support.functions";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Side } from "@/lib/floating-buttons";

const BRAND = "MyDataLinkGH";
const GREETING = "Hi there! How can we help you today?";
/** The existing support desk needs enough detail to open a new conversation. */
const FIRST_MESSAGE_MIN = 10;

function LogoTile({ logo, className }: { logo: string; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1", className)}>
      <img src={logo} alt="" className="h-full w-full object-contain" />
    </span>
  );
}

function Intro({ logo, children }: { logo: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-2 pb-2 pt-6 text-center">
      <LogoTile logo={logo} className="h-16 w-16 rounded-2xl border shadow-sm" />
      <h3 className="mt-4 text-xl font-bold">{BRAND}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{GREETING}</p>
      {children}
    </div>
  );
}

function Bubble({ from, time, children }: { from: "support" | "customer"; time?: string; children: ReactNode }) {
  const mine = from === "customer";
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-6", mine ? "rounded-br-md bg-navy text-navy-foreground" : "rounded-bl-md border bg-card")}>
        <p className="whitespace-pre-wrap break-words">{children}</p>
        {time && <p className="mt-1 text-[11px] opacity-70">{time}</p>}
      </div>
    </div>
  );
}

function Composer({ value, onChange, onSend, pending, disabled, placeholder, hint }: { value: string; onChange: (value: string) => void; onSend: () => void; pending: boolean; disabled?: boolean; placeholder: string; hint?: string | null }) {
  return (
    <form className="border-t bg-card p-3" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
      {hint && <p className="mb-2 text-xs text-destructive" role="alert">{hint}</p>}
      <div className="flex items-center gap-2">
        <Input
          aria-label="Your message"
          className="h-12 rounded-2xl"
          placeholder={placeholder}
          value={value}
          maxLength={5000}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <Button type="submit" size="icon" className="h-12 w-12 shrink-0 rounded-xl bg-navy text-navy-foreground hover:bg-navy/90" disabled={pending || disabled} aria-label="Send message">
          {pending ? <LoaderCircle className="animate-spin" /> : <SendHorizontal />}
        </Button>
      </div>
    </form>
  );
}

function Messages({ children, watch }: { children: ReactNode; watch: unknown }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [watch]);
  return <div className="grid flex-1 content-start gap-3 overflow-y-auto bg-background p-4">{children}<div ref={end} /></div>;
}

/** Signed-in customers chat inside their existing support conversation; a first message opens a new one. */
function CustomerChat({ logo }: { logo: string }) {
  const client = useQueryClient();
  const tickets = useQuery(recordsOptions("support_tickets"));
  const open = tickets.data?.rows.find((row) => "subject" in row && !["closed", "resolved"].includes(row.status));
  const ticketId = open?.id ?? "";
  const conversation = useQuery({ ...ticketOptions(ticketId), enabled: Boolean(ticketId), refetchInterval: 15_000 });
  const [message, setMessage] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const create = useServerFn(createTicket);
  const reply = useServerFn(replyTicket);
  const send = useMutation({
    mutationFn: async (text: string) => {
      if (ticketId) await reply({ data: { id: ticketId, message: text } });
      else await create({ data: { subject: text.replace(/\s+/g, " ").slice(0, 60), message: text } });
    },
    onSuccess: () => setMessage(""),
    onError: (error) => setHint(error instanceof Error && error.message ? error.message : "Your message was not sent. Please try again."),
    onSettled: () => client.invalidateQueries({ queryKey: ["customer"] }),
  });
  const messages = conversation.data?.messages ?? [];
  const submit = () => {
    const text = message.trim();
    if (send.isPending) return;
    if (ticketId ? text.length < 2 : text.length < FIRST_MESSAGE_MIN) {
      setHint(ticketId ? "Type a message first." : `Please describe what you need in at least ${FIRST_MESSAGE_MIN} characters.`);
      return;
    }
    setHint(null);
    send.mutate(text);
  };
  return (
    <>
      <Messages watch={messages.length}>
        <Intro logo={logo} />
        {(tickets.isPending || (ticketId && conversation.isPending)) && <p className="text-center text-xs text-muted-foreground">Loading your conversation…</p>}
        {tickets.isError && <p className="text-center text-xs text-destructive">Your conversation could not be loaded. You can still send a message.</p>}
        {messages.map((item) => (
          <Bubble key={item.id} from={item.sender_role === "admin" ? "support" : "customer"} time={formatDate(item.created_at)}>{item.message}</Bubble>
        ))}
      </Messages>
      <Composer value={message} onChange={(value) => { setMessage(value); setHint(null); }} onSend={submit} pending={send.isPending} placeholder="Type your message…" hint={hint} />
      <p className="border-t bg-card px-4 py-2 text-center text-xs text-muted-foreground">
        {open && "reference" in open ? `Conversation ${open.reference} · ` : ""}
        <Link to="/support" className="font-semibold underline underline-offset-2">View all conversations</Link>
      </p>
    </>
  );
}

/** Visitors without an account start with their name and email, then leave a message; replies are sent by email. */
function GuestChat({ logo }: { logo: string }) {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [started, setStarted] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [startHint, setStartHint] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const submit = useServerFn(submitContact);
  const send = useMutation({
    mutationFn: (text: string) => submit({ data: { name: form.name.trim(), email: form.email.trim(), phone: "", message: text, trap: "" } }),
    onSuccess: (_result, text) => { setSent((current) => [...current, text]); setForm((current) => ({ ...current, message: "" })); },
    onError: () => setHint("Your message was not sent. Please try again."),
  });
  const start = () => {
    if (form.name.trim().length < 2) return setStartHint("Please enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setStartHint("Please enter a valid email address so we can reply to you.");
    setStartHint(null);
    setStarted(true);
  };
  const trySend = () => {
    const text = form.message.trim();
    if (send.isPending || !started) return;
    if (text.length < FIRST_MESSAGE_MIN) return setHint(`Please describe what you need in at least ${FIRST_MESSAGE_MIN} characters.`);
    setHint(null);
    send.mutate(text);
  };
  return (
    <>
      <Messages watch={sent.length}>
        <Intro logo={logo}>
          {!started && (
            <form className="mt-6 grid w-full max-w-[19rem] gap-3" onSubmit={(event) => { event.preventDefault(); start(); }} noValidate>
              <Input aria-label="Your name" className="h-12 rounded-2xl bg-card" placeholder="Your name" autoComplete="name" value={form.name} maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} />
              <Input aria-label="Your email" className="h-12 rounded-2xl bg-card" type="email" placeholder="Your email (for our reply)" autoComplete="email" value={form.email} maxLength={200} onChange={(event) => setForm({ ...form, email: event.target.value })} />
              {startHint && <p className="text-left text-xs text-destructive" role="alert">{startHint}</p>}
              <Button type="submit" className="h-12 rounded-xl bg-navy font-bold text-navy-foreground hover:bg-navy/90">Start Chat</Button>
            </form>
          )}
        </Intro>
        {sent.map((text, index) => <Bubble key={index} from="customer">{text}</Bubble>)}
        {sent.length > 0 && <Bubble from="support">Thank you, {form.name.trim()}. We have received your message and will reply to {form.email.trim()}.</Bubble>}
      </Messages>
      <Composer value={form.message} onChange={(value) => { setForm({ ...form, message: value }); setHint(null); }} onSend={trySend} pending={send.isPending} disabled={!started} placeholder={started ? "Type your message…" : "Enter your name above to start…"} hint={hint} />
      <p className="border-t bg-card px-4 py-2 text-center text-xs text-muted-foreground">
        Have an account? <Link to="/SignIn" className="font-semibold underline underline-offset-2">Sign in</Link> to follow replies here.
      </p>
    </>
  );
}

export function SupportChatWindow({ side, onClose }: { side: Side; onClose: () => void }) {
  const { user, loading } = useAuth();
  const { data: footer } = useQuery(footerQueryOptions);
  const logo = footer?.logoUrl || "/logo.png";
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <section
      role="dialog"
      aria-label="MyDataLinkGH support chat"
      className={cn(
        "fixed inset-x-3 bottom-[76px] z-[45] flex h-[36rem] max-h-[calc(100dvh-92px)] flex-col overflow-hidden rounded-3xl border bg-card shadow-lift sm:inset-x-auto sm:bottom-[84px] sm:max-h-[calc(100dvh-100px)] sm:w-[24rem]",
        side === "left" ? "sm:left-4" : "sm:right-4",
      )}
    >
      <header className="flex items-center gap-3 bg-navy px-5 py-4 text-navy-foreground">
        <LogoTile logo={logo} className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold">{BRAND}</h2>
          <p className="flex items-center gap-1.5 text-xs text-navy-foreground/80"><span className="h-2 w-2 rounded-full bg-success" />Online</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Minimise support chat" className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25"><ChevronDown className="h-5 w-5" /></button>
      </header>
      {loading ? <div className="flex flex-1 items-center justify-center"><LoaderCircle className="animate-spin text-muted-foreground" /></div> : user ? <CustomerChat logo={logo} /> : <GuestChat logo={logo} />}
    </section>
  );
}
