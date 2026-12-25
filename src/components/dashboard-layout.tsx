import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Bell, ChevronRight, CreditCard, FileQuestion, Home, LifeBuoy, LogOut, MapPin, Menu, MessageSquare, Receipt, ShieldCheck, ShoppingBag, Smartphone, UserRound, Wallet, type LucideIcon } from 'lucide-react';
import { Logo } from './brand';
import { NetworkBadge } from './network-badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from './ui/sheet';
import { supabase } from '@/integrations/supabase/client';
import { overviewOptions } from '@/lib/customer-queries';

type CustomerPath = '/dashboard' | '/marketplace' | '/wallet' | '/orders' | '/transactions' | '/track-order' | '/notifications' | '/support' | '/profile';
const mainLinks: Array<{ to: CustomerPath; label: string; icon: LucideIcon; tone: string }> = [
  { to: '/dashboard', label: 'Dashboard', icon: Home, tone: 'bg-accent text-[oklch(0.6_0.16_60)]' },
  { to: '/marketplace', label: 'Buy Data', icon: Smartphone, tone: 'bg-accent text-[oklch(0.6_0.16_60)]' },
];
const networkLinks = [
  { slug: 'mtn', label: 'MTN Data' },
  { slug: 'telecel', label: 'Telecel' },
  { slug: 'airteltigo', label: 'AirtelTigo' },
] as const;
const accountLinks: Array<{ to: CustomerPath; label: string; icon: LucideIcon; tone: string }> = [
  { to: '/wallet', label: 'Wallet', icon: Wallet, tone: 'bg-[oklch(0.95_0.04_160)] text-[oklch(0.5_0.13_160)]' },
  { to: '/orders', label: 'My Orders', icon: ShoppingBag, tone: 'bg-accent text-[oklch(0.6_0.16_60)]' },
  { to: '/transactions', label: 'Transaction History', icon: Receipt, tone: 'bg-muted text-foreground' },
  { to: '/track-order', label: 'Track Order', icon: MapPin, tone: 'bg-[oklch(0.95_0.03_250)] text-[oklch(0.5_0.15_255)]' },
  { to: '/notifications', label: 'Notifications', icon: Bell, tone: 'bg-[oklch(0.95_0.04_310)] text-[oklch(0.5_0.17_305)]' },
  { to: '/support', label: 'Support', icon: LifeBuoy, tone: 'bg-[oklch(0.95_0.04_160)] text-[oklch(0.5_0.13_160)]' },
];
const rowClass = 'flex min-h-14 items-center gap-4 rounded-2xl px-2 text-base font-medium transition-colors hover:bg-muted';
const tileClass = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl';
const footerHeading = 'text-sm font-extrabold uppercase tracking-widest text-[oklch(0.62_0.16_55)]';

export function DashboardLayout({ children, title, description }: { children: ReactNode; title?: string; description?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const { data } = useSuspenseQuery(overviewOptions);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  async function signOut() { setPending(true); await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); await navigate({ to: '/auth', replace: true }); }
  const name = data.profile.full_name.trim() || 'Customer';
  const initial = name.slice(0, 1).toUpperCase();
  const close = () => setOpen(false);

  return <div className="flex min-h-screen flex-col bg-[oklch(0.965_0.004_250)]">
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
      <div className="flex h-[4.5rem] items-center gap-2 px-4 sm:px-6">
        <Logo compact className="shrink-0" />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Link to="/notifications" aria-label="View notifications" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted"><Bell size={22} /></Link>
          <Link to="/wallet" aria-label="Open wallet" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted"><CreditCard size={22} /></Link>
          <span className="mx-1 h-8 w-px bg-border" aria-hidden="true" />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger aria-label="Open menu" className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.8_0.17_75)] text-primary-foreground shadow-soft transition-transform hover:scale-105"><Menu size={22} strokeWidth={2.6} /></SheetTrigger>
            <SheetContent side="right" className="flex w-[86vw] flex-col gap-0 overflow-y-auto p-0 sm:max-w-sm">
              <SheetHeader className="border-b px-5 py-5 text-left"><SheetTitle className="text-xl font-black">Menu</SheetTitle><SheetDescription className="sr-only">Customer navigation</SheetDescription></SheetHeader>
              <nav className="flex-1 px-4 py-4" aria-label="Customer navigation">
                <Link to="/profile" onClick={close} className="mb-3 flex items-center gap-4 rounded-2xl border bg-muted/60 p-3 transition-colors hover:bg-muted">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.76_0.17_62)] text-xl font-black text-primary-foreground">{initial}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-base font-bold">{name}</span><span className="block text-sm text-muted-foreground">View profile</span></span>
                  <ChevronRight size={18} className="text-muted-foreground" />
                </Link>
                {mainLinks.map(({ to, label, icon: Icon, tone }) => <Link key={to} to={to} onClick={close} className={rowClass} activeProps={{ className: 'bg-accent' }}><span className={`${tileClass} ${tone}`}><Icon size={20} /></span><span className="flex-1">{label}</span><ChevronRight size={18} className="text-muted-foreground/60" /></Link>)}
                <p className="px-2 pb-1 pt-5 text-xs font-bold uppercase tracking-widest text-muted-foreground">Networks</p>
                {networkLinks.map(({ slug, label }) => <Link key={slug} to="/networks/$slug" params={{ slug }} onClick={close} className={rowClass}><NetworkBadge network={slug} className="h-11 w-11" /><span className="flex-1">{label}</span><ChevronRight size={18} className="text-muted-foreground/60" /></Link>)}
                <p className="px-2 pb-1 pt-5 text-xs font-bold uppercase tracking-widest text-muted-foreground">My account</p>
                {accountLinks.map(({ to, label, icon: Icon, tone }) => <Link key={to} to={to} onClick={close} className={rowClass} activeProps={{ className: 'bg-accent' }}><span className={`${tileClass} ${tone}`}><Icon size={20} /></span><span className="flex-1">{label}</span><ChevronRight size={18} className="text-muted-foreground/60" /></Link>)}
                {data.isAdmin && <Link to="/admin" onClick={close} className={rowClass}><span className={`${tileClass} bg-navy text-primary`}><ShieldCheck size={20} /></span><span className="flex-1">Administration</span><ChevronRight size={18} className="text-muted-foreground/60" /></Link>}
                <div className="mt-4 border-t pt-4">
                  <button type="button" disabled={pending} onClick={signOut} className={`${rowClass} w-full text-left text-destructive`}><span className={`${tileClass} bg-destructive/10`}><LogOut size={20} /></span>{pending ? 'Signing out…' : 'Sign Out'}</button>
                </div>
              </nav>
              <p className="px-5 pb-5 text-center text-xs text-muted-foreground">My Data Link GH © {new Date().getFullYear()}</p>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
    <main className="mx-auto w-full max-w-[88rem] flex-1 px-3 py-5 sm:px-6 sm:py-8 lg:px-10">
      {title && <div className="mb-7"><p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Your account</p><h1 className="mt-2 text-3xl font-black tracking-tight">{title}</h1>{description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}</div>}
      {data.profile.account_status === 'suspended' && <div className="mb-5 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">Your account is suspended. Contact support before placing another order.</div>}
      {children}
    </main>
    <footer className="mt-6 border-t bg-card">
      <div className="mx-auto grid max-w-[88rem] gap-10 px-6 py-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr] lg:px-10">
        <div><Logo compact /><p className="mt-4 max-w-sm text-base leading-7 text-muted-foreground">Your Trusted Data Marketplace. Affordable data bundles in Ghana with secure payment and clear order tracking.</p></div>
        <div><h2 className={footerHeading}>Quick links</h2><div className="mt-5 grid gap-4 text-base text-foreground/80"><Link to="/dashboard" className="hover:text-foreground">Home</Link><Link to="/orders" className="hover:text-foreground">My Orders</Link><Link to="/transactions" className="hover:text-foreground">Transactions</Link><Link to="/profile" className="hover:text-foreground">Profile</Link></div></div>
        <div><h2 className={footerHeading}>Data bundles</h2><div className="mt-5 grid gap-4 text-base text-foreground/80">{networkLinks.map(({ slug, label }) => <Link key={slug} to="/networks/$slug" params={{ slug }} className="hover:text-foreground">{label.replace(' Data', '')} bundles</Link>)}</div></div>
        <div><h2 className={footerHeading}>Help</h2><div className="mt-5 grid gap-4 text-base text-foreground/80">
          <Link to="/support" className="flex items-center gap-3 hover:text-foreground"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-[oklch(0.66_0.16_60)]"><LifeBuoy size={18} /></span>Support tickets</Link>
          <Link to="/contact" className="flex items-center gap-3 hover:text-foreground"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-[oklch(0.66_0.16_60)]"><MessageSquare size={18} /></span>Contact us</Link>
          <Link to="/faq" className="flex items-center gap-3 hover:text-foreground"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-[oklch(0.66_0.16_60)]"><FileQuestion size={18} /></span>FAQs</Link>
        </div></div>
      </div>
      <div className="mx-auto flex max-w-[88rem] flex-col items-center gap-3 border-t px-6 py-6 text-sm text-muted-foreground sm:flex-row sm:justify-between lg:px-10">
        <p>© {new Date().getFullYear()} My Data Link GH. All rights reserved.</p>
        <nav className="flex gap-6" aria-label="Legal"><Link to="/terms" className="hover:text-foreground">Terms</Link><Link to="/privacy" className="hover:text-foreground">Privacy</Link><Link to="/about" className="hover:text-foreground">About</Link></nav>
      </div>
    </footer>
  </div>;
}
