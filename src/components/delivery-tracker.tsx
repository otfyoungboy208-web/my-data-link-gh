import { useQuery } from "@tanstack/react-query";
import { Activity, CircleAlert, RefreshCw } from "lucide-react";
import { deliveryTrackerOptions } from "@/lib/checkout-queries";

const statLabels = { checked: "Checked", delivered: "Delivered", partial: "Partly delivered", pending: "Pending", failed: "Failed" } as const;
const scannerLabels = { active: "Scanner active", waiting: "Scanner paused between checks", idle: "Scanner not running" } as const;
const scannerDots = { active: "bg-success", waiting: "bg-mtn", idle: "bg-muted-foreground" } as const;
function clock(value: string) {
  return new Intl.DateTimeFormat("en-GH", { timeStyle: "medium", timeZone: "Africa/Accra" }).format(new Date(value));
}

/**
 * One general delivery tracker for the whole delivery service. It is not specific to any network and shows
 * only what the provider reports; when the provider cannot be reached it says so and shows no figures.
 */
export function DeliveryTrackerPanel() {
  const query = useQuery(deliveryTrackerOptions);
  const data = query.data;
  return (
    <section aria-labelledby="delivery-tracker-heading" className="surface-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-navy"><Activity className="h-5 w-5" /></span>
          <div><h2 id="delivery-tracker-heading" className="text-lg font-bold">General delivery tracker</h2><p className="text-sm text-muted-foreground">Live from our data provider. Covers deliveries on all networks — not specific to this one.</p></div>
        </div>
        <button type="button" onClick={() => query.refetch()} disabled={query.isFetching} className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold disabled:opacity-60"><RefreshCw className={query.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />Refresh</button>
      </div>
      <div aria-live="polite" className="mt-4">
        {query.isPending && <div role="status" className="grid gap-3"><span className="sr-only">Loading the delivery tracker…</span><div className="h-5 w-2/3 animate-pulse rounded bg-muted" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{[0, 1, 2, 3, 4].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div></div>}
        {query.isError && !data && <p className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />The delivery tracker could not be loaded. Check your connection and tap Refresh.</p>}
        {data && !data.available && <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />The delivery tracker is unavailable right now, so no delivery figures are shown. Your own order status is always in your orders.</p>}
        {data?.available && <div className="grid gap-4">
          {data.tracker.scanner && <p className="flex items-center gap-2 text-sm font-semibold"><span className={`h-2.5 w-2.5 rounded-full ${scannerDots[data.tracker.scanner]}`} />{scannerLabels[data.tracker.scanner]}</p>}
          {data.tracker.message && <p className="text-sm leading-6">{data.tracker.message}</p>}
          {data.tracker.stats.length > 0 && <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">{data.tracker.stats.map((stat) => <div key={stat.key} className="rounded-xl bg-muted p-3"><dt className="text-xs text-muted-foreground">{statLabels[stat.key]}</dt><dd className="mt-1 text-xl font-black">{stat.value.toLocaleString("en-GH")}</dd></div>)}</dl>}
          {data.tracker.stats.length > 0 && <p className="-mt-2 text-xs text-muted-foreground">Figures are for the provider's current delivery scan.</p>}
          {(data.tracker.lastDelivered || data.tracker.checkingNow) && <ul className="grid gap-2 text-sm">{data.tracker.lastDelivered && <li className="rounded-xl border p-3"><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Last delivered</span>{data.tracker.lastDelivered}</li>}{data.tracker.checkingNow && <li className="rounded-xl border p-3"><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Checking now</span>{data.tracker.checkingNow}</li>}</ul>}
          {!data.tracker.scanner && !data.tracker.message && !data.tracker.stats.length && !data.tracker.lastDelivered && !data.tracker.checkingNow && <p className="text-sm text-muted-foreground">The provider sent no delivery information just now.</p>}
        </div>}
      </div>
      {data && <p className="mt-4 text-xs text-muted-foreground">Last updated {clock(data.fetchedAt)} (Ghana time){query.isError ? " · the latest refresh failed" : ""} · refreshes every 30 seconds</p>}
    </section>
  );
}
