export function providerNetwork(slug:string){const mapping:Record<string,string>={mtn:'YELLO',telecel:'TELECEL',airteltigo:'AT_PREMIUM'};const network=mapping[slug];if(!network)throw new Error('Unsupported network');return network;}
export function providerCapacity(capacityMb:number){if(!Number.isFinite(capacityMb)||capacityMb<=0)throw new Error('Invalid bundle capacity');return String(capacityMb/1024);}
export function mapProviderStatus(status:string):'PROCESSING'|'COMPLETED'|'FAILED'{if(status==='completed')return 'COMPLETED';if(['failed','refunded','cancelled'].includes(status))return 'FAILED';return 'PROCESSING';}
export function canCancelProviderOrder(status:string){return ['pending','waiting'].includes(status);}

// ---- Checkout safety rules -------------------------------------------------

type Loose = Record<string, unknown>;
function asObject(value: unknown): Loose { return value && typeof value === 'object' && !Array.isArray(value) ? (value as Loose) : {}; }

/** The MTN number check only decides the outcome for bundles above 1GB; for everything else its result is never used. */
export function numberCheckRequired(networkSlug: string, capacityMb: number) {
  return networkSlug === 'mtn' && Number(providerCapacity(capacityMb)) > 1;
}

/** Reads a provider capacity such as 1, "1", "1GB" or "500MB" as gigabytes. Anything else is unreadable (null). */
export function parseProviderCapacityGb(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(gb|mb)?\s*$/i.exec(value);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return match[2]?.toLowerCase() === 'mb' ? amount / 1024 : amount;
}

export type ProviderPackageMatch =
  | { kind: 'found'; price: number | null }
  | { kind: 'out_of_stock' }
  | { kind: 'not_listed'; listed: number[] }
  | { kind: 'unrecognised' };

/**
 * Finds one bundle in the provider's package list without assuming a single response layout.
 * Accepted layouts: { NETWORK: [packages] }, [packages], or { packages: [packages] }.
 * A package explicitly marked out of stock, inactive or unavailable is never reported as found.
 */
export function findProviderPackage(data: unknown, network: string, capacityGb: number): ProviderPackageMatch {
  let rows: unknown[] | null = null;
  if (Array.isArray(data)) rows = data;
  else {
    const keyed = asObject(data);
    if (Array.isArray(keyed[network])) rows = keyed[network] as unknown[];
    else if (Array.isArray(keyed['packages'])) rows = keyed['packages'] as unknown[];
  }
  if (!rows) return { kind: 'unrecognised' };
  const packages = rows.map(asObject).filter((row) => {
    const rowNetwork = row['network'] ?? row['networkKey'];
    return typeof rowNetwork !== 'string' || rowNetwork.toUpperCase() === network.toUpperCase();
  });
  const listed: number[] = [];
  let outOfStock = false;
  for (const row of packages) {
    const capacity = parseProviderCapacityGb(row['capacity']);
    if (capacity === null) continue;
    listed.push(capacity);
    if (Math.abs(capacity - capacityGb) > 1e-9) continue;
    if (row['inStock'] === false || row['available'] === false || row['active'] === false) { outOfStock = true; continue; }
    const price = typeof row['price'] === 'number' ? row['price'] : typeof row['price'] === 'string' ? Number(row['price']) : NaN;
    return { kind: 'found', price: Number.isFinite(price) && price >= 0 ? price : null };
  }
  if (outOfStock) return { kind: 'out_of_stock' };
  if (packages.length > 0 && listed.length === 0) return { kind: 'unrecognised' };
  return { kind: 'not_listed', listed };
}

export type ProviderFailure = 'refused' | 'ambiguous';
/**
 * Decides whether a failed delivery request may be sent again.
 * "refused": the provider clearly did not accept it (a 4xx answer, rate limiting or "service unavailable").
 * "ambiguous": a timeout, dropped connection, unreadable answer or any other server error — the provider may
 * have accepted the request, so it must never be re-sent automatically.
 */
export function classifyProviderFailure(failure: { httpStatus?: number; readable?: boolean }): ProviderFailure {
  const status = failure.httpStatus;
  if (!failure.readable || typeof status !== 'number') return 'ambiguous';
  if (status === 429 || status === 503) return 'refused';
  if (status >= 400 && status < 500 && status !== 408 && status !== 409) return 'refused';
  return 'ambiguous';
}

export const MAX_DELIVERY_ATTEMPTS = 3;
export const DELIVERY_RETRY_WAIT_MS = 2 * 60 * 1000;
export const STALE_SUBMISSION_MS = 10 * 60 * 1000;

export type DeliveryStep = 'none' | 'check_status' | 'submit' | 'resubmit' | 'refund' | 'needs_review' | 'wait';
/** One place that decides what recovery may do with a paid order. It never returns "resubmit" for an ambiguous failure. */
export function nextDeliveryStep(order: { status: string; payment_status: string; provider_reference: string | null; delivery_claimed_at: string | null; provider_status: string | null; provider_checked_at: string | null }, attempts: number, now: number = Date.now()): DeliveryStep {
  if (['COMPLETED', 'REFUNDED', 'FAILED'].includes(order.status) || order.payment_status !== 'success') return 'none';
  if (order.provider_reference) return 'check_status';
  if (!order.delivery_claimed_at) return 'submit';
  const lastTouched = Date.parse(order.provider_checked_at ?? order.delivery_claimed_at);
  const age = Number.isFinite(lastTouched) ? now - lastTouched : Number.POSITIVE_INFINITY;
  if (order.provider_status === 'retry_safe') {
    if (attempts >= MAX_DELIVERY_ATTEMPTS) return 'refund';
    return age >= DELIVERY_RETRY_WAIT_MS ? 'resubmit' : 'wait';
  }
  if (order.provider_status === 'resubmitting' || order.provider_status === null || order.provider_status === 'bulk_submitted') return age >= STALE_SUBMISSION_MS ? 'needs_review' : 'wait';
  return 'needs_review';
}

/** Idempotency keys a checkout may use after an earlier attempt failed before any payment page was shown. */
export function retryKeys(idempotencyKey: string) { return [idempotencyKey, `${idempotencyKey}-r1`, `${idempotencyKey}-r2`, `${idempotencyKey}-r3`]; }
