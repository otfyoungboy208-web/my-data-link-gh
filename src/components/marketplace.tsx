import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, Phone, Search, ShoppingBag, Sparkles } from "lucide-react";
import { NetworkBadge } from "./network-badge";
import { cn } from "@/lib/utils";
import { CheckoutFlow } from "./checkout-flow";
import { VerifyNumber } from "./verify-number";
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
  const [selected, setSelected] = useState<{ bundle: BundleItem; phone: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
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
  const selectedNetworkItem = selected && networks.find((network) => network.id === selected.bundle.network_id);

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
      {filtered.length ? <div className="mt-6 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((bundle) => <BundleCard key={bundle.id} bundle={bundle} network={networks.find((item) => item.id === bundle.network_id)} open={expanded === bundle.id} onToggle={() => setExpanded(expanded === bundle.id ? null : bundle.id)} onBuy={(phone) => setSelected({ bundle, phone })} />)}
      </div> : <div className="surface-card mt-6 py-16 text-center"><ShoppingBag className="mx-auto h-10 w-10 text-muted-foreground" /><h3 className="mt-4 text-lg font-bold">No bundles match</h3><p className="mt-2 text-sm text-muted-foreground">Try another network, size, or filter.</p><Button variant="outline" className="mt-5" onClick={() => onSearch({ q: "", sort: "popular", featured: false })}>Clear filters</Button></div>}
      {selected && selectedNetworkItem && <CheckoutFlow key={`${selected.bundle.id}-${selected.phone}`} bundle={selected.bundle} networkName={selectedNetworkItem.name} networkSlug={selectedNetworkItem.slug} initialPhone={selected.phone} onClose={() => setSelected(null)} />}
    </section>
  );
}

/** Each network keeps its own colours; the layout is the same for all three. */
const cardThemes = {
  mtn: { card: "bg-mtn text-[oklch(0.2_0.02_90)]", soft: "text-black/65", strike: "text-black/60 decoration-telecel", control: "bg-black/10", panel: "border-black/15", input: "border-black/20 bg-white/85 text-black placeholder:text-black/40", button: "bg-[oklch(0.2_0.02_90)] text-white", price: "" },
  telecel: { card: "bg-telecel text-telecel-foreground", soft: "text-white/80", strike: "text-white/70 decoration-white", control: "bg-white/15", panel: "border-white/25", input: "border-white/30 bg-white text-black placeholder:text-black/40", button: "bg-white text-telecel", price: "" },
  airteltigo: { card: "border bg-card text-[oklch(0.3_0.1_262)]", soft: "text-muted-foreground", strike: "text-muted-foreground decoration-muted-foreground", control: "bg-airteltigo/10", panel: "border-border", input: "border-input bg-muted/50 text-foreground placeholder:text-muted-foreground/60", button: "bg-airteltigo text-airteltigo-foreground", price: "text-telecel" },
} as const;
function themeFor(slug: string) { return slug.includes("mtn") ? cardThemes.mtn : slug.includes("telecel") ? cardThemes.telecel : cardThemes.airteltigo; }

function BundleCard({ bundle, network, open, onToggle, onBuy }: { bundle: BundleItem; network: NetworkItem | undefined; open: boolean; onToggle: () => void; onBuy: (phone: string) => void }) {
  const [phone, setPhone] = useState("");
  const slug = network?.slug ?? "mtn";
  const theme = themeFor(slug);
  const isMtn = slug.includes("mtn");
  const discounted = bundle.compare_at_pesewas !== null && bundle.compare_at_pesewas > bundle.price_pesewas;
  const ready = /^0\d{9}$/.test(phone);
  const panelId = `purchase-${bundle.id}`;
  return (
    <article className={cn("overflow-hidden rounded-3xl shadow-soft", theme.card)}>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={onToggle} className="block w-full p-5 text-left sm:p-6">
        <span className="flex items-start justify-between gap-3"><NetworkBadge network={slug} className="h-11 w-11" /><span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", theme.control)}><ChevronDown className={cn("h-5 w-5 transition-transform", open && "rotate-180")} /><span className="sr-only">{open ? "Hide" : "Show"} purchase details for {bundle.name}</span></span></span>
        <span className="mt-4 block text-4xl font-black leading-none tracking-tight">{bundle.size_label}</span>
        <span className={cn("mt-1.5 block text-base", theme.soft)}>{network?.name ?? ""} Bundle</span>
        <span className="mt-5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <span className="flex flex-wrap items-baseline gap-2">{discounted && bundle.compare_at_pesewas !== null && <span className={cn("text-base line-through", theme.strike)}>{formatGhs(bundle.compare_at_pesewas)}</span>}<span className={cn("text-3xl font-black tracking-tight", theme.price)}>{formatGhs(bundle.price_pesewas)}</span></span>
          {bundle.validity && <span className={cn("text-sm", theme.soft)}>{bundle.validity}</span>}
        </span>
      </button>
      {open && <div id={panelId} className={cn("border-t px-5 pb-5 pt-4 sm:px-6 sm:pb-6", theme.panel)}>
        <form onSubmit={(event) => { event.preventDefault(); if (ready) onBuy(phone); }}>
          <p className="flex items-center justify-between gap-3 text-sm"><span className={theme.soft}>Selected bundle</span><strong>{bundle.name} · {formatGhs(bundle.price_pesewas)}</strong></p>
          <label htmlFor={`recipient-${bundle.id}`} className="mt-4 block text-sm font-semibold">Recipient phone number</label>
          <div className="relative mt-2"><Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-black/45" /><input id={`recipient-${bundle.id}`} inputMode="numeric" autoComplete="tel" placeholder="024 000 0000" maxLength={10} value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))} className={cn("h-12 w-full rounded-xl border pl-10 pr-3 text-base font-semibold", theme.input)} /></div>
          <button type="submit" disabled={!ready} className={cn("mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-bold transition-opacity disabled:opacity-50", theme.button)}>Buy for {formatGhs(bundle.price_pesewas)}<ArrowRight className="h-5 w-5" /></button>
        </form>
        {isMtn && <div className="mt-3"><VerifyNumber initialPhone={phone} onUseNumber={setPhone} /><p className={cn("mt-2 text-center text-xs", theme.soft)}>Optional — takes a few seconds. Skip it if the number already works.</p></div>}
        <p className={cn("mt-3 flex flex-wrap items-center justify-between gap-2 text-xs", theme.soft)}><span>You choose how to pay on the next step.</span><Link to="/bundles/$slug" params={{ slug: bundle.slug }} className="font-semibold underline underline-offset-2">Bundle details</Link></p>
      </div>}
    </article>
  );
}
