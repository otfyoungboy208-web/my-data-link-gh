import { cn } from '@/lib/utils';

// Simple drawn marks for the three networks; pass a size through className (defaults to 3rem).
export function NetworkBadge({ network, className }: { network: string; className?: string }) {
  const slug = network.toLowerCase();
  const base = cn('inline-flex h-12 w-12 shrink-0 items-center justify-center', className);
  if (slug.includes('mtn')) return <span className={cn(base, 'rounded-xl bg-[oklch(0.86_0.17_92)]')} aria-hidden="true"><svg viewBox="0 0 48 48" className="h-full w-full"><ellipse cx="24" cy="24" rx="15" ry="9.5" fill="none" stroke="#111" strokeWidth="2.4" /><text x="24" y="27.6" textAnchor="middle" fontSize="9.5" fontWeight="900" fontFamily="Arial, sans-serif" fill="#111">MTN</text></svg></span>;
  if (slug.includes('telecel')) return <span className={cn(base, 'rounded-full bg-[oklch(0.58_0.23_27)]')} aria-hidden="true"><svg viewBox="0 0 48 48" className="h-full w-full"><text x="24" y="33" textAnchor="middle" fontSize="27" fontWeight="900" fontFamily="Arial, sans-serif" fill="#fff">t</text></svg></span>;
  return <span className={cn(base, 'rounded-full bg-[oklch(0.5_0.16_252)]')} aria-hidden="true"><svg viewBox="0 0 48 48" className="h-full w-full"><circle cx="18" cy="20" r="2.8" fill="#fff" /><circle cx="30" cy="20" r="2.8" fill="#fff" /><path d="M14.5 27c2.4 4 6 5.8 9.500 5.800s7.100-1.800 9.500-5.800" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></svg></span>;
}

export function networkTint(network: string) {
  const slug = network.toLowerCase();
  return slug.includes('mtn') ? 'bg-[oklch(0.98_0.035_95)] border-[oklch(0.92_0.06_95)]' : slug.includes('telecel') ? 'bg-[oklch(0.975_0.015_20)] border-[oklch(0.93_0.03_20)]' : 'bg-[oklch(0.97_0.015_250)] border-[oklch(0.92_0.03_250)]';
}
