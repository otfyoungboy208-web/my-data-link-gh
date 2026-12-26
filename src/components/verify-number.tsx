import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  Phone,
  Search,
  SearchCheck,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogPortal,
  DialogOverlay,
  DialogTitle,
} from "./ui/dialog";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { verifyRecipient } from "@/lib/provider.functions";

/** Ghana MTN prefixes. Used only to guide typing; the provider's answer decides whether a line can be served. */
const MTN_NUMBER = /^0(24|25|53|54|55|59)\d{7}$/;

/**
 * "Verify a number first" for the MTN page. Shows only what the provider's number check returns;
 * when the check cannot be reached it says so instead of guessing.
 */
export function VerifyNumber({ onUseNumber }: { onUseNumber: (phone: string) => void }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const verify = useServerFn(verifyRecipient);
  const check = useMutation({ mutationFn: (value: string) => verify({ data: { phone: value } }) });
  const valid = MTN_NUMBER.test(phone);
  const result = check.data && check.variables === phone ? check.data : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) check.reset();
      }}
    >
      <DialogPrimitive.Trigger className="surface-card flex w-full items-center gap-4 rounded-2xl p-4 text-left transition-colors hover:bg-muted/60 sm:p-5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted text-navy">
          <SearchCheck className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">Verify a number first</span>
          <span className="block text-sm text-muted-foreground">
            New line? Check it can be served before you buy.
          </span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </DialogPrimitive.Trigger>
      <DialogPortal>
        <DialogOverlay className="bg-black/50 backdrop-blur-sm" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-card shadow-lift focus:outline-none">
          <div className="flex items-center gap-3 border-b p-5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-navy">
              <Search className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg font-bold">Verify a number</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                Check if the line can be served
              </DialogDescription>
            </div>
            <DialogClose
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
            >
              <X className="h-5 w-5" />
            </DialogClose>
          </div>
          <form
            className="p-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (valid && !check.isPending) check.mutate(phone);
            }}
          >
            <label htmlFor="verify-mtn-number" className="text-sm font-medium">
              MTN number
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="verify-mtn-number"
                  inputMode="numeric"
                  autoComplete="tel"
                  placeholder="024 000 0000"
                  maxLength={10}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))}
                  className="h-14 w-full rounded-xl border-2 border-mtn bg-muted/60 pl-10 pr-3 text-lg font-semibold tracking-wide placeholder:text-muted-foreground/60"
                />
              </div>
              <button
                type="submit"
                disabled={!valid || check.isPending}
                className="inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-xl bg-navy px-6 text-base font-bold text-navy-foreground transition-opacity disabled:opacity-50"
              >
                {check.isPending ? (
                  <>
                    <LoaderCircle className="h-5 w-5 animate-spin" />
                    Checking…
                  </>
                ) : (
                  <>
                    Check
                    <ArrowRight className="h-5 w-5" />
                  </>
                )}
              </button>
            </div>
            {phone.length === 10 && !valid && (
              <p className="mt-3 text-sm text-destructive">
                Enter a 10-digit MTN number, for example 0241234567.
              </p>
            )}
            <div aria-live="polite">
              {check.isError && (
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  The number check could not be completed. Please try again.
                </p>
              )}
              {result && !result.checked && (
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-muted p-3 text-sm">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  The number check is currently unavailable. {result.message}
                </p>
              )}
              {result?.checked && result.servable && (
                <div className="mt-4 rounded-xl bg-[oklch(0.96_0.05_155)] p-3 text-sm text-[oklch(0.35_0.1_155)]">
                  <p className="flex items-start gap-2 font-semibold">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    {result.message}
                  </p>
                  <button
                    type="button"
                    className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-bold text-navy-foreground"
                    onClick={() => {
                      onUseNumber(phone);
                      setOpen(false);
                      check.reset();
                    }}
                  >
                    Use {phone} for my bundle
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
              {result?.checked && !result.servable && (
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-accent p-3 text-sm text-accent-foreground">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  {result.message}
                </p>
              )}
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              A “ready” number can buy any bundle immediately.
            </p>
          </form>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
