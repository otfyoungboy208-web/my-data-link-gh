import {verifyRecipient} from '@/lib/provider.functions';
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, LoaderCircle, LockKeyhole, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { NetworkMark } from "./brand";
import { formatGhs } from "@/lib/format";
import { initializeOrderPayment, purchaseWithWallet } from "@/lib/payments.functions";
import { useAuth } from "@/hooks/auth-context";

export interface PurchaseBundle {
  id: string;
  name: string;
  size_label: string;
  price_pesewas: number;
  validity: string;
}

const checkoutSchema = z.object({
  phone: z.string().regex(/^0\d{9}$/, "Enter a 10-digit number starting with 0"),
  email: z.string().email("Enter a valid email for your receipt"),
});

export function PurchaseDialog({ bundle, network, open, onOpenChange, initialPhone = "" }: { bundle: PurchaseBundle; network: string; open: boolean; onOpenChange: (open: boolean) => void; initialPhone?: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const initializePayment = useServerFn(initializeOrderPayment);
  const walletPurchase = useServerFn(purchaseWithWallet);
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<"paystack" | "wallet">("paystack");
  const [confirmed, setConfirmed] = useState(false);
  const [complete, setComplete] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const orderReference = useRef<string | undefined>(undefined);
  const resolvedEmail = email || user?.email || "";

  const verifyNumber=useServerFn(verifyRecipient);
  const numberCheck=useMutation({mutationFn:()=>verifyNumber({data:{phone}}),onSuccess:r=>toast.info(r.message),onError:e=>toast.error(e.message)});
  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = checkoutSchema.parse({ phone, email: resolvedEmail });
      if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
      if (method === "wallet") {
        if (!user) throw new Error("Sign in to use your wallet");
        return walletPurchase({ data: { bundleId: bundle.id, recipientPhone: parsed.phone, idempotencyKey: idempotencyKey.current } });
      }
      return initializePayment({ data: {
        bundleId: bundle.id,
        recipientPhone: parsed.phone,
        customerEmail: parsed.email,
        idempotencyKey: idempotencyKey.current,
        origin: window.location.origin,
        ...(orderReference.current ? { orderReference: orderReference.current } : {}),
      } });
    },
    onSuccess: (result) => {
      if ("authorizationUrl" in result) {
        orderReference.current = result.orderReference;
        window.location.href = result.authorizationUrl;
        return;
      }
      setComplete(result.reference);
      queryClient.invalidateQueries({ queryKey: ["customer"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (error) => toast.error("Checkout could not be completed", { description: error instanceof Error ? error.message : "Please try again" }),
  });

  function changeOpen(value: boolean) {
    if (mutation.isPending) return;
    onOpenChange(value);
    if (!value) { setComplete(null); setConfirmed(false); }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {complete ? <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
          <DialogTitle className="mt-4 text-2xl">Order received</DialogTitle>
          <DialogDescription className="mt-3 leading-6">Your wallet payment was successful. Order <strong>{complete}</strong> is processing; delivery will be marked complete only after provider confirmation.</DialogDescription>
          <Button asChild className="mt-6 w-full"><Link to="/orders" onClick={() => changeOpen(false)}>View my orders<ArrowRight className="h-4 w-4" /></Link></Button>
        </div> : <>
          <DialogHeader>
            <div className="mb-3 flex items-center gap-3"><NetworkMark network={network} /><div><DialogTitle>{bundle.name}</DialogTitle><DialogDescription>{bundle.validity} · {network}</DialogDescription></div></div>
            <p className="rounded-xl bg-accent p-3 text-left text-sm text-accent-foreground">Deliveries usually take 10 minutes to 24 hours. Confirm the recipient number carefully.</p>
          </DialogHeader>
          <form className="grid gap-5 pt-2" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
            <div className="grid gap-2"><Label htmlFor={`phone-${bundle.id}`}>Recipient phone number</Label><Input id={`phone-${bundle.id}`} inputMode="numeric" autoComplete="tel" placeholder="024 000 0000" maxLength={10} value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))} required /><p className="text-xs text-muted-foreground">Enter 10 digits, for example 0241234567.</p>{network.toLowerCase()==='mtn'&&<Button type="button" variant="outline" size="sm" disabled={numberCheck.isPending||phone.length!==10} onClick={()=>numberCheck.mutate()}>{numberCheck.isPending?'Checking number…':'Verify MTN number'}</Button>}</div>
            <div className="grid gap-2"><Label htmlFor={`email-${bundle.id}`}>Email for receipt and tracking</Label><Input id={`email-${bundle.id}`} type="email" autoComplete="email" placeholder="you@example.com" value={resolvedEmail} onChange={(event) => setEmail(event.target.value)} disabled={Boolean(user?.email)} required /></div>
            <fieldset><legend className="mb-2 text-sm font-medium">Payment method</legend><div className="grid grid-cols-2 gap-2">
              <button type="button" className={`rounded-xl border p-3 text-left text-sm font-semibold transition-colors ${method === "paystack" ? "border-primary bg-accent" : "bg-card hover:bg-muted"}`} onClick={() => setMethod("paystack")}><LockKeyhole className="mb-2 h-5 w-5" />Paystack<span className="mt-1 block text-xs font-normal text-muted-foreground">MoMo or card</span></button>
              <button type="button" className={`rounded-xl border p-3 text-left text-sm font-semibold transition-colors ${method === "wallet" ? "border-primary bg-accent" : "bg-card hover:bg-muted"}`} onClick={() => setMethod("wallet")}><WalletCards className="mb-2 h-5 w-5" />Wallet<span className="mt-1 block text-xs font-normal text-muted-foreground">For account holders</span></button>
            </div></fieldset>
            {method === "wallet" && !user && <div className="rounded-xl bg-secondary p-3 text-sm">You need an account to use a wallet. <Link to="/SignIn" className="font-bold underline">Sign in</Link> or choose Paystack to buy directly.</div>}
            <div className="flex items-center justify-between border-y py-4 text-sm"><span className="text-muted-foreground">Total to pay</span><strong className="text-xl">{formatGhs(bundle.price_pesewas)}</strong></div>
            <label className="flex items-start gap-3 text-sm leading-5"><input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required /><span>I confirm that <strong>{phone || "the recipient number"}</strong> is correct and understand that delivered bundles cannot be reversed.</span></label>
            <Button type="submit" size="lg" className="h-12 w-full" disabled={!confirmed || mutation.isPending || (method === "wallet" && !user)}>{mutation.isPending ? <><LoaderCircle className="animate-spin" />Securing checkout…</> : method === "paystack" ? <>Continue to Paystack<ArrowRight /></> : <>Pay {formatGhs(bundle.price_pesewas)} from wallet<WalletCards /></>}</Button>
            <p className="text-center text-xs leading-5 text-muted-foreground">Payments are verified on the server. A redirect alone never credits a wallet or confirms an order.</p>
          </form>
        </>}
      </DialogContent>
    </Dialog>
  );
}
