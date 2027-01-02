import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, Clock3, CreditCard, Headphones, ShieldCheck, Smartphone, Zap } from "lucide-react";
import { PublicLayout } from "@/components/public-layout";
import { AdSlot } from "@/components/ad-slot";
import { MarketplaceBrowser } from "@/components/marketplace";
import { NetworkMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { catalogueQueryOptions } from "@/lib/queries";
import { getRequestOrigin } from "@/lib/catalogue.functions";
import { pageMeta } from "@/lib/seo";
import { productionUrl } from "@/lib/site";

const description = "Buy affordable MTN, Telecel and AirtelTigo data bundles in Ghana. Pay directly with Paystack or use your wallet, with clear order tracking.";

export const Route = createFileRoute("/home")({
  loader: async ({ context }) => {
    const [, origin] = await Promise.all([context.queryClient.ensureQueryData(catalogueQueryOptions), getRequestOrigin()]);
    return { origin };
  },
  head: ({ loaderData }) => ({ meta: [...pageMeta("My Data Link GH — Your Trusted Data Marketplace", description, loaderData ? `${loaderData.origin}/og-image.png` : undefined), { property: "og:url", content: productionUrl("/home") }], links: [{ rel: "canonical", href: productionUrl("/home") }] }),
  errorComponent: PageError, notFoundComponent: PageNotFound,
  component: HomePage,
});

function HomePage() {
  const { data } = useSuspenseQuery(catalogueQueryOptions);
  const navigate=Route.useNavigate();
  return <PublicLayout><main>
    <section className="relative overflow-hidden bg-navy text-navy-foreground">
      <div className="absolute inset-0 opacity-20" aria-hidden="true"><div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-primary blur-3xl" /><div className="absolute -bottom-40 left-1/3 h-96 w-96 rounded-full bg-airteltigo blur-3xl" /></div>
      <div className="page-container relative grid items-center gap-12 py-16 lg:grid-cols-[1.15fr_0.85fr] lg:py-24">
        <div><div className="inline-flex items-center gap-2 rounded-full border border-navy-foreground/20 bg-navy-foreground/5 px-3 py-1.5 text-xs font-semibold"><BadgeCheck className="h-4 w-4 text-primary" />Your Trusted Data Marketplace</div>
          <h1 className="mt-6 max-w-3xl text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Stay connected.<br /><span className="text-primary">Pay less for data.</span></h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-navy-foreground/75 sm:text-lg">Affordable MTN, Telecel and AirtelTigo bundles delivered to your Ghanaian number. No account needed—pay directly with mobile money or card.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Button size="lg" className="h-13 px-7" asChild><Link to="/marketplace">Browse bundles<ArrowRight /></Link></Button><Button size="lg" variant="outline" className="h-13 border-navy-foreground/25 bg-transparent text-navy-foreground hover:bg-navy-foreground/10 hover:text-navy-foreground" asChild><Link to="/track-order">Track an order</Link></Button></div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-navy-foreground/75"><span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" />Verified payments</span><span className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" />10 min–24 hr estimate</span><span className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-primary" />MoMo & card</span></div>
        </div>
        <div className="relative mx-auto w-full max-w-md"><div className="rounded-3xl border border-navy-foreground/15 bg-card p-6 text-card-foreground shadow-lift sm:p-8"><div className="flex items-center justify-between"><div><p className="text-sm font-medium text-muted-foreground">All your networks</p><h2 className="mt-1 text-xl font-extrabold">One simple marketplace</h2></div><Smartphone className="h-8 w-8 text-primary" /></div><div className="mt-6 grid gap-3">{data.networks.map((network) => <Link key={network.id} to="/networks/$slug" params={{ slug: network.slug }} className="flex items-center gap-4 rounded-2xl border p-4 transition-colors hover:bg-muted"><NetworkMark network={network.slug} /><div className="min-w-0 flex-1"><p className="font-bold">{network.name}</p><p className="truncate text-xs text-muted-foreground">Non-expiry bundles available</p></div><ArrowRight className="h-4 w-4" /></Link>)}</div><div className="mt-6 rounded-2xl bg-accent p-4 text-sm text-accent-foreground"><strong>No wallet top-up required.</strong><p className="mt-1 text-xs leading-5">Choose Paystack at checkout and pay for only the bundle you want.</p></div></div></div>
      </div>
    </section>
    <AdSlot placement="home" className="page-container mt-8" />
    <MarketplaceBrowser networks={data.networks} bundles={data.bundles} search={{ q: "", sort: "popular", featured: false }} onSearch={(patch) => { navigate({to:'/marketplace',search:{q:patch.q??'',sort:patch.sort??'popular',featured:patch.featured??false}}); }} />
    <section className="page-container py-12"><div className="grid gap-4 md:grid-cols-3">{[
      { icon: Zap, title: "Simple, fast ordering", text: "Choose a network and size, enter the recipient number, then pay securely." },
      { icon: ShieldCheck, title: "Payment you can trust", text: "Every Paystack payment is verified on the server before your order moves forward." },
      { icon: Headphones, title: "Support when you need it", text: "Track every order and reach the support team from one clear place." },
    ].map((item) => <div key={item.title} className="surface-card p-6"><item.icon className="h-7 w-7 text-primary" /><h3 className="mt-4 font-bold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></div>)}</div></section>
    <section className="page-container py-10"><div className="rounded-3xl bg-primary p-8 text-primary-foreground sm:p-12"><div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center"><div><h2 className="text-2xl font-black sm:text-3xl">More control with a free account</h2><p className="mt-2 max-w-2xl text-sm leading-6 opacity-80">Keep order history, fund your wallet, receive notifications, and manage support tickets from your dashboard.</p></div><Button variant="secondary" size="lg" asChild><Link to="/SignUp">Create free account<ArrowRight /></Link></Button></div></div></section>
  </main></PublicLayout>;
}
