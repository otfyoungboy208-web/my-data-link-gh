import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { PublicLayout } from "@/components/public-layout";
import { AdSlot } from "@/components/ad-slot";
import { MarketplaceBrowser } from "@/components/marketplace";
import { NetworkBadge } from "@/components/network-badge";
import { DeliveryTrackerPanel } from "@/components/delivery-tracker";
import { catalogueQueryOptions } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";

const searchSchema = z.object({ q: z.string().default("").catch(""), sort: z.string().default("popular").catch("popular"), featured: z.boolean().default(false).catch(false) });
export const Route = createFileRoute("/networks/$slug")({
  validateSearch: searchSchema,
  loader: async ({ context, params }) => {
    const data = await context.queryClient.ensureQueryData(catalogueQueryOptions);
    if (!data.networks.some((network) => network.slug === params.slug)) throw notFound();
  },
  head: ({ params }) => ({ meta: pageMeta(`${params.slug === "mtn" ? "MTN" : params.slug === "telecel" ? "Telecel" : "AirtelTigo"} Data Bundles | My Data Link GH`, `Browse ${params.slug} data bundles in Ghana with secure Paystack checkout and no-expiry options.`) }),
  errorComponent: PageError, notFoundComponent: PageNotFound,
  component: NetworkPage,
});
function NetworkPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(catalogueQueryOptions);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const network = data.networks.find((item) => item.slug === slug);
  if (!network) return null;
  const banner = slug === "mtn" ? "bg-gradient-to-br from-mtn to-[oklch(0.8_0.17_75)] text-[oklch(0.2_0.02_90)]" : slug === "telecel" ? "bg-gradient-to-br from-telecel to-[oklch(0.48_0.2_27)] text-telecel-foreground" : "bg-navy text-navy-foreground";
  return <PublicLayout><main>
    <div className="page-container grid gap-4 pt-6">
      <div className={`flex items-center gap-4 rounded-3xl p-5 shadow-soft sm:gap-5 sm:p-7 ${banner}`}><NetworkBadge network={network.slug} className="h-14 w-14 sm:h-16 sm:w-16" /><div className="min-w-0"><h1 className="text-2xl font-black tracking-tight sm:text-3xl">{network.name} Data Bundles</h1><p className="mt-1 max-w-2xl text-sm leading-6 opacity-80">{network.description}</p></div></div>
    </div>
    <AdSlot placement="marketplace" className="page-container mt-6" /><MarketplaceBrowser networks={data.networks} bundles={data.bundles} selectedNetwork={slug} search={search} onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })} />
    {/* The provider documents one general tracker only; AirtelTigo has no delivery panel. */}
    {(slug === "mtn" || slug === "telecel") && <div className="page-container pb-10"><DeliveryTrackerPanel /></div>}
  </main></PublicLayout>;
}
