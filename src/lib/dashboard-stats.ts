// Figures shown on the customer dashboard, worked out from the customer's own orders.
const GHANA_TIME_ZONE = "Africa/Accra";

export interface OrderFigures {
  amount_pesewas: number;
  bundle_size: string;
  status: string;
  payment_status: string;
  created_at: string;
}

export interface DashboardStats {
  ordersToday: number;
  dataPurchasedMb: number;
  totalSpentPesewas: number;
}

export function ghanaDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: GHANA_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function ghanaHour(date: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: GHANA_TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).format(date));
}

export function ghanaGreeting(date: Date): string {
  const hour = ghanaHour(date);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Reads a bundle size label such as "1GB", "500 MB" or "1.5GB" as megabytes. */
export function bundleSizeToMb(label: string): number {
  const match = /(\d+(?:\.\d+)?)\s*(MB|GB|TB)/i.exec(label);
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = match[2]!.toUpperCase();
  return Math.round(amount * (unit === "TB" ? 1024 * 1024 : unit === "GB" ? 1024 : 1));
}

export function formatDataAmount(mb: number): string {
  if (mb <= 0) return "0 GB";
  if (mb < 1024) return `${mb} MB`;
  const gb = mb / 1024;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

/**
 * Orders today: every order placed today in Ghana time.
 * Data purchased: only bundles that were delivered.
 * Total spent: only verified payments that were not refunded.
 */
export function summariseOrders(orders: OrderFigures[], now: Date): DashboardStats {
  const today = ghanaDay(now);
  const stats: DashboardStats = { ordersToday: 0, dataPurchasedMb: 0, totalSpentPesewas: 0 };
  for (const order of orders) {
    if (ghanaDay(new Date(order.created_at)) === today) stats.ordersToday += 1;
    if (order.status === "COMPLETED") stats.dataPurchasedMb += bundleSizeToMb(order.bundle_size);
    if (order.payment_status === "success" && order.status !== "REFUNDED") stats.totalSpentPesewas += order.amount_pesewas;
  }
  return stats;
}
