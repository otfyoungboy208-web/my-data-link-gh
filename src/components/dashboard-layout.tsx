import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { LayoutDashboard, Wallet, ShoppingBag, Receipt, Bell, UserRound, LifeBuoy, LogOut, Menu, X, ShieldCheck, Smartphone, ChevronDown } from 'lucide-react';
import { Logo } from './brand';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu';
import { supabase } from '@/integrations/supabase/client';
import { overviewOptions } from '@/lib/customer-queries';

const primaryLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/marketplace', label: 'Buy data', icon: Smartphone },
  { to: '/wallet', label: 'Wallet', icon: Wallet },
  { to: '/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/transactions', label: 'Transactions', icon: Receipt },
  { to: '/support', label: 'Support', icon: LifeBuoy },
] as const;
const accountLinks = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/profile', label: 'My profile', icon: UserRound },
] as const;

export function DashboardLayout({ children, title, description }: { children: ReactNode; title?: string; description?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const { data } = useSuspenseQuery(overviewOptions);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  async function signOut() { setPending(true); await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); await navigate({ to: '/auth', replace: true }); }
  const name = data.profile.full_name.trim() || 'Customer';
  const initial = name.slice(0, 1).toUpperCase();

  return <div className="flex min-h-screen flex-col bg-muted/60">
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:h-[4.5rem] sm:px-6 lg:px-8">
        <button type="button" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-card lg:hidden" aria-label={open ? 'Close dashboard navigation' : 'Open dashboard navigation'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
        <Logo compact className="shrink-0" />
        <nav className="ml-4 hidden min-w-0 flex-1 items-center gap-1 lg:flex" aria-label="Customer navigation">
          {primaryLinks.map(({ to, label }) => <Link key={to} to={to} className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" activeProps={{ className: 'bg-navy !text-navy-foreground hover:!bg-navy' }}>{label}</Link>)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/notifications" aria-label="View notifications" className="inline-flex h-11 w-11 items-center justify-center rounded-full border bg-card text-foreground transition-colors hover:bg-muted"><Bell size={19} /></Link>
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Open account menu" className="inline-flex h-11 items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-1 transition-colors hover:bg-muted sm:pr-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[oklch(0.76_0.17_62)] text-sm font-black text-primary-foreground">{initial}</span>
              <span className="hidden max-w-32 truncate text-sm font-semibold sm:block">{name.split(' ')[0]}</span>
              <ChevronDown size={15} className="hidden text-muted-foreground sm:block" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel><p className="truncate font-bold">{name}</p><p className="truncate text-xs font-normal text-muted-foreground">{data.profile.email}</p></DropdownMenuLabel>
              <DropdownMenuSeparator />
              {accountLinks.map(({ to, label, icon: Icon }) => <DropdownMenuItem key={to} asChild><Link to={to}><Icon size={16} />{label}</Link></DropdownMenuItem>)}
              {data.isAdmin && <DropdownMenuItem asChild><Link to="/admin"><ShieldCheck size={16} />Administration</Link></DropdownMenuItem>}
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={pending} onSelect={(event) => { event.preventDefault(); void signOut(); }}><LogOut size={16} />{pending ? 'Signing out…' : 'Sign out'}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {open && <nav className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t bg-card px-4 py-4 lg:hidden" aria-label="Mobile customer navigation">
        <div className="mx-auto grid max-w-lg gap-1">
          {[...primaryLinks, ...accountLinks].map(({ to, label, icon: Icon }) => <Link key={to} to={to} onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-muted" activeProps={{ className: 'bg-navy !text-navy-foreground hover:!bg-navy' }}><Icon size={19} />{label}</Link>)}
          {data.isAdmin && <Link to="/admin" onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-muted"><ShieldCheck size={19} />Administration</Link>}
          <button type="button" className="mt-1 flex min-h-12 items-center gap-3 rounded-xl border-t px-3 pt-1 text-left text-sm font-medium text-destructive" disabled={pending} onClick={signOut}><LogOut size={19} />{pending ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </nav>}
    </header>
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {title && <div className="mb-7"><p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Your account</p><h1 className="mt-2 text-3xl font-black tracking-tight">{title}</h1>{description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}</div>}
      {data.profile.account_status === 'suspended' && <div className="mb-5 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">Your account is suspended. Contact support before placing another order.</div>}
      {children}
    </main>
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <p>© {new Date().getFullYear()} My Data Link GH. All rights reserved.</p>
        <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Footer"><Link to="/about" className="hover:text-foreground">About</Link><Link to="/faq" className="hover:text-foreground">FAQs</Link><Link to="/contact" className="hover:text-foreground">Contact</Link><Link to="/terms" className="hover:text-foreground">Terms</Link><Link to="/privacy" className="hover:text-foreground">Privacy</Link></nav>
      </div>
    </footer>
  </div>;
}
