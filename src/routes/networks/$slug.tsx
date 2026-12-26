import { PageError, PageNotFound } from '@/components/page-state';
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { PublicLayout } from "@/components/public-layout";
import { MarketplaceBrowser } from "@/components/marketplace";
import { useState } from "react";
import { NetworkBadge } from "@/components/network-badge";
import { VerifyNumber } from "@/components/verify-number";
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
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const network = data.networks.find((item) => item.slug === slug);
  if (!network) return null;
  const banner = slug === "mtn" ? "bg-gradient-to-br from-mtn to-[oklch(0.8_0.17_75)] text-[oklch(0.2_0.02_90)]" : slug === "telecel" ? "bg-gradient-to-br from-telecel to-[oklch(0.48_0.2_27)] text-telecel-foreground" : "bg-navy text-navy-foreground";
  return <PublicLayout><main>
    <div className="page-container grid gap-4 pt-6">
      <div className={`flex items-center gap-4 rounded-3xl p-5 shadow-soft sm:gap-5 sm:p-7 ${banner}`}><NetworkBadge network={network.slug} className="h-14 w-14 sm:h-16 sm:w-16" /><div className="min-w-0"><h1 className="text-2xl font-black tracking-tight sm:text-3xl">{network.name} Data Bundles</h1><p className="mt-1 max-w-2xl text-sm leading-6 opacity-80">{network.description}</p></div></div>
      {slug === "mtn" && <VerifyNumber onUseNumber={setVerifiedPhone} />}
      {slug === "mtn" && verifiedPhone && <p className="rounded-2xl border bg-card px-4 py-3 text-sm">Checked number <strong>{verifiedPhone}</strong> will be filled in when you pick a bundle. <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setVerifiedPhone("")}>Clear</button></p>}
    </div>
    <MarketplaceBrowser networks={data.networks} bundles={data.bundles} selectedNetwork={slug} search={search} prefillPhone={slug === "mtn" ? verifiedPhone : undefined} onSearch={(patch) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })} />
  </main></PublicLayout>;
}
