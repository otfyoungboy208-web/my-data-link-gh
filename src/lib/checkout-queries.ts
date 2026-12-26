import { queryOptions } from "@tanstack/react-query";
import { getDeliveryNotices, getDeliveryTracker, getWalletBalance } from "./checkout.functions";

export const deliveryNoticesOptions = queryOptions({ queryKey: ["delivery-notices"], queryFn: () => getDeliveryNotices(), staleTime: 5 * 60_000 });
export const walletBalanceOptions = queryOptions({ queryKey: ["wallet", "balance"], queryFn: () => getWalletBalance(), staleTime: 0 });
/** Refreshed every 30 seconds, within the 10–30 seconds the provider's documentation suggests. */
export const deliveryTrackerOptions = queryOptions({ queryKey: ["delivery-tracker"], queryFn: () => getDeliveryTracker(), staleTime: 25_000, refetchInterval: 30_000, retry: 1 });
