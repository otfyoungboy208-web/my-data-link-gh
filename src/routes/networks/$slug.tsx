import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { PublicLayout } from "@/components/public-layout";
import { MarketplaceBrowser } from "@/components/marketplace";
import { NetworkMark } from "@/components/brand";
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
  return <PublicLayout><main><div className="border-b bg-card"><div className="page-container flex items-center gap-5 py-10"><NetworkMark network={network.slug} size="lg" /><div><h1 className="text-3xl font-black tracking-tight">{network.name} data bundles</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{network.description}</p></div></div></div><MarketplaceBrowser networks={data.networks} bundles={data.bundles} selectedNetwork={slug} search={search} onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })} /></main></PublicLayout>;
}
