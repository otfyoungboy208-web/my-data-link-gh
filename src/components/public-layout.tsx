import {useQuery} from '@tanstack/react-query';
import {getCommerceAvailability} from '@/lib/catalogue.functions';
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Headphones, Menu, UserRound, X } from "lucide-react";
import { Logo } from "./brand";
import { Button } from "./ui/button";
import { useAuth } from "@/hooks/auth-context";

const navigation = [
  { label: "Buy data", to: "/marketplace" as const },
  { label: "Track order", to: "/track-order" as const },
  { label: "About", to: "/about" as const },
  { label: "FAQs", to: "/faq" as const },
  { label: "Contact", to: "/contact" as const },
];

export function PublicLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const availability=useQuery({queryKey:['commerce'],queryFn:()=>getCommerceAvailability(),staleTime:30000});
  const { user, loading } = useAuth();
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
        <div className="page-container flex h-20 items-center justify-between gap-4">
          <Logo compact />
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Main navigation">
            {navigation.map((item) => <Link key={item.to} to={item.to} className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground" activeProps={{ className: "text-sm font-semibold text-foreground" }}>{item.label}</Link>)}
          </nav>
          <div className="hidden items-center gap-2 sm:flex">
            {!loading && <Button variant="ghost" asChild><Link to={user ? "/dashboard" : "/SignIn"}><UserRound className="h-4 w-4" />{user ? "Dashboard" : "Sign in"}</Link></Button>}
            <Button asChild><Link to="/marketplace">Buy now<ArrowRight className="h-4 w-4" /></Link></Button>
          </div>
          <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-lg border bg-card lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
        </div>
        {open && <nav className="border-t bg-card px-4 py-4 lg:hidden" aria-label="Mobile navigation">
          <div className="mx-auto grid max-w-lg gap-1">
            {navigation.map((item) => <Link key={item.to} to={item.to} onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted">{item.label}</Link>)}
            <Button asChild className="mt-2"><Link to={user ? "/dashboard" : "/SignIn"} onClick={() => setOpen(false)}>{user ? "Open dashboard" : "Sign in or create account"}</Link></Button>
          </div>
        </nav>}
      </header>
      {availability.data?.enabled===false&&<div className="border-b bg-accent px-4 py-3 text-center text-xs font-semibold">Purchases are temporarily paused while delivery is activated. You can browse bundles and manage your account.</div>}{children}
      <footer className="mt-20 bg-navy text-navy-foreground">
        <div className="page-container grid gap-10 py-12 md:grid-cols-[1.5fr_1fr_1fr]">
          <div><div className="inline-flex rounded-xl bg-card px-3 py-1"><Logo compact /></div><p className="mt-4 max-w-sm text-sm leading-6 text-navy-foreground/70">Your Trusted Data Marketplace. Affordable MTN, Telecel and AirtelTigo bundles with secure payment and clear order tracking.</p></div>
          <div><h2 className="text-sm font-bold">Marketplace</h2><div className="mt-4 grid gap-3 text-sm text-navy-foreground/70"><Link to="/networks/$slug" params={{ slug: "mtn" }}>MTN bundles</Link><Link to="/networks/$slug" params={{ slug: "telecel" }}>Telecel bundles</Link><Link to="/networks/$slug" params={{ slug: "airteltigo" }}>AirtelTigo bundles</Link><Link to="/track-order">Track an order</Link></div></div>
          <div><h2 className="text-sm font-bold">Company & legal</h2><div className="mt-4 grid gap-3 text-sm text-navy-foreground/70"><Link to="/about">About us</Link><Link to="/contact">Contact support</Link><Link to="/faq">Frequently asked questions</Link><Link to="/terms">Terms & conditions</Link><Link to="/privacy">Privacy policy</Link></div></div>
        </div>
        <div className="border-t border-sidebar-border"><div className="page-container flex flex-col gap-2 py-5 text-xs text-navy-foreground/60 sm:flex-row sm:items-center sm:justify-between"><p>© {new Date().getFullYear()} My Data Link GH. All rights reserved.</p><p>Prices shown in Ghana cedis (GHS).</p></div></div>
      </footer>
      <Button asChild className="fixed bottom-5 right-5 z-30 h-12 rounded-full shadow-lift"><Link to="/contact" aria-label="Contact My Data Link GH support"><Headphones className="h-5 w-5" /><span className="hidden sm:inline">Support</span></Link></Button>
    </div>
  );
}
