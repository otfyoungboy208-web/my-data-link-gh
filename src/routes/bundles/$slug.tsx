import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clock3, ShieldCheck } from "lucide-react";
import { PublicLayout } from "@/components/public-layout";
import { NetworkMark } from "@/components/brand";
import { CheckoutFlow } from "@/components/checkout-flow";
import { Button } from "@/components/ui/button";
import { bundleQueryOptions } from "@/lib/queries";
import { getRequestOrigin } from "@/lib/catalogue.functions";
import { formatGhs } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/bundles/$slug")({
  loader: async ({ context, params }) => {
    const [bundle, origin] = await Promise.all([context.queryClient.ensureQueryData(bundleQueryOptions(params.slug)), getRequestOrigin()]);
    if (!bundle) throw notFound();
    return { origin };
  },
  head: ({ params, loaderData }) => ({ meta: pageMeta(`${params.slug.toUpperCase()} Data Bundle | My Data Link GH`, "View bundle pricing, validity and delivery details, then buy securely with Paystack or your customer wallet.", loaderData ? `${loaderData.origin}/og-image.png` : undefined) }),
  errorComponent: PageError, notFoundComponent: PageNotFound,
  component: BundlePage,
});
function BundlePage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(bundleQueryOptions(slug));
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const { bundle, network } = data;
  return <PublicLayout><main className="page-container py-10"><Button variant="ghost" asChild><Link to="/networks/$slug" params={{ slug: network.slug }}><ArrowLeft />Back to {network.name}</Link></Button><div className="mt-6 grid gap-8 lg:grid-cols-[1fr_0.8fr]"><section className="surface-card p-6 sm:p-10"><NetworkMark network={network.slug} size="lg" /><p className="mt-6 text-sm font-bold uppercase tracking-wider text-muted-foreground">{network.name} data bundle</p><h1 className="mt-2 text-4xl font-black tracking-tight sm:text-5xl">{bundle.size_label}</h1><p className="mt-4 text-base leading-7 text-muted-foreground">{bundle.description}</p><div className="mt-8 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-muted p-4"><Clock3 className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-bold">{bundle.validity}</p><p className="mt-1 text-xs text-muted-foreground">Bundle validity</p></div><div className="rounded-xl bg-muted p-4"><ShieldCheck className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-bold">Secure checkout</p><p className="mt-1 text-xs text-muted-foreground">Server-verified payment</p></div></div></section><aside className="surface-card h-fit p-6 sm:p-8"><p className="text-sm font-medium text-muted-foreground">Bundle price</p><div className="mt-2 flex flex-wrap items-baseline gap-3"><span className="text-4xl font-black">{formatGhs(bundle.price_pesewas)}</span>{bundle.compare_at_pesewas && <span className="text-lg text-muted-foreground line-through">{formatGhs(bundle.compare_at_pesewas)}</span>}</div><ul className="mt-6 grid gap-3 text-sm">{["No account needed with Paystack", "Delivery estimate: 10 minutes–24 hours", "Order tracking included", "Recipient confirmation before payment"].map((item) => <li key={item} className="flex gap-2"><Check className="h-5 w-5 shrink-0 text-success" />{item}</li>)}</ul><Button size="lg" className="mt-8 h-12 w-full" onClick={() => setOpen(true)}>Buy {bundle.size_label} now<ArrowRight /></Button><p className="mt-4 text-center text-xs leading-5 text-muted-foreground">Confirm the number carefully. Delivered bundles cannot be reversed.</p></aside></div>{open && <CheckoutFlow bundle={bundle} networkName={network.name} networkSlug={network.slug} onClose={() => setOpen(false)} />}</main></PublicLayout>;
}
