import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link to="/" aria-label="My Data Link GH home" className={cn("inline-flex items-center", className)}>
      <img src="/logo.png" alt="My Data Link GH" className={cn("w-auto object-contain", compact ? "h-10" : "h-14")} width={compact ? 120 : 168} height={compact ? 40 : 56} />
    </Link>
  );
}

export function BrandCenter() {
  return (
    <div className="text-center">
      <Logo className="justify-center" />
      <p className="-mt-2 text-sm font-medium text-muted-foreground">Your Trusted Data Marketplace</p>
    </div>
  );
}

export function NetworkMark({ network, size = "md" }: { network: string; size?: "sm" | "md" | "lg" }) {
  const slug = network.toLowerCase();
  const token = slug.includes("mtn") ? "bg-mtn text-mtn-foreground" : slug.includes("telecel") ? "bg-telecel text-telecel-foreground" : "bg-airteltigo text-airteltigo-foreground";
  const label = slug.includes("mtn") ? "MTN" : slug.includes("telecel") ? "T" : "AT";
  return <span className={cn("inline-flex shrink-0 items-center justify-center rounded-xl font-black tracking-tight", token, size === "sm" ? "h-8 w-8 text-[10px]" : size === "lg" ? "h-16 w-16 text-lg" : "h-11 w-11 text-xs")} aria-hidden="true">{label}</span>;
}
