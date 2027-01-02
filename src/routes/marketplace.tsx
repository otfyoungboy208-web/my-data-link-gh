import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { PublicLayout } from "@/components/public-layout";
import { AdSlot } from "@/components/ad-slot";
import { MarketplaceBrowser } from "@/components/marketplace";
import { catalogueQueryOptions } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";

const searchSchema = z.object({ q: z.string().default("").catch(""), sort: z.string().default("popular").catch("popular"), featured: z.boolean().default(false).catch(false) });
const description = "Browse and search MTN, Telecel and AirtelTigo data bundles in Ghana. Filter by network, compare GHS prices, and check out directly with Paystack.";

export const Route = createFileRoute("/marketplace")({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogueQueryOptions),
  head: () => ({ meta: pageMeta("Buy Data Bundles in Ghana | My Data Link GH", description) }),
  errorComponent: PageError, notFoundComponent: PageNotFound,
  component: MarketplacePage,
});

function MarketplacePage() {
  const { data } = useSuspenseQuery(catalogueQueryOptions);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <PublicLayout><main><div className="border-b bg-card"><div className="page-container py-10"><h1 className="text-3xl font-black tracking-tight sm:text-4xl">Buy data bundles</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">No account needed. Choose your network, confirm the recipient number, and pay with mobile money or card through Paystack.</p></div></div><AdSlot placement="marketplace" className="page-container mt-6" /><MarketplaceBrowser networks={data.networks} bundles={data.bundles} search={search} onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })} /></main></PublicLayout>;
}
