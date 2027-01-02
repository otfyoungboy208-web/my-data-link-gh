import { useEffect, useRef } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { getActiveAds, trackAdEvent } from "@/lib/ads.functions";
import type { AdPlacement, PublicAd } from "@/lib/ads";
import { cn } from "@/lib/utils";

export const adsQueryOptions = queryOptions({
  queryKey: ["advertisements", "live"],
  queryFn: () => getActiveAds(),
  staleTime: 5 * 60_000,
});

// One view is counted per advertisement and placement in each browser tab session.
function countOnce(id: string, placement: string): boolean {
  const key = `mdl:ad-seen:${id}:${placement}`;
  try {
    if (window.sessionStorage.getItem(key)) return false;
    window.sessionStorage.setItem(key, "1");
  } catch {
    /* private browsing: count the view */
  }
  return true;
}

/** The advertisement card itself. Also used by the admin preview, where nothing is counted. */
export function AdCard({
  ad,
  placement,
  preview = false,
}: {
  ad: Pick<PublicAd, "id" | "title" | "description" | "destinationUrl" | "imageUrl">;
  placement: string;
  preview?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (preview || !ref.current) return;
    const node = ref.current;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        if (countOnce(ad.id, placement))
          trackAdEvent({ data: { id: ad.id, kind: "impression" } }).catch(() => undefined);
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ad.id, placement, preview]);

  const external = ad.destinationUrl.startsWith("https://");
  const body = (
    <>
      {ad.imageUrl && (
        <img
          src={ad.imageUrl}
          alt=""
          loading="lazy"
          className="h-28 w-full shrink-0 object-cover sm:h-auto sm:w-44 sm:self-stretch md:w-56"
        />
      )}
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-4 sm:p-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          Sponsored
        </span>
        <span className="break-words text-base font-extrabold leading-snug sm:text-lg">
          {ad.title}
        </span>
        {ad.description && (
          <span className="break-words text-sm leading-6 text-muted-foreground">
            {ad.description}
          </span>
        )}
        {ad.destinationUrl && (
          <span className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-[oklch(0.55_0.16_60)]">
            Learn more
            <ArrowUpRight size={15} />
          </span>
        )}
      </span>
    </>
  );
  const shell =
    "flex w-full flex-col overflow-hidden rounded-2xl border bg-card text-left shadow-soft sm:flex-row";
  return (
    <aside ref={ref} aria-label="Advertisement" data-testid="advertisement" data-ad-id={ad.id}>
      {ad.destinationUrl ? (
        <a
          href={ad.destinationUrl}
          className={cn(shell, "transition-shadow hover:shadow-lift")}
          {...(external ? { target: "_blank", rel: "noopener noreferrer sponsored" } : {})}
          onClick={(event) => {
            if (preview) {
              event.preventDefault();
              return;
            }
            trackAdEvent({ data: { id: ad.id, kind: "click" } }).catch(() => undefined);
          }}
        >
          {body}
        </a>
      ) : (
        <div className={shell}>{body}</div>
      )}
    </aside>
  );
}

/** Shows the newest live advertisement chosen for this place, or nothing at all. */
export function AdSlot({ placement, className }: { placement: AdPlacement; className?: string }) {
  const { data } = useQuery(adsQueryOptions);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const ad = (data ?? []).find((item) => item.placements.includes(placement));
  // Payment pages stay free of advertisements so nothing competes with checkout.
  if (!ad || pathname.startsWith("/payment")) return null;
  return (
    <div className={className}>
      <AdCard ad={ad} placement={placement} />
    </div>
  );
}
