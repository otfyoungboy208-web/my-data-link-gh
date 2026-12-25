import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Clock3, Database, LifeBuoy, MapPin, Plus, Receipt, RefreshCw, ShoppingBag, Smartphone, TrendingUp, UserRound, Wallet, type LucideIcon } from 'lucide-react';
import { DashboardLayout } from '@/components/dashboard-layout';
import { NetworkMark } from '@/components/brand';
import { PurchaseDialog } from '@/components/purchase-dialog';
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

const quickActions: Array<{ to: '/marketplace' | '/wallet' | '/orders' | '/transactions' | '/track-order' | '/support' | '/profile'; label: string; hint: string; icon: LucideIcon }> = [
  { to: '/marketplace', label: 'Buy Data', hint: 'All bundles', icon: Smartphone },
  { to: '/wallet', label: 'Top Up Wallet', hint: 'Add funds', icon: Plus },
  { to: '/orders', label: 'My Orders', hint: 'Order history', icon: ShoppingBag },
  { to: '/transactions', label: 'Transactions', hint: 'Payments', icon: Receipt },
  { to: '/track-order', label: 'Track Order', hint: 'By reference', icon: MapPin },
  { to: '/support', label: 'Support', hint: 'Get help', icon: LifeBuoy },
  { to: '/profile', label: 'My Profile', hint: 'Your details', icon: UserRound },
];

function paymentMethodLabel(method: string) {
  return method === 'wallet' ? 'Wallet' : method === 'paystack' ? 'Paystack' : method.replaceAll('_', ' ');
}

function Dashboard() {
  const { data } = useSuspenseQuery(overviewOptions);
  const stats = useQuery(dashboardStatsOptions);
  const catalogue = useQuery(catalogueQueryOptions);
  const [networkSlug, setNetworkSlug] = useState<string | null>(null);
  const [bundle, setBundle] = useState<BundleItem | null>(null);

  const firstName = data.profile.full_name.trim().split(' ')[0] || 'there';
  const networks = catalogue.data?.networks ?? [];
  const activeNetwork = networks.find((network) => network.slug === networkSlug) ?? networks[0];
  const networkBundles = activeNetwork ? (catalogue.data?.bundles ?? []).filter((item) => item.network_id === activeNetwork.id).sort((a, b) => Number(b.popular) - Number(a.popular) || a.sort_order - b.sort_order).slice(0, 4) : [];
  const networkName = (id: string) => networks.find((network) => network.id === id)?.name ?? '—';
  const figure = (value: string) => stats.isPending ? <Skeleton className="h-8 w-24 bg-navy-foreground/15" /> : stats.isError ? <span className="text-navy-foreground/60">—</span> : value;

  const statCards: Array<{ title: string; value: React.ReactNode; note: string; icon: LucideIcon }> = [
    { title: 'Wallet Balance', value: formatGhs(data.wallet.balance_pesewas), note: 'Available now', icon: Wallet },
    { title: 'Orders Today', value: figure(String(stats.data?.ordersToday ?? 0)), note: 'Placed since midnight', icon: ShoppingBag },
    { title: 'Data Purchased', value: figure(formatDataAmount(stats.data?.dataPurchasedMb ?? 0)), note: 'Delivered bundles', icon: Database },
    { title: 'Total Spent', value: figure(formatGhs(stats.data?.totalSpentPesewas ?? 0)), note: 'Verified payments', icon: TrendingUp },
  ];

  return <DashboardLayout>
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[oklch(0.9_0.16_95)] via-primary to-[oklch(0.74_0.175_58)] p-6 text-primary-foreground shadow-lift sm:p-8 lg:p-10" aria-labelledby="welcome-heading">
      <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/25 blur-2xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 h-56 w-56 rounded-full bg-[oklch(0.7_0.19_45)]/40 blur-3xl" aria-hidden="true" />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-navy/10 px-3 py-1 text-xs font-bold uppercase tracking-wider"><Clock3 size={14} />{ghanaGreeting(new Date())}</p>
          <h1 id="welcome-heading" className="mt-4 break-words text-3xl font-black leading-tight tracking-tight sm:text-4xl">Welcome back, {firstName}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-primary-foreground/80 sm:text-base">Buy affordable data in a few taps, keep your wallet topped up and follow every order from one place.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:shrink-0">
          <Button asChild size="lg" className="h-12 bg-navy px-5 text-navy-foreground shadow-soft hover:bg-navy/90"><Link to="/marketplace"><Smartphone size={18} />Buy Data</Link></Button>
          <Button asChild size="lg" variant="outline" className="h-12 border-navy/20 bg-white/70 px-5 text-primary-foreground hover:bg-white"><Link to="/wallet"><Plus size={18} />Top Up Wallet</Link></Button>
        </div>
      </div>
    </section>

    <section className="mt-6" aria-labelledby="stats-heading">
      <h2 id="stats-heading" className="sr-only">Your account in numbers</h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map((card) => <div key={card.title} className="min-w-0 rounded-2xl bg-navy p-4 text-navy-foreground shadow-soft sm:p-6">
          <div className="flex items-center justify-between gap-2"><p className="text-xs font-medium text-navy-foreground/70 sm:text-sm">{card.title}</p><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"><card.icon size={18} /></span></div>
          <div className="mt-3 break-words text-xl font-black tracking-tight sm:mt-4 sm:text-3xl">{card.value}</div>
          <p className="mt-1 text-[11px] text-navy-foreground/55 sm:text-xs">{card.note}</p>
        </div>)}
      </div>
      {stats.isError && <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm"><p className="text-muted-foreground">Today's orders, data and spending could not be loaded. Your wallet balance is correct.</p><Button variant="outline" size="sm" onClick={() => stats.refetch()}><RefreshCw size={14} />Try again</Button></div>}
    </section>

    <section className="surface-card mt-6 p-5 sm:p-6" aria-labelledby="network-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="network-heading" className="text-lg font-bold">Choose a network</h2><p className="mt-1 text-sm text-muted-foreground">Pick a network to see its most popular bundles.</p></div>
        {activeNetwork && <Link to="/networks/$slug" params={{ slug: activeNetwork.slug }} className="inline-flex min-h-11 items-center gap-1 text-sm font-bold">All {activeNetwork.name} bundles<ArrowRight size={15} /></Link>}
      </div>
      {catalogue.isPending ? <div className="mt-5 grid gap-3 sm:grid-cols-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-20 rounded-2xl" />)}</div>
        : catalogue.isError ? <div className="mt-5 rounded-xl border border-dashed p-8 text-center"><h3 className="font-bold">Bundles could not be loaded</h3><p className="mt-2 text-sm text-muted-foreground">Please try again. Nothing has been charged.</p><Button variant="outline" className="mt-4" onClick={() => catalogue.refetch()}><RefreshCw size={15} />Try again</Button></div>
        : !networks.length ? <div className="mt-5 rounded-xl border border-dashed p-8 text-center"><h3 className="font-bold">No networks available</h3><p className="mt-2 text-sm text-muted-foreground">Bundles will appear here as soon as they are on sale.</p></div>
        : <>
          <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="Network">
            {networks.map((network) => { const selected = network.id === activeNetwork?.id; return <button key={network.id} type="button" role="radio" aria-checked={selected} onClick={() => setNetworkSlug(network.slug)} className={`relative flex min-h-20 min-w-0 flex-col items-center gap-2 rounded-2xl border-2 p-3 text-center transition-all sm:flex-row sm:gap-4 sm:p-4 sm:text-left ${selected ? 'border-primary bg-accent shadow-soft' : 'border-border bg-card hover:border-primary/50 hover:bg-muted'}`}>
              <NetworkMark network={network.slug} />
              <span className="min-w-0 sm:flex-1"><span className="block text-sm font-bold sm:text-base">{network.name}</span><span className="hidden truncate text-xs text-muted-foreground sm:block">Data bundles</span></span>
              {selected && <span className="absolute right-2 top-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy text-navy-foreground sm:static sm:h-6 sm:w-6"><Check size={13} /></span>}
            </button>; })}
          </div>
          {networkBundles.length ? <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {networkBundles.map((item) => <article key={item.id} className="flex min-w-0 flex-col rounded-2xl border bg-background p-4">
              <p className="text-2xl font-black tracking-tight">{item.size_label}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{item.validity}</p>
              <p className="mt-3 text-base font-extrabold">{formatGhs(item.price_pesewas)}</p>
              <Button className="mt-3 h-11 w-full" onClick={() => setBundle(item)}>Buy now</Button>
            </article>)}
          </div> : <div className="mt-4 rounded-xl border border-dashed p-8 text-center"><h3 className="font-bold">No {activeNetwork?.name} bundles right now</h3><p className="mt-2 text-sm text-muted-foreground">Choose another network or check back soon.</p></div>}
        </>}
    </section>

    <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <section className="surface-card min-w-0 p-5 sm:p-6" aria-labelledby="orders-heading">
        <div className="mb-4 flex items-center justify-between gap-3"><h2 id="orders-heading" className="text-lg font-bold">Recent Orders</h2><Link to="/orders" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold">View All<ArrowRight size={15} /></Link></div>
        {data.orders.length ? <>
          <div className="hidden md:block">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b text-xs uppercase tracking-wider text-muted-foreground"><th className="pb-3 font-semibold">Recipient</th><th className="pb-3 font-semibold">Network</th><th className="pb-3 font-semibold">Bundle</th><th className="pb-3 font-semibold">Amount</th><th className="pb-3 font-semibold">Date</th><th className="pb-3 font-semibold">Paid with</th><th className="pb-3 text-right font-semibold">Status</th></tr></thead>
              <tbody className="divide-y">{data.orders.map((order) => <tr key={order.id} className="transition-colors hover:bg-muted/60">
                <td className="py-3.5 pr-3 font-semibold"><Link to="/orders/$id" params={{ id: order.id }} className="hover:underline">{order.recipient_phone}</Link></td>
                <td className="py-3.5 pr-3">{networkName(order.network_id)}</td>
                <td className="py-3.5 pr-3 font-semibold">{order.bundle_size}</td>
                <td className="py-3.5 pr-3 font-semibold">{formatGhs(order.amount_pesewas)}</td>
                <td className="py-3.5 pr-3 text-xs text-muted-foreground">{formatDate(order.created_at)}</td>
                <td className="py-3.5 pr-3 capitalize">{paymentMethodLabel(order.payment_method)}</td>
                <td className="py-3.5 text-right"><Status value={order.status} /></td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">{data.orders.map((order) => <Link key={order.id} to="/orders/$id" params={{ id: order.id }} className="block rounded-2xl border bg-background p-4">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-bold">{order.recipient_phone}</p><p className="mt-0.5 text-sm text-muted-foreground">{networkName(order.network_id)} · {order.bundle_size}</p></div><Status value={order.status} /></div>
            <div className="mt-3 flex items-end justify-between gap-3 border-t pt-3"><div className="min-w-0 text-xs text-muted-foreground"><p>{formatDate(order.created_at)}</p><p className="mt-0.5">Paid with {paymentMethodLabel(order.payment_method)}</p></div><p className="shrink-0 text-base font-extrabold">{formatGhs(order.amount_pesewas)}</p></div>
          </Link>)}</div>
        </> : <div className="rounded-2xl border border-dashed p-10 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent"><ShoppingBag size={22} /></span><h3 className="mt-4 font-bold">No orders yet</h3><p className="mt-2 text-sm text-muted-foreground">Choose a bundle to place your first order.</p><Button asChild className="mt-5"><Link to="/marketplace">Buy Data<ArrowRight size={16} /></Link></Button></div>}
      </section>

      <section className="surface-card min-w-0 p-5 sm:p-6" aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="mb-4 text-lg font-bold">Quick Actions</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-7 xl:grid-cols-2">
          {quickActions.map((action) => <Link key={action.to} to={action.to} className="group flex min-h-[5.5rem] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border bg-background p-2.5 text-center transition-all hover:-translate-y-0.5 hover:border-primary hover:shadow-soft xl:min-h-[4.5rem] xl:flex-row xl:justify-start xl:gap-3 xl:p-3 xl:text-left">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground"><action.icon size={19} /></span>
            <span className="min-w-0 max-w-full"><span className="block text-xs font-bold leading-tight xl:truncate xl:text-sm">{action.label}</span><span className="hidden truncate text-xs text-muted-foreground xl:block">{action.hint}</span></span>
          </Link>)}
        </div>
      </section>
    </div>

    {bundle && activeNetwork && <PurchaseDialog bundle={bundle} network={networks.find((network) => network.id === bundle.network_id)?.name ?? activeNetwork.name} open onOpenChange={(open) => { if (!open) setBundle(null); }} />}
  </DashboardLayout>;
}
