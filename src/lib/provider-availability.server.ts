import { dataMart, object, isTemporaryProviderError, DataMartError } from './datamart.server';
import { providerNetwork, providerCapacity, numberCheckRequired, findProviderPackage, type ProviderPackageMatch } from './datamart-rules';

const NOT_CHARGED = 'No payment has been taken.';
/** An error whose message is safe and clear enough to show to a customer. */
export class CheckoutBlockedError extends Error {}

function describeShape(data: unknown) {
  if (Array.isArray(data)) return `list of ${data.length}`;
  if (data && typeof data === 'object') return `object with keys ${Object.keys(data).slice(0, 12).join(',')}`;
  return typeof data;
}

async function lookUpPackage(network: string, capacityGb: number): Promise<ProviderPackageMatch> {
  const filtered = await dataMart(`data-packages?network=${encodeURIComponent(network)}`, { retries: 1 });
  let match = findProviderPackage(filtered['data'], network, capacityGb);
  if (match.kind === 'found' || match.kind === 'out_of_stock') return match;
  // The filtered answer did not contain the bundle. Read the full catalogue once before deciding it is unavailable.
  console.warn('Provider package not matched in filtered list', network, capacityGb, match.kind, describeShape(filtered['data']), match.kind === 'not_listed' ? `capacities ${match.listed.join(',')}` : '');
  const full = await dataMart('data-packages', { retries: 1 });
  match = findProviderPackage(full['data'], network, capacityGb);
  if (match.kind !== 'found') console.warn('Provider package not matched in full list', network, capacityGb, match.kind, describeShape(full['data']), match.kind === 'not_listed' ? `capacities ${match.listed.join(',')}` : '');
  return match;
}

/**
 * Confirms with the provider that a bundle can be delivered BEFORE any money moves.
 * Throws CheckoutBlockedError with a customer-facing reason; returns normally only when delivery can proceed.
 * The three provider reads run side by side instead of one after another.
 */
export async function assertProviderCanDeliver(input: { networkSlug: string; capacityMb: number; recipientPhone: string }) {
  const network = providerNetwork(input.networkSlug);
  const capacityGb = Number(providerCapacity(input.capacityMb));
  const needsNumberCheck = numberCheckRequired(input.networkSlug, input.capacityMb);
  const [numberResult, balanceResult, packageResult] = await Promise.allSettled([
    needsNumberCheck ? dataMart('verify-number', { method: 'POST', body: { phoneNumber: input.recipientPhone }, timeoutMs: 10000, retries: 1 }) : Promise.resolve(null),
    dataMart('balance', { retries: 1 }),
    lookUpPackage(network, capacityGb),
  ]);

  if (packageResult.status === 'rejected') {
    throw new CheckoutBlockedError(isTemporaryProviderError(packageResult.reason)
      ? `We could not confirm this bundle with our data supplier right now. ${NOT_CHARGED} Please try again in a minute.`
      : `We could not confirm this bundle with our data supplier. ${NOT_CHARGED} Please contact support if this continues.`);
  }
  const match = packageResult.value;
  if (match.kind === 'out_of_stock') throw new CheckoutBlockedError(`This bundle is out of stock with our data supplier right now. ${NOT_CHARGED}`);
  if (match.kind === 'unrecognised') throw new CheckoutBlockedError(`We could not confirm this bundle with our data supplier. ${NOT_CHARGED} Please contact support.`);
  if (match.kind === 'not_listed') throw new CheckoutBlockedError(`This bundle is not available from the provider right now. ${NOT_CHARGED}`);

  if (balanceResult.status === 'rejected') throw new CheckoutBlockedError(`Delivery could not be confirmed right now. ${NOT_CHARGED} Please try again in a minute.`);
  const balance = Number(object(balanceResult.value['data'])['balance']);
  // An unreadable balance, or one that cannot cover the bundle, is never treated as "delivery is possible".
  if (!Number.isFinite(balance) || balance <= 0 || (match.price !== null && balance < match.price)) {
    throw new CheckoutBlockedError(`Delivery is temporarily unavailable. Please contact support; ${NOT_CHARGED.toLowerCase()}`);
  }

  if (needsNumberCheck) {
    if (numberResult.status === 'rejected') {
      const detail = numberResult.reason instanceof DataMartError && numberResult.reason.readable && !isTemporaryProviderError(numberResult.reason) ? numberResult.reason.message : null;
      throw new CheckoutBlockedError(detail ?? `MTN's number check is temporarily unavailable, and it is required for bundles above 1GB. ${NOT_CHARGED} Please try again in a few minutes, or choose a 1GB bundle.`);
    }
    const info = object(numberResult.value?.['data']);
    if (info['servable'] !== true) throw new CheckoutBlockedError(String(info['message'] ?? 'Verify and activate this number first.'));
  }
}
