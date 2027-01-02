import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronRight, CreditCard, Database, LifeBuoy, MapPin, Plus, Receipt, RefreshCw, ShieldCheck, ShoppingBag, Signal, Smartphone, TrendingUp, UserRound, Wallet, type LucideIcon } from 'lucide-react';
import { DashboardLayout } from '@/components/dashboard-layout';
import { AdSlot } from '@/components/ad-slot';
import { NetworkBadge, networkTint } from '@/components/network-badge';
import { CheckoutFlow } from '@/components/checkout-flow';
import type { BundleItem } from '@/components/marketplace';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageError, PageNotFound, Status } from '@/components/page-state';
import { dashboardStatsOptions, overviewOptions } from '@/lib/customer-queries';
import { catalogueQueryOptions } from '@/lib/queries';
import { formatDataAmount, ghanaGreeting } from '@/lib/dashboard-stats';
import { formatGhs, formatDate } from '@/lib/format';
import { pageMeta } from '@/lib/seo';

export const Route = createFileRoute('/_authenticated/dashboard')({
  loader: ({ context }) => {
    // The figures and the bundle list load alongside the page; each shows its own state if it is slow or fails.
    void context.queryClient.prefetchQuery(dashboardStatsOptions);
    void context.queryClient.prefetchQuery(catalogueQueryOptions);
    return context.queryClient.ensureQueryData(overviewOptions);
  },
  head: () => ({ meta: pageMeta('Dashboard | My Data Link GH', 'Your wallet, recent orders and account activity.') }),
  errorComponent: PageError, notFoundComponent: PageNotFound, component: Dashboard,
});

const quickActions: Array<{ to: '/marketplace' | '/wallet' | '/orders' | '/transactions' | '/track-order' | '/support' | '/profile'; label: string; icon: LucideIcon; highlight?: boolean }> = [
  { to: '/marketplace', label: 'Buy Data', icon: Smartphone },
  { to: '/wallet', label: 'Top Up Wallet', icon: CreditCard, highlight: true },
  { to: '/orders', label: 'My Orders', icon: ShoppingBag },
  { to: '/transactions', label: 'Transactions', icon: Receipt },
  { to: '/track-order', label: 'Track Order', icon: MapPin },
  { to: '/support', label: 'Support', icon: LifeBuoy },
  { to: '/profile', label: 'My Profile', icon: UserRound },
];

// Navy on phones, golden on larger screens — one panel style shared by the welcome banner and the figures.
const heroPanel = 'bg-gradient-to-br from-[oklch(0.33_0.07_255)] to-navy text-navy-foreground md:from-[oklch(0.88_0.17_93)] md:via-primary md:to-[oklch(0.77_0.17_64)] md:text-primary-foreground';
const heroChip = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/10 transition-colors hover:bg-white/20 md:bg-navy md:text-navy-foreground md:ring-0 md:hover:bg-navy/90 [&_svg]:md:text-primary';
const topBar = 'pointer-events-none absolute inset-x-0 top-0 h-1';

function paymentMethodLabel(method: string) {
  return method === 'wallet' ? 'Wallet' : method === 'paystack' ? 'Paystack' : method.replaceAll('_', ' ');
}

function Dashboard() {
  const { data } = useSuspenseQuery(overviewOptions);
  const stats = useQuery(dashboardStatsOptions);
  const catalogue = useQuery(catalogueQueryOptions);
  const [networkSlug, setNetworkSlug] = useState<string | null>(null);
  const [bundle, setBundle] = useState<BundleItem | null>(null);

  const customerName = data.profile.full_name.trim() || 'there';
  const networks = catalogue.data?.networks ?? [];
  const activeNetwork = networks.find((network) => network.slug === networkSlug) ?? networks[0];
  const networkBundles = activeNetwork ? (catalogue.data?.bundles ?? []).filter((item) => item.network_id === activeNetwork.id).sort((a, b) => Number(b.popular) - Number(a.popular) || a.sort_order - b.sort_order).slice(0, 4) : [];
  const networkOf = (id: string) => networks.find((network) => network.id === id);
  const figure = (value: string) => stats.isPending ? <Skeleton className="mx-auto h-8 w-24 bg-current/15" /> : stats.isError ? <span className="opacity-60">—</span> : value;

  const statCards: Array<{ title: string; value: React.ReactNode; icon: LucideIcon }> = [
    { title: 'Wallet Balance', value: formatGhs(data.wallet.balance_pesewas), icon: Wallet },
    { title: 'Orders Today', value: figure(String(stats.data?.ordersToday ?? 0)), icon: ShoppingBag },
    { title: 'Data Purchased', value: figure(formatDataAmount(stats.data?.dataPurchasedMb ?? 0)), icon: Database },
    { title: 'Total Spent', value: figure(formatGhs(stats.data?.totalSpentPesewas ?? 0)), icon: TrendingUp },
  ];

  return <DashboardLayout>
    <section className={`relative overflow-hidden rounded-3xl p-5 shadow-lift sm:p-7 ${heroPanel}`} aria-labelledby="welcome-heading">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 id="welcome-heading" className="break-words text-2xl font-black leading-tight tracking-tight sm:text-3xl">Welcome back, {customerName}!</h1>
          <p className="mt-1 text-sm opacity-85 sm:text-base"><span data-testid="greeting">{ghanaGreeting(new Date())}</span>! Welcome to My Data Link GH</p>
          <p className="mt-3 inline-flex rounded-full bg-white/10 px-4 py-1.5 text-xs font-bold text-white ring-1 ring-white/25 sm:text-sm md:bg-navy md:ring-0">Your Trusted Data Marketplace</p>
        </div>
        <Link to="/profile" aria-label="My profile" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-transform hover:scale-105 md:bg-white md:text-[oklch(0.68_0.17_62)] md:shadow-soft"><UserRound size={22} /></Link>
      </div>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Link to="/wallet" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[oklch(0.68_0.17_157)] px-5 text-sm font-extrabold text-white shadow-soft transition-colors hover:bg-[oklch(0.63_0.17_157)]"><CreditCard size={18} />Top Up Wallet</Link>
        <Link to="/marketplace" className={heroChip}><Smartphone size={17} />Buy Data</Link>
        <Link to="/orders" className={heroChip}><ShoppingBag size={17} />Orders</Link>
        <Link to="/transactions" className={heroChip}><Receipt size={17} />Transactions</Link>
        <Link to="/track-order" className={heroChip}><MapPin size={17} />Track Order</Link>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 md:border-navy/10">
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs opacity-85 sm:text-sm">
          <li className="inline-flex items-center gap-1.5"><ShieldCheck size={15} />Secure payment</li>
          <li className="inline-flex items-center gap-1.5"><MapPin size={15} />Order tracking</li>
          <li className="inline-flex items-center gap-1.5"><Signal size={15} />All networks</li>
        </ul>
        <Link to="/support" className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-bold text-white transition-colors hover:bg-white/20 md:bg-[oklch(0.7_0.17_55)] md:hover:bg-[oklch(0.66_0.17_55)]"><LifeBuoy size={16} />Need Help<ChevronRight size={16} /></Link>
      </div>
    </section>

    <AdSlot placement="dashboard" className="mt-5" />

    <section className="relative mt-5 overflow-hidden rounded-3xl bg-card p-4 shadow-soft sm:p-6" aria-labelledby="network-heading">
      <div className={`${topBar} bg-gradient-to-r from-primary via-[oklch(0.62_0.22_25)] to-[oklch(0.55_0.2_262)]`} aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="network-heading" className="text-lg font-extrabold sm:text-xl">Place New Order</h2>
        {activeNetwork && <Link to="/networks/$slug" params={{ slug: activeNetwork.slug }} className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-[oklch(0.6_0.16_60)]">All {activeNetwork.name} bundles<ArrowRight size={15} /></Link>}
      </div>
      {catalogue.isPending ? <div className="mt-4 grid grid-cols-3 gap-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-28 rounded-2xl" />)}</div>
        : catalogue.isError ? <div className="mt-4 rounded-2xl border border-dashed p-8 text-center"><h3 className="font-bold">Bundles could not be loaded</h3><p className="mt-2 text-sm text-muted-foreground">Please try again. Nothing has been charged.</p><Button variant="outline" className="mt-4" onClick={() => catalogue.refetch()}><RefreshCw size={15} />Try again</Button></div>
        : !networks.length ? <div className="mt-4 rounded-2xl border border-dashed p-8 text-center"><h3 className="font-bold">No networks available</h3><p className="mt-2 text-sm text-muted-foreground">Bundles will appear here as soon as they are on sale.</p></div>
        : <>
          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-5" role="radiogroup" aria-label="Network">
            {networks.map((network) => { const selected = network.id === activeNetwork?.id; return <button key={network.id} type="button" role="radio" aria-checked={selected} onClick={() => setNetworkSlug(network.slug)} className={`relative flex min-w-0 flex-col items-center gap-2 rounded-2xl border px-2 py-3.5 text-center transition-all hover:-translate-y-0.5 hover:shadow-soft sm:py-5 ${networkTint(network.slug)} ${selected ? 'ring-2 ring-navy ring-offset-2' : ''}`}>
              <NetworkBadge network={network.slug} className="h-14 w-14 sm:h-[4.25rem] sm:w-[4.25rem]" />
              <span className="max-w-full truncate text-sm font-semibold sm:text-base">{network.name}</span>
              {selected && <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-navy text-navy-foreground"><Check size={13} /></span>}
            </button>; })}
          </div>
          {networkBundles.length ? <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {networkBundles.map((item) => <article key={item.id} className="flex min-w-0 flex-col rounded-2xl border bg-[oklch(0.985_0.003_250)] p-4">
              <p className="text-2xl font-black tracking-tight">{item.size_label}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{item.validity}</p>
              <p className="mt-3 text-base font-extrabold">{formatGhs(item.price_pesewas)}</p>
              <Button className="mt-3 h-11 w-full" onClick={() => setBundle(item)}>Buy now</Button>
            </article>)}
          </div> : <div className="mt-4 rounded-2xl border border-dashed p-8 text-center"><h3 className="font-bold">No {activeNetwork?.name} bundles right now</h3><p className="mt-2 text-sm text-muted-foreground">Choose another network or check back soon.</p></div>}
        </>}
    </section>

    <section className={`mt-5 rounded-3xl px-3 py-6 shadow-lift sm:px-6 sm:py-8 ${heroPanel}`} aria-labelledby="stats-heading">
      <h2 id="stats-heading" className="sr-only">Your account in numbers</h2>
      <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-4">
        {statCards.map((card, index) => <div key={card.title} data-stat={card.title} className="flex min-w-0 flex-col items-center text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 text-[oklch(0.82_0.09_245)] md:h-20 md:w-20 md:bg-navy md:text-primary"><card.icon size={26} /></span>
          <p className="mt-3 text-sm font-medium opacity-85 sm:text-base">{card.title}</p>
          <div className="mt-1 max-w-full break-words text-xl font-black tracking-tight sm:text-2xl">{card.value}</div>
          {index === 0 && <Link to="/wallet" className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-full bg-[oklch(0.62_0.17_252)] px-4 text-sm font-bold text-white transition-colors hover:bg-[oklch(0.57_0.17_252)] md:bg-navy md:text-primary md:hover:bg-navy/90"><Plus size={15} />Top Up</Link>}
        </div>)}
      </div>
      {stats.isError && <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 text-sm text-foreground"><p className="text-muted-foreground">Today's orders, data and spending could not be loaded. Your wallet balance is correct.</p><Button variant="outline" size="sm" onClick={() => stats.refetch()}><RefreshCw size={14} />Try again</Button></div>}
    </section>

    <section className="relative mt-5 overflow-hidden rounded-3xl bg-card p-4 shadow-soft sm:p-6" aria-labelledby="orders-heading">
      <div className={`${topBar} bg-gradient-to-r from-[oklch(0.33_0.07_255)] to-[oklch(0.62_0.17_252)] md:from-primary md:to-[oklch(0.77_0.17_64)]`} aria-hidden="true" />
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="orders-heading" className="flex items-center gap-2.5 text-lg font-extrabold sm:text-xl">Recent Orders{data.orders.length > 0 && <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-accent px-2 text-sm font-semibold text-[oklch(0.6_0.16_60)]">{data.orders.length}</span>}</h2>
        <Link to="/orders" className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-accent px-4 text-sm font-semibold text-[oklch(0.6_0.16_60)] transition-colors hover:bg-primary/25">View All<ChevronRight size={16} /></Link>
      </div>
      {data.orders.length ? <ul className="grid gap-2.5">{data.orders.map((order) => { const network = networkOf(order.network_id); return <li key={order.id}>
        <Link to="/orders/$id" params={{ id: order.id }} className="flex items-center gap-3 rounded-2xl bg-[oklch(0.975_0.003_250)] p-3 transition-colors hover:bg-muted sm:gap-4 sm:px-4">
          <NetworkBadge network={network?.slug ?? network?.name ?? ''} className="h-11 w-11" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2"><span className="text-base font-extrabold">{order.recipient_phone}</span><span className="basis-full text-xs font-medium text-muted-foreground sm:basis-auto">{network?.name ?? '—'} · {order.bundle_size}</span></span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{formatDate(order.created_at)} · <span className="capitalize">{paymentMethodLabel(order.payment_method)}</span></span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row-reverse sm:items-center sm:gap-4"><span className="text-base font-extrabold">{formatGhs(order.amount_pesewas)}</span><Status value={order.status} /></span>
        </Link>
      </li>; })}</ul>
        : <div className="rounded-2xl border border-dashed p-10 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent"><ShoppingBag size={22} /></span><h3 className="mt-4 font-bold">No orders yet</h3><p className="mt-2 text-sm text-muted-foreground">Choose a bundle to place your first order.</p><Button asChild className="mt-5"><Link to="/marketplace">Buy Data<ArrowRight size={16} /></Link></Button></div>}
    </section>

    <section className="relative mt-5 overflow-hidden rounded-3xl bg-card p-4 shadow-soft sm:p-6" aria-labelledby="actions-heading">
      <div className={`${topBar} bg-gradient-to-r from-[oklch(0.33_0.07_255)] to-[oklch(0.62_0.17_252)] md:from-primary md:to-[oklch(0.77_0.17_64)]`} aria-hidden="true" />
      <h2 id="actions-heading" className="mb-4 text-lg font-extrabold sm:text-xl">Quick Actions</h2>
      <div className="grid grid-cols-4 gap-2 sm:gap-4 lg:grid-cols-7">
        {quickActions.map((action) => <Link key={action.to} to={action.to} className="group flex min-h-[5.75rem] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl bg-[oklch(0.965_0.012_250)] px-1 py-3 text-center transition-all hover:-translate-y-0.5 hover:shadow-soft md:bg-accent sm:min-h-[6.75rem]">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105 sm:h-12 sm:w-12 ${action.highlight ? 'bg-[oklch(0.68_0.15_250)] text-white md:bg-primary md:text-primary-foreground' : 'bg-navy text-white md:text-primary'}`}><action.icon size={21} /></span>
          <span className="max-w-full text-[11px] font-medium leading-tight sm:text-sm">{action.label}</span>
        </Link>)}
      </div>
    </section>

    {bundle && activeNetwork && <CheckoutFlow key={bundle.id} bundle={bundle} networkName={(networks.find((network) => network.id === bundle.network_id) ?? activeNetwork).name} networkSlug={(networks.find((network) => network.id === bundle.network_id) ?? activeNetwork).slug} onClose={() => setBundle(null)} />}
  </DashboardLayout>;
}
