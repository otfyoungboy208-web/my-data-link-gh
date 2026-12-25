import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageError } from "@/components/page-state";
import { overviewOptions } from "@/lib/customer-queries";
import { entryDestination, hasVisitedBefore, rememberVisit } from "@/lib/entry";
import { pageMeta } from "@/lib/seo";
import { productionUrl } from "@/lib/site";

const description = "Buy affordable MTN, Telecel and AirtelTigo data bundles in Ghana. Pay directly with Paystack or use your wallet, with clear order tracking.";

// The root address is an entry point, not a page: it sends each visitor to the right place.
// The session lives in the browser, so the decision is made there. The former home page is at /home.
export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const visitedBefore = hasVisitedBefore();
    rememberVisit();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: entryDestination({ signedIn: false, isAdmin: false, visitedBefore }), replace: true });
    // The role comes from the server's own check. /admin verifies it again before showing anything.
    let isAdmin = false;
    try { isAdmin = (await context.queryClient.ensureQueryData(overviewOptions)).isAdmin; } catch { isAdmin = false; }
    throw redirect({ to: entryDestination({ signedIn: true, isAdmin, visitedBefore: true }), replace: true });
  },
  head: () => ({ meta: [...pageMeta("My Data Link GH — Your Trusted Data Marketplace", description), { property: "og:url", content: productionUrl() }], links: [{ rel: "canonical", href: productionUrl() }] }),
  pendingComponent: EntryPending,
  pendingMs: 0,
  errorComponent: PageError,
  component: EntryPending,
});

function EntryPending() {
  return <main className="flex min-h-screen items-center justify-center bg-background px-4"><div className="text-center"><img src="/logo.png" alt="My Data Link GH" className="mx-auto h-14 w-auto object-contain" width={168} height={56} /><LoaderCircle className="mx-auto mt-8 h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" /><p className="mt-3 text-sm text-muted-foreground" role="status">Opening your account…</p></div></main>;
}
