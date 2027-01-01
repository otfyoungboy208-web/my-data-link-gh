import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowRight, CheckCircle2, CircleAlert, Clock3, LoaderCircle, Smartphone, WalletCards, X } from "lucide-react";
import { z } from "zod";
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "./ui/dialog";
import { NetworkBadge } from "./network-badge";
import { cn } from "@/lib/utils";
import { formatGhs } from "@/lib/format";
import { checkoutQuote, walletCovers, type PaymentMethod } from "@/lib/checkout-quote";
import { deliveryNoticesOptions, walletBalanceOptions } from "@/lib/checkout-queries";
import { noticeFor } from "@/lib/delivery-notices";
import { feePercentLabel } from "@/lib/processing-fee";
import { networkMismatchWarning } from "@/lib/phone-network";
import { initializeOrderPayment, purchaseWithWallet } from "@/lib/payments.functions";
import { useAuth } from "@/hooks/auth-context";

export interface CheckoutBundle {
  id: string;
  name: string;
  size_label: string;
  price_pesewas: number;
  validity: string;
}

const phonePattern = /^0\d{9}$/;
const emailSchema = z.string().trim().email();
type Step = "recipient" | "method" | "confirm" | "done";

function bundleTone(slug: string) {
  return slug.includes("mtn") ? "bg-mtn text-[oklch(0.2_0.02_90)]" : slug.includes("telecel") ? "bg-telecel text-telecel-foreground" : "bg-navy text-navy-foreground";
}

/**
 * Checkout in popups: payment method, then a confirmation with the full amounts, then the result.
 * The recipient number comes from the bundle panel; pages without one ask for it as the first step.
 * Payment itself is unchanged: the wallet is debited by the server, MoMo goes through the Paystack page.
 */
export function CheckoutFlow({ bundle, networkName, networkSlug, initialPhone = "", onClose }: {
  bundle: CheckoutBundle;
  networkName: string;
  networkSlug: string;
  initialPhone?: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const initializePayment = useServerFn(initializeOrderPayment);
  const walletPurchase = useServerFn(purchaseWithWallet);
  const [phone, setPhone] = useState(initialPhone);
  const [step, setStep] = useState<Step>(phonePattern.test(initialPhone) ? "method" : "recipient");
  const [method, setMethod] = useState<PaymentMethod>("momo");
  const [email, setEmail] = useState("");
  const [orderReference, setOrderReference] = useState("");
  const [leaving, setLeaving] = useState(false);
  // One key for this checkout: a repeated tap or retry reaches the same order, never a second one.
  const idempotencyKey = useRef<string | null>(null);
  const paystackOrder = useRef<string | undefined>(undefined);

  const balance = useQuery({ ...walletBalanceOptions, enabled: Boolean(user) });
  const notices = useQuery(deliveryNoticesOptions);
  const walletQuote = checkoutQuote("wallet", bundle.price_pesewas);
  const momoQuote = checkoutQuote("momo", bundle.price_pesewas);
  const quote = method === "wallet" ? walletQuote : momoQuote;
  const walletShort = balance.data ? !walletCovers(balance.data.balancePesewas, walletQuote.total) : false;
  const resolvedEmail = user?.email ?? email;
  const emailReady = emailSchema.safeParse(resolvedEmail).success;
  const notice = notices.data ? noticeFor(notices.data, networkSlug) : "";
  const mismatch = networkMismatchWarning(phone, networkSlug);

  const payment = useMutation({
    mutationFn: async () => {
      if (!phonePattern.test(phone)) throw new Error("Enter a 10-digit number starting with 0");
      idempotencyKey.current ??= crypto.randomUUID();
      if (method === "wallet") {
        if (!user) throw new Error("Sign in to use your wallet");
        return walletPurchase({ data: { bundleId: bundle.id, recipientPhone: phone, idempotencyKey: idempotencyKey.current } });
      }
      return initializePayment({ data: {
        bundleId: bundle.id,
        recipientPhone: phone,
        customerEmail: emailSchema.parse(resolvedEmail),
        idempotencyKey: idempotencyKey.current,
        origin: window.location.origin,
        ...(paystackOrder.current ? { orderReference: paystackOrder.current } : {}),
      } });
    },
    onSuccess: (result) => {
      if ("authorizationUrl" in result) {
        paystackOrder.current = result.orderReference;
        setLeaving(true);
        window.location.href = result.authorizationUrl;
        return;
      }
      setOrderReference(result.reference);
      setStep("done");
      queryClient.invalidateQueries({ queryKey: ["customer"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
    },
  });
  const busy = payment.isPending || leaving;
  const failure = payment.isError ? (payment.error instanceof Error ? payment.error.message : "Please try again.") : "";

  function choose(next: PaymentMethod) {
    payment.reset();
    setMethod(next);
    setStep("confirm");
  }
  const close = () => { if (!busy) onClose(); };
  const closeButton = (tone: string) => <button type="button" aria-label="Close" onClick={close} disabled={busy} className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-50", tone)}><X className="h-5 w-5" /></button>;

  return (
    <Dialog open onOpenChange={(value) => { if (!value) close(); }}>
      <DialogPortal>
        <DialogOverlay className="bg-black/50 backdrop-blur-sm" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[92vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl bg-card shadow-lift focus:outline-none" onInteractOutside={(event) => { if (busy) event.preventDefault(); }} onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}>
          {step === "recipient" && <>
            <div className={cn("flex items-center gap-3 p-5", bundleTone(networkSlug))}>
              <NetworkBadge network={networkSlug} className="h-11 w-11" />
              <div className="min-w-0 flex-1"><DialogTitle className="text-lg font-bold">Buy {bundle.size_label}</DialogTitle><DialogDescription className="text-sm opacity-80">{networkName} Bundle · {formatGhs(bundle.price_pesewas)}</DialogDescription></div>
              {closeButton("bg-black/10")}
            </div>
            <form className="grid gap-3 p-5" onSubmit={(event) => { event.preventDefault(); if (phonePattern.test(phone)) setStep("method"); }}>
              <label htmlFor="checkout-recipient" className="text-sm font-semibold">Recipient phone number</label>
              <input id="checkout-recipient" inputMode="numeric" autoComplete="tel" placeholder="024 000 0000" maxLength={10} value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))} className="h-12 w-full rounded-xl border bg-muted/50 px-4 text-base font-semibold" />
              <p className="text-xs text-muted-foreground">Enter 10 digits, for example 0241234567.</p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <button type="button" onClick={close} className="h-12 rounded-xl bg-muted text-base font-bold">Cancel</button>
                <button type="submit" disabled={!phonePattern.test(phone)} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-navy text-base font-bold text-navy-foreground disabled:opacity-50">Continue<ArrowRight className="h-5 w-5" /></button>
              </div>
            </form>
          </>}

          {step === "method" && <>
            <div className={cn("flex items-center gap-3 p-5", bundleTone(networkSlug))}>
              <NetworkBadge network={networkSlug} className="h-11 w-11" />
              <div className="min-w-0 flex-1"><DialogTitle className="text-lg font-bold">Pay for {bundle.size_label}</DialogTitle><DialogDescription className="text-sm opacity-80">to {phone}</DialogDescription></div>
              {closeButton("bg-black/10")}
            </div>
            <div className="grid gap-3 p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Select payment method</p>
              {user ? <button type="button" disabled={walletShort} onClick={() => choose("wallet")} className="flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition-colors hover:border-success disabled:opacity-60 disabled:hover:border-border">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success"><WalletCards className="h-6 w-6" /></span>
                <span className="min-w-0 flex-1"><span className="block text-base font-bold">MyDataLinkGH Wallet</span><span className="block text-sm text-muted-foreground">{balance.isPending ? "Checking balance…" : balance.isError ? "Balance unavailable right now" : `Balance: ${formatGhs(balance.data.balancePesewas)}`}</span></span>
                <span className="shrink-0 text-right"><span className="block text-lg font-black text-success">{formatGhs(walletQuote.total)}</span><span className="block text-xs text-success">{walletShort ? "Not enough balance" : walletQuote.charge ? `incl. ${formatGhs(walletQuote.charge)} fee` : "No fee"}</span></span>
              </button> : <div className="flex w-full items-center gap-4 rounded-2xl border-2 border-dashed p-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success"><WalletCards className="h-6 w-6" /></span>
                <span className="min-w-0 flex-1"><span className="block text-base font-bold">MyDataLinkGH Wallet</span><span className="block text-sm text-muted-foreground">For account holders. <Link to="/SignIn" className="font-bold text-foreground underline underline-offset-2">Sign in</Link> to pay from your wallet.</span></span>
              </div>}
              {user && walletShort && <p className="-mt-1 text-sm text-muted-foreground">Your wallet does not cover this bundle. <Link to="/wallet" search={{ page: 1 }} className="font-bold text-foreground underline underline-offset-2">Top up your wallet</Link> or pay with MoMo Direct.</p>}
              <button type="button" onClick={() => choose("momo")} className="flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition-colors hover:border-mtn">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mtn/25 text-[oklch(0.45_0.12_75)]"><Smartphone className="h-6 w-6" /></span>
                <span className="min-w-0 flex-1"><span className="block text-base font-bold">MoMo Direct</span><span className="block text-sm text-muted-foreground">Pay with Mobile Money</span></span>
                <span className="shrink-0 text-right"><span className="block text-lg font-black text-[oklch(0.5_0.13_75)]">{formatGhs(momoQuote.total)}</span><span className="block text-xs text-[oklch(0.5_0.13_75)]">{momoQuote.charge ? `incl. ${formatGhs(momoQuote.charge)} fee (${feePercentLabel("momo")})` : "No fee"}</span></span>
              </button>
              <button type="button" onClick={close} className="mt-1 h-12 rounded-xl bg-muted text-base font-bold">Cancel</button>
            </div>
          </>}

          {step === "confirm" && <>
            <div className={cn("flex items-center gap-3 p-5", method === "wallet" ? "bg-success text-success-foreground" : "bg-navy text-navy-foreground")}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20">{method === "wallet" ? <WalletCards className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}</span>
              <div className="min-w-0 flex-1"><DialogTitle className="text-lg font-bold">{method === "wallet" ? "Confirm Wallet Payment" : "Confirm MoMo Payment"}</DialogTitle><DialogDescription className="sr-only">Check the bundle, recipient and total before you pay.</DialogDescription></div>
              {closeButton("bg-white/20")}
            </div>
            <form className="grid gap-3 p-5" onSubmit={(event) => { event.preventDefault(); if (!busy) payment.mutate(); }}>
              <div className={cn("flex items-center gap-4 rounded-2xl p-4", bundleTone(networkSlug))}>
                <NetworkBadge network={networkSlug} className="h-12 w-12" />
                <div className="min-w-0 flex-1"><p className="text-2xl font-black leading-none">{bundle.size_label}</p><p className="mt-1 text-sm opacity-80">{networkName} Bundle</p></div>
                <p className="shrink-0 text-2xl font-black">{formatGhs(quote.price)}</p>
              </div>
              <div className="rounded-2xl bg-muted/60 p-4"><p className="text-sm text-muted-foreground">Recipient</p><p className="mt-1 text-xl font-black tracking-wide">{phone}</p>{mismatch && <p role="alert" className="mt-2 flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{mismatch}</p>}</div>
              <dl className="grid gap-2 rounded-2xl bg-muted/60 p-4 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Network</dt><dd className="font-semibold">{networkName}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Bundle size</dt><dd className="font-semibold">{bundle.size_label}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Payment method</dt><dd className="font-semibold">{method === "wallet" ? "MyDataLinkGH Wallet" : "MoMo Direct"}</dd></div>
                <div className="flex justify-between gap-3 border-t pt-2"><dt className="text-muted-foreground">Bundle price</dt><dd className="font-semibold">{formatGhs(quote.price)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Processing fee{method === "momo" ? ` (${feePercentLabel("momo")})` : ""}</dt><dd className="font-semibold">{formatGhs(quote.charge)}</dd></div>
                <div className="flex justify-between gap-3 border-t pt-2 text-base"><dt className="font-bold">Total to pay</dt><dd className="font-black">{formatGhs(quote.total)}</dd></div>
                {method === "wallet" && balance.data && <div className="flex justify-between gap-3 text-xs text-muted-foreground"><dt>Wallet balance after payment</dt><dd>{formatGhs(Math.max(0, balance.data.balancePesewas - quote.total))}</dd></div>}
              </dl>
              <div className="rounded-2xl bg-muted/60 p-4">
                <p className="text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">Estimated delivery</p>
                <p className="mt-2 flex items-start gap-2 text-sm leading-6"><Clock3 className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" /><span>{notice || "No delivery estimate is set right now. Your order is marked delivered only once delivery is confirmed."}</span></p>
              </div>
              {method === "momo" && !user?.email && <div className="grid gap-2">
                <label htmlFor="checkout-email" className="text-sm font-semibold">Email for receipt and order tracking</label>
                <input id="checkout-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 w-full rounded-xl border bg-muted/50 px-4 text-base" />
              </div>}
              <div aria-live="polite">{failure && <p className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span><strong>Payment was not completed.</strong> {failure}</span></p>}</div>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => { if (!busy) { payment.reset(); setStep("method"); } }} disabled={busy} className="h-12 rounded-xl bg-muted text-base font-bold disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={busy || (method === "momo" && !emailReady)} className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-xl text-base font-bold disabled:opacity-50", method === "wallet" ? "bg-success text-success-foreground" : "bg-navy text-navy-foreground")}>{busy ? <><LoaderCircle className="h-5 w-5 animate-spin" />{leaving ? "Opening payment…" : "Processing…"}</> : `Pay ${formatGhs(quote.total)}`}</button>
              </div>
              <p className="text-center text-xs leading-5 text-muted-foreground">{method === "momo" ? "You finish paying on the secure Paystack page. " : ""}Check the number carefully: delivered bundles cannot be reversed.</p>
            </form>
          </>}

          {step === "done" && <div className="p-6 text-center">
            <CheckCircle2 className="mx-auto h-16 w-16 text-success" />
            <DialogTitle className="mt-4 text-2xl font-black">Thank you for your purchase!</DialogTitle>
            <DialogDescription className="mt-3 text-base leading-7 text-foreground"><strong>{bundle.size_label}</strong> for <strong>{phone}</strong> has been paid from your wallet and is being processed.</DialogDescription>
            <p className="mt-2 text-sm text-muted-foreground">Order {orderReference}. Track delivery in your orders.</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Link to="/orders" onClick={onClose} className="inline-flex h-12 items-center justify-center rounded-xl bg-muted text-base font-bold">My orders</Link>
              <button type="button" onClick={onClose} className="h-12 rounded-xl bg-navy text-base font-bold text-navy-foreground">Done</button>
            </div>
          </div>}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
