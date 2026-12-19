import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { PublicLayout } from "@/components/public-layout";
import { MarketplaceBrowser } from "@/components/marketplace";
import { catalogueQueryOptions } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";

const searchSchema = z.object({ q: z.string().default("").catch(""), sort: z.string().default("popular").catch("popular"), featured: z.boolean().default(false).catch(false) });
export const Route = createFileRoute("/buy")({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogueQueryOptions),
  head: () => ({ meta: pageMeta("Buy Data Without Signup | My Data Link GH", "Purchase MTN, Telecel and AirtelTigo data without creating an account. Secure Paystack checkout and easy order tracking.") }),
  errorComponent: PageError, notFoundComponent: PageNotFound,
  component: BuyPage,
});
function BuyPage() {
  const { data } = useSuspenseQuery(catalogueQueryOptions);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <PublicLayout><main><div className="bg-navy py-12 text-navy-foreground"><div className="page-container"><p className="text-sm font-bold text-primary">GUEST CHECKOUT</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Buy now. No signup needed.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-navy-foreground/70">Select a bundle, enter the recipient number and your email, then pay directly with Paystack. Deliveries usually land within 10 minutes to 24 hours.</p></div></div><MarketplaceBrowser networks={data.networks} bundles={data.bundles} search={search} onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })} /></main></PublicLayout>;
}
