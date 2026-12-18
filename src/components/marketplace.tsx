import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Clock3, Search, ShoppingBag, Sparkles } from "lucide-react";
import { NetworkMark } from "./brand";
import { PurchaseDialog } from "./purchase-dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { formatGhs } from "@/lib/format";

export interface NetworkItem { id: string; slug: string; name: string; description: string; sort_order: number }
export interface BundleItem { id: string; network_id: string; slug: string; name: string; size_label: string; capacity_mb: number; price_pesewas: number; compare_at_pesewas: number | null; validity: string; description: string; featured: boolean; popular: boolean; provider_sku: string | null; sort_order: number }
export interface MarketplaceSearch { q: string; sort: string; featured: boolean }

export function MarketplaceBrowser({ networks, bundles, selectedNetwork, search, onSearch }: {
  networks: NetworkItem[];
  bundles: BundleItem[];
  selectedNetwork?: string;
  search: MarketplaceSearch;
  onSearch: (patch: Partial<MarketplaceSearch>) => void;
}) {
  const [selected, setSelected] = useState<BundleItem | null>(null);
  const networkId = selectedNetwork ? networks.find((network) => network.slug === selectedNetwork)?.id : undefined;
  const query = search.q.trim().toLowerCase();
  const filtered = bundles.filter((bundle) => {
    if (networkId && bundle.network_id !== networkId) return false;
    if (search.featured && !bundle.featured) return false;
    if (query && !`${bundle.name} ${bundle.size_label} ${bundle.description}`.toLowerCase().includes(query)) return false;
    return true;
  }).sort((a, b) => {
    if (search.sort === "price-low") return a.price_pesewas - b.price_pesewas;
    if (search.sort === "price-high") return b.price_pesewas - a.price_pesewas;
    if (search.sort === "size") return a.capacity_mb - b.capacity_mb;
    return Number(b.popular) - Number(a.popular) || a.sort_order - b.sort_order;
  });
  const selectedNetworkName = selected && networks.find((network) => network.id === selected.network_id)?.name;

  return (
    <section id="bundles" className="page-container py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Data bundles</p><h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Choose your bundle</h2></div>
        <p className="text-sm text-muted-foreground">{filtered.length} bundle{filtered.length === 1 ? "" : "s"} available</p>
      </div>
      <div className="mt-6 grid gap-3 rounded-2xl border bg-card p-3 shadow-soft md:grid-cols-[1fr_auto_auto]">
        <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search bundles" placeholder="Search by size or bundle name" className="h-11 pl-10" value={search.q} onChange={(event) => onSearch({ q: event.target.value })} /></div>
        <select aria-label="Sort bundles" className="form-field h-11 md:w-48" value={search.sort} onChange={(event) => onSearch({ sort: event.target.value })}><option value="popular">Most popular</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="size">Bundle size</option></select>
        <Button type="button" variant={search.featured ? "default" : "outline"} className="h-11" onClick={() => onSearch({ featured: !search.featured })}><Sparkles className="h-4 w-4" />Featured</Button>
      </div>
      {!selectedNetwork && <div className="mt-5 flex gap-2 overflow-x-auto pb-2" aria-label="Filter by network">
        <Link to="/marketplace" search={{ q: search.q, sort: search.sort, featured: search.featured }} className="shrink-0 rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-muted">All networks</Link>
        {networks.map((network) => <Link key={network.id} to="/networks/$slug" params={{ slug: network.slug }} search={{ q: search.q, sort: search.sort, featured: search.featured }} className="shrink-0 rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-muted">{network.name}</Link>)}
      </div>}
      {filtered.length ? <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((bundle) => {
          const network = networks.find((item) => item.id === bundle.network_id);
          return <article key={bundle.id} className="surface-card group relative overflow-hidden p-5 transition-all hover:-translate-y-1 hover:shadow-lift">
            {bundle.popular && <span className="absolute right-4 top-4 status-pill bg-accent text-accent-foreground">Popular</span>}
            <NetworkMark network={network?.slug ?? "mtn"} />
            <Link to="/bundles/$slug" params={{ slug: bundle.slug }} className="mt-5 block"><h3 className="text-2xl font-black tracking-tight group-hover:underline">{bundle.size_label}</h3><p className="mt-1 text-sm font-medium text-muted-foreground">{bundle.name}</p></Link>
            <div className="mt-5 flex flex-wrap items-baseline gap-2"><span className="text-xl font-extrabold">{formatGhs(bundle.price_pesewas)}</span>{bundle.compare_at_pesewas && <span className="text-sm text-muted-foreground line-through">{formatGhs(bundle.compare_at_pesewas)}</span>}</div>
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />{bundle.validity}</p>
            <Button className="mt-5 w-full" onClick={() => setSelected(bundle)}>Buy now<ArrowRight className="h-4 w-4" /></Button>
          </article>;
        })}
      </div> : <div className="surface-card mt-6 py-16 text-center"><ShoppingBag className="mx-auto h-10 w-10 text-muted-foreground" /><h3 className="mt-4 text-lg font-bold">No bundles match</h3><p className="mt-2 text-sm text-muted-foreground">Try another network, size, or filter.</p><Button variant="outline" className="mt-5" onClick={() => onSearch({ q: "", sort: "popular", featured: false })}>Clear filters</Button></div>}
      {selected && selectedNetworkName && <PurchaseDialog bundle={selected} network={selectedNetworkName} open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }} />}
    </section>
  );
}
