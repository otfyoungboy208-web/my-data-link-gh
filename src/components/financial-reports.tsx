import { useState, type ReactNode } from "react";
import { Download, RefreshCw, Plus, FileUp, ShieldCheck, AlertTriangle } from "lucide-react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import { formatGhs, formatDate } from "@/lib/format";
import {
  dayOf,
  monthStart,
  weekStart,
  addDays,
  rangeError,
  ghsToPesewas,
  ghsPlain,
  parseEntriesCsv,
  validateEntry,
  toCsv,
  SOURCE_LABEL,
  KIND_LABEL,
  type Granularity,
  type NewEntry,
  type FinanceEntry,
  type PaymentFact,
  type OrderFact,
  type buildReport,
} from "@/lib/finance";
import { downloadCsv } from "@/lib/finance-download";
export type FinancialReport = ReturnType<typeof buildReport> & {
  snapshot: { today: number; week: number; month: number };
  payments: PaymentFact[];
  orders: OrderFact[];
  entries: FinanceEntry[];
  from: string;
  to: string;
  granularity: Granularity;
};
export interface FinancialProps {
  report: FinancialReport;
  busy: boolean;
  onRange: (range: { from: string; to: string; granularity: Granularity }) => void;
  onSave: (entry: NewEntry) => Promise<{ added: number; duplicates: number }>;
  onImport: (csv: string) => Promise<{ added: number; duplicates: number }>;
  onVoid: (id: string, reason: string) => Promise<unknown>;
  onReconcile: () => Promise<{ checked: number; remaining: number; errors: string[] }>;
  onBalance: () => Promise<{
    balancePesewas: number | null;
    checkedAt: string | null;
    error: string | null;
  }>;
}
const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm";
function Money({ value }: { value: number | null }) {
  return <span>{value === null ? "Unavailable" : formatGhs(value)}</span>;
}
function Metric({ title, value, hint }: { title: string; value: number | null; hint: string }) {
  return (
    <div className="surface-card p-5">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="my-3 break-words text-2xl font-black">
        <Money value={value} />
      </p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
function ScrollTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-left text-sm">
        <thead>
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                scope="col"
                className="border-b p-3 text-xs font-bold text-muted-foreground"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function Cell({ children }: { children: ReactNode }) {
  return <td className="border-b p-3 align-top">{children}</td>;
}
export function FinancialReports({
  report: r,
  busy,
  onRange,
  onSave,
  onImport,
  onVoid,
  onReconcile,
  onBalance,
}: FinancialProps) {
  const [from, setFrom] = useState(r.from),
    [to, setTo] = useState(r.to),
    [granularity, setGranularity] = useState<Granularity>(r.granularity);
  const [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [working, setWorking] = useState(false);
  const [kind, setKind] = useState<NewEntry["kind"]>("supplier_topup"),
    [date, setDate] = useState(dayOf(new Date().toISOString()));
  const [amount, setAmount] = useState(""),
    [charge, setCharge] = useState("0"),
    [reference, setReference] = useState(""),
    [note, setNote] = useState("");
  const [csv, setCsv] = useState(""),
    [filename, setFilename] = useState("");
  const [balance, setBalance] = useState<{
    balancePesewas: number | null;
    checkedAt: string | null;
    error: string | null;
  } | null>(null);
  const [showPayments, setShowPayments] = useState(50),
    [showOrders, setShowOrders] = useState(50),
    [showEntries, setShowEntries] = useState(50);
  const disabled = busy || working,
    s = r.summary,
    today = dayOf(new Date().toISOString());
  const parsed = csv ? parseEntriesCsv(csv, today) : null;
  async function action(fn: () => Promise<unknown>) {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The action could not be completed.");
    } finally {
      setWorking(false);
    }
  }
  function apply(a = from, b = to, g = granularity) {
    const e = rangeError(a, b);
    if (e) {
      setError(e);
      return;
    }
    setError("");
    setFrom(a);
    setTo(b);
    setGranularity(g);
    onRange({ from: a, to: b, granularity: g });
  }
  function exportPeriods() {
    void downloadCsv(
      toCsv(
        [
          "Period (Africa/Accra)",
          "Customer receipts GHS",
          "Gross paid-order sales GHS",
          "Sales refunds GHS",
          "Net sales GHS",
          "Cash refunds GHS",
          "Paystack fees GHS",
          "Supplier purchases GHS",
          "Supplier credits GHS",
          "Supplier top-ups GHS",
          "Top-up charges GHS",
          "Other expenses GHS",
          "Gross profit GHS",
          "Net profit GHS",
          "Missing fees",
          "Missing supplier costs",
          "Completeness notes",
        ],
        r.periods.map((p) => [
          p.period,
          p.received / 100,
          p.grossSales / 100,
          p.salesRefunds / 100,
          r.missingRefundAmounts || r.unknownRefundDates ? null : p.netSales / 100,
          p.cashRefunds / 100,
          p.fees / 100,
          p.supplierPurchases / 100,
          p.supplierCredits / 100,
          p.topups / 100,
          p.topupCharges / 100,
          p.otherExpenses / 100,
          p.grossProfit === null ? null : p.grossProfit / 100,
          p.netProfit === null ? null : p.netProfit / 100,
          p.missingFees,
          p.missingCosts,
          r.gaps.join(" "),
        ]),
      ),
      `financial-report-${r.from}-${r.to}.csv`,
    );
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black">Financial Reports</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            What came in, what went out, and what is on record.
          </p>
          <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
            <ShieldCheck size={14} />
            Private · active administrators only · GHS · Africa/Accra
          </p>
        </div>
        <Button variant="outline" onClick={exportPeriods} disabled={disabled}>
          <Download size={16} />
          Export report CSV
        </Button>
      </div>
      <section className="surface-card p-5">
        <form
          className="grid items-end gap-3 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <div>
            <Label htmlFor="finance-from">From</Label>
            <Input
              id="finance-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="finance-to">To</Label>
            <Input id="finance-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="finance-group">Report by</Label>
            <select
              id="finance-group"
              className={selectClass}
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as Granularity)}
            >
              <option value="day">Daily</option>
              <option value="week">Weekly · Monday start</option>
              <option value="month">Monthly</option>
            </select>
          </div>
          <Button disabled={disabled} type="submit">
            Apply dates
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            ["Today", today],
            ["This week", weekStart(today)],
            ["This month", monthStart(today)],
            ["Last 90 days", addDays(today, -89)],
          ].map(([title, start]) => (
            <Button
              key={title}
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => apply(start!, today)}
            >
              {title}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Showing {r.from} to {r.to}, inclusive. Date filters change every summary, chart and export
          below.
        </p>
      </section>
      {error && (
        <p
          role="alert"
          className="whitespace-pre-line rounded-lg border border-destructive p-4 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-lg border bg-muted p-4 text-sm">
          {message}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric title="Today's net sales" value={r.snapshot.today} hint="Current calendar day" />
        <Metric title="This week's net sales" value={r.snapshot.week} hint="Monday through today" />
        <Metric
          title="This month's net sales"
          value={r.snapshot.month}
          hint="First of the month through today"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          title="Successful customer payments"
          value={s.received}
          hint={`${r.paymentCount} originally successful payments; before cash refunds`}
        />
        <Metric
          title="Total sales · paid orders"
          value={s.grossSales}
          hint={`${r.salesCount} paid orders; wallet deposits excluded`}
        />
        <Metric
          title="Net sales / revenue"
          value={r.missingRefundAmounts || r.unknownRefundDates ? null : s.netSales}
          hint="Paid-order sales minus confirmed sales refunds"
        />
        <Metric
          title="Cash refunds / reversals"
          value={s.cashRefunds}
          hint="Confirmed money returned through Paystack"
        />
        <Metric
          title="Paystack charges recorded"
          value={s.fees}
          hint={`${s.missingFees} payment fees missing; no percentage estimates`}
        />
        <Metric
          title="DataMart costs recorded"
          value={s.supplierPurchases - s.supplierCredits + s.topupCharges}
          hint="Purchases − supplier credits + top-up charges"
        />
        <Metric
          title="Gross profit"
          value={s.grossProfit}
          hint="Net sales − supplier purchases + supplier credits"
        />
        <Metric
          title="Net profit"
          value={s.netProfit}
          hint="Gross profit − Paystack fees − top-up charges − other expenses"
        />
      </div>
      <section className="rounded-xl border bg-muted/40 p-5 text-sm">
        <h2 className="flex items-center gap-2 font-bold">
          <AlertTriangle size={17} />
          Read these figures correctly
        </h2>
        <p className="mt-2">
          These are recorded figures, not an assurance that all historical costs have been entered.
          Wallet funding ({formatGhs(r.walletFunding)}) is customer credit, not sales. Supplier
          top-ups ({formatGhs(s.topups)}) are prepaid funds, not supplier purchases, so they are not
          deducted a second time.
        </p>
        <p className="mt-2">
          Sales use the paid-order date, including paid orders awaiting delivery; refunds use their
          confirmed refund date. Supplier costs are matched to the order. Linked manual costs are
          used only when the provider cost is missing. Only confirmed refunds are deducted; failed
          payments are excluded. Customer processing charges are not assumed to be Paystack's actual
          fees.
        </p>
        {r.gaps.length ? (
          <ul className="mt-3 list-disc space-y-1 pl-5">
            {r.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 font-medium">
            All fees and supplier costs for the paid records in this period have an amount on
            record.
          </p>
        )}
      </section>
      <section className="surface-card p-5">
        <h2 className="text-lg font-bold">Revenue, expenses & profit</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Profit gaps are left blank, never filled with estimated amounts.
        </p>
        <div className="mt-5 h-72" aria-label="Revenue, expense and profit chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={r.periods.map((p) => ({
                period: p.period,
                revenue: r.missingRefundAmounts || r.unknownRefundDates ? null : p.netSales / 100,
                expenses:
                  (p.fees +
                    p.supplierPurchases -
                    p.supplierCredits +
                    p.topupCharges +
                    p.otherExpenses) /
                  100,
                profit: p.netProfit === null ? null : p.netProfit / 100,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="period" tick={{ fontSize: 11 }} minTickGap={30} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: number) => formatGhs(Math.round(v * 100))} />
              <Legend />
              <Bar
                isAnimationActive={false}
                name="Net revenue (GHS)"
                dataKey="revenue"
                fill="#1e3a5f"
              />
              <Bar
                isAnimationActive={false}
                name="Recorded expenses (GHS)"
                dataKey="expenses"
                fill="#f59e0b"
              />
              <Line
                isAnimationActive={false}
                name="Net profit (GHS)"
                dataKey="profit"
                stroke="#16a34a"
                strokeWidth={2}
                connectNulls={false}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>
      <Tabs defaultValue="summary">
        <div className="overflow-x-auto">
          <TabsList>
            <TabsTrigger value="summary">Period reports</TabsTrigger>
            <TabsTrigger value="payments">Paystack records</TabsTrigger>
            <TabsTrigger value="supplier">Supplier & expenses</TabsTrigger>
            <TabsTrigger value="entry">Manual entry & CSV</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="summary" className="surface-card p-5">
          <h2 className="mb-4 text-lg font-bold">
            {r.granularity === "day" ? "Daily" : r.granularity === "week" ? "Weekly" : "Monthly"}{" "}
            summary
          </h2>
          <ScrollTable
            headers={["Period", "Net revenue", "Recorded costs", "Gross profit", "Net profit"]}
          >
            {r.periods.map((p) => (
              <tr key={p.period}>
                <Cell>{p.period}</Cell>
                <Cell>
                  <Money
                    value={r.missingRefundAmounts || r.unknownRefundDates ? null : p.netSales}
                  />
                </Cell>
                <Cell>
                  <Money
                    value={
                      p.fees +
                      p.supplierPurchases -
                      p.supplierCredits +
                      p.topupCharges +
                      p.otherExpenses
                    }
                  />
                </Cell>
                <Cell>
                  <Money value={p.grossProfit} />
                </Cell>
                <Cell>
                  <Money value={p.netProfit} />
                </Cell>
              </tr>
            ))}
          </ScrollTable>
        </TabsContent>
        <TabsContent value="payments" className="surface-card space-y-4 p-5">
          <div className="flex flex-wrap justify-between gap-3">
            <h2 className="text-lg font-bold">Paystack transactions</h2>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() =>
                  action(async () => {
                    const result = await onReconcile();
                    setMessage(
                      `${result.checked} payment(s) read from Paystack. ${result.remaining} left to check; each click checks up to 5. ${result.errors.join(" ")}`,
                    );
                  })
                }
              >
                <RefreshCw size={16} />
                Refresh Paystack records
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void downloadCsv(
                    toCsv(
                      [
                        "Reference",
                        "Paid date",
                        "Purpose",
                        "Status",
                        "Amount GHS",
                        "Recorded fee GHS",
                        "Fee source",
                        "Refund GHS",
                        "Refund date",
                        "Refund source",
                      ],
                      r.payments.map((p) => [
                        p.reference,
                        p.paidAt,
                        p.purpose,
                        p.status,
                        p.amountPesewas / 100,
                        p.feePesewas === null ? null : p.feePesewas / 100,
                        p.feeSource ? SOURCE_LABEL[p.feeSource] : "Missing",
                        p.refundAmountMissing ? null : p.refundedPesewas / 100,
                        p.refundedAt ?? "",
                        p.refundSource ? SOURCE_LABEL[p.refundSource] : "",
                      ]),
                    ),
                    `paystack-${r.from}-${r.to}.csv`,
                  )
                }
              >
                <Download size={16} />
                Export payments
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Read-only verification using the existing Paystack account. Original payment and order
            records are never changed. A manual fee entry remains labelled manual in the ledger; it
            is not labelled as a Paystack-verified fee here.
          </p>
          <ScrollTable
            headers={[
              "Reference / purpose",
              "Paid date",
              "Amount",
              "Recorded fee / source",
              "Status",
              "Refund / date",
            ]}
          >
            {r.payments.slice(0, showPayments).map((p) => (
              <tr key={p.reference}>
                <Cell>
                  <p className="font-mono text-xs">{p.reference}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{p.purpose}</p>
                </Cell>
                <Cell>{formatDate(p.paidAt)}</Cell>
                <Cell>
                  <Money value={p.amountPesewas} />
                </Cell>
                <Cell>
                  <Money value={p.feePesewas} />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {p.feeSource ? SOURCE_LABEL[p.feeSource] : "Not recorded"}
                  </p>
                </Cell>
                <Cell>
                  {p.status}
                  {p.refundPending && <p className="text-xs">Refund pending</p>}
                </Cell>
                <Cell>
                  <Money value={p.refundAmountMissing ? null : p.refundedPesewas} />
                  {p.refundedAt && (
                    <p className="text-xs">
                      {formatDate(p.refundedAt)} ·{" "}
                      {p.refundSource ? SOURCE_LABEL[p.refundSource] : ""}
                    </p>
                  )}
                </Cell>
              </tr>
            ))}
          </ScrollTable>
          {!r.payments.length && (
            <p className="text-sm text-muted-foreground">No payments in this period.</p>
          )}
          {showPayments < r.payments.length && (
            <Button variant="outline" onClick={() => setShowPayments((n) => n + 50)}>
              Show 50 more payments
            </Button>
          )}
        </TabsContent>
        <TabsContent value="supplier" className="space-y-5">
          <section className="surface-card p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">Current supplier balance</h2>
                <p className="mt-2 text-2xl font-black">
                  {balance?.balancePesewas !== null && balance ? (
                    <Money value={balance.balancePesewas} />
                  ) : (
                    "Not checked"
                  )}
                </p>
                {balance?.checkedAt && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    DataMart · checked {formatDate(balance.checkedAt)}
                  </p>
                )}
                {balance?.error && (
                  <p className="mt-2 text-sm text-destructive" role="alert">
                    {balance.error}
                  </p>
                )}
              </div>
              <Button
                disabled={disabled}
                variant="outline"
                onClick={() => action(async () => setBalance(await onBalance()))}
              >
                <RefreshCw size={16} />
                Check supplier balance
              </Button>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Live balance is shown only after a successful provider read. Unavailable top-up
              history must be entered or imported; no top-up is made by this page.
            </p>
          </section>
          <section className="surface-card space-y-4 p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="text-lg font-bold">Supplier costs by paid order</h2>
              <Button
                variant="outline"
                onClick={() =>
                  void downloadCsv(
                    toCsv(
                      [
                        "Order reference",
                        "Paid date",
                        "Order status",
                        "Supplier cost GHS",
                        "Source",
                      ],
                      r.orders.map((o) => [
                        o.reference,
                        o.paidAt,
                        o.status,
                        o.supplierCostPesewas === null ? null : o.supplierCostPesewas / 100,
                        o.costSource ? SOURCE_LABEL[o.costSource] : "Missing",
                      ]),
                    ),
                    `supplier-orders-${r.from}-${r.to}.csv`,
                  )
                }
              >
                <Download size={16} />
                Export supplier costs
              </Button>
            </div>
            <ScrollTable
              headers={["Order reference", "Paid date", "Order status", "Supplier cost", "Source"]}
            >
              {r.orders.slice(0, showOrders).map((o) => (
                <tr key={o.reference}>
                  <Cell>{o.reference}</Cell>
                  <Cell>{formatDate(o.paidAt)}</Cell>
                  <Cell>{o.status}</Cell>
                  <Cell>
                    <Money value={o.supplierCostPesewas} />
                  </Cell>
                  <Cell>
                    {o.costSource
                      ? SOURCE_LABEL[o.costSource]
                      : "Not recorded · add a linked manual cost"}
                  </Cell>
                </tr>
              ))}
            </ScrollTable>
            {!r.orders.length && (
              <p className="text-sm text-muted-foreground">No paid orders in this period.</p>
            )}
            {showOrders < r.orders.length && (
              <Button variant="outline" onClick={() => setShowOrders((n) => n + 50)}>
                Show 50 more orders
              </Button>
            )}
          </section>
          <section className="surface-card space-y-4 p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="text-lg font-bold">Top-ups & expense ledger</h2>
              <Button
                variant="outline"
                onClick={() =>
                  void downloadCsv(
                    toCsv(
                      [
                        "Date",
                        "Type",
                        "Amount GHS",
                        "Top-up charge GHS",
                        "Reference",
                        "Note",
                        "Source",
                        "Recorded at",
                      ],
                      r.entries.map((e) => [
                        e.occurredOn,
                        KIND_LABEL[e.kind],
                        e.amountPesewas / 100,
                        e.chargePesewas / 100,
                        e.reference,
                        e.note,
                        SOURCE_LABEL[e.source],
                        e.recordedAt,
                      ]),
                    ),
                    `expense-ledger-${r.from}-${r.to}.csv`,
                  )
                }
              >
                <Download size={16} />
                Export expense ledger
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Other business expenses: {formatGhs(s.otherExpenses)}. Entries are retained in the
              admin activity log. Void an incorrect entry, then add its correction; original
              evidence is not deleted.
            </p>
            <ScrollTable
              headers={["Date / source", "Type", "Amount", "Charge", "Reference / note", "Action"]}
            >
              {r.entries.slice(0, showEntries).map((e) => (
                <tr key={e.id}>
                  <Cell>
                    {e.occurredOn}
                    <p className="mt-1 text-xs">{SOURCE_LABEL[e.source]}</p>
                  </Cell>
                  <Cell>{KIND_LABEL[e.kind]}</Cell>
                  <Cell>
                    <Money value={e.amountPesewas} />
                  </Cell>
                  <Cell>
                    <Money value={e.chargePesewas} />
                  </Cell>
                  <Cell>
                    <p>{e.reference}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{e.note}</p>
                  </Cell>
                  <Cell>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      aria-label={`Void entry ${e.reference}`}
                      onClick={() => {
                        const reason = window.prompt(
                          "Why is this financial entry being voided? (at least 5 characters)",
                        );
                        if (reason !== null)
                          void action(async () => {
                            if (reason.trim().length < 5)
                              throw new Error("Give a reason of at least 5 characters.");
                            await onVoid(e.id, reason);
                            setMessage(
                              "Entry voided. Its original record remains in the activity log.",
                            );
                          });
                      }}
                    >
                      Void
                    </Button>
                  </Cell>
                </tr>
              ))}
            </ScrollTable>
            {!r.entries.length && (
              <p className="text-sm text-muted-foreground">
                No manual or imported entries for this period.
              </p>
            )}
            {showEntries < r.entries.length && (
              <Button variant="outline" onClick={() => setShowEntries((n) => n + 50)}>
                Show 50 more entries
              </Button>
            )}
          </section>
        </TabsContent>
        <TabsContent value="entry" className="grid gap-5 xl:grid-cols-2">
          <section className="surface-card p-5">
            <h2 className="text-lg font-bold">Record a historical amount</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              Marked as manual, never API-verified. To fill a missing order cost or payment fee, use
              its exact MyDataLinkGH order or Paystack reference. A confirmed zero cost/fee is
              allowed.
            </p>
            <form
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void action(async () => {
                  const item: NewEntry = {
                    kind,
                    occurredOn: date,
                    amountPesewas: ghsToPesewas(amount) ?? -1,
                    chargePesewas: kind === "supplier_topup" ? (ghsToPesewas(charge) ?? -1) : 0,
                    reference: reference.trim(),
                    note: note.trim(),
                  };
                  const problem = validateEntry(item, today);
                  if (problem) throw new Error(problem);
                  const result = await onSave(item);
                  setMessage(
                    `${result.added} entry saved. ${result.duplicates} duplicate(s) skipped.`,
                  );
                  setAmount("");
                  setReference("");
                  setNote("");
                });
              }}
            >
              <div>
                <Label htmlFor="entry-kind">Entry type</Label>
                <select
                  className={selectClass}
                  id="entry-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as NewEntry["kind"])}
                >
                  {Object.entries(KIND_LABEL).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="entry-date">Date</Label>
                  <Input
                    id="entry-date"
                    type="date"
                    max={today}
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="entry-amount">Amount (GHS)</Label>
                  <Input
                    id="entry-amount"
                    inputMode="decimal"
                    placeholder="100.00"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>
              {kind === "supplier_topup" && (
                <div>
                  <Label htmlFor="entry-charge">Separate top-up charge (GHS)</Label>
                  <Input
                    id="entry-charge"
                    inputMode="decimal"
                    required
                    value={charge}
                    onChange={(e) => setCharge(e.target.value)}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Only a charge paid on top of the funds credited. Do not repeat a charge already
                    recorded as a Paystack fee.
                  </p>
                </div>
              )}
              <div>
                <Label htmlFor="entry-reference">Reference</Label>
                <Input
                  id="entry-reference"
                  maxLength={120}
                  required
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="entry-note">Notes / evidence</Label>
                <Textarea
                  id="entry-note"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <Button disabled={disabled} type="submit">
                <Plus size={16} />
                Save manual entry
              </Button>
            </form>
          </section>
          <section className="surface-card p-5">
            <h2 className="text-lg font-bold">Import historical CSV</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              Up to 500 records / 1 MB. Dates: YYYY-MM-DD. Amounts: GHS. Required columns: date,
              type, amount, reference. Optional: charge, note. Types: topup, purchase, credit,
              expense, fee.
            </p>
            <Button
              className="mt-3"
              size="sm"
              variant="outline"
              onClick={() =>
                void downloadCsv(
                  toCsv(["date", "type", "amount", "charge", "reference", "note"], []),
                  "finance-import-template.csv",
                )
              }
            >
              <Download size={16} />
              Download CSV template
            </Button>
            <div className="mt-5">
              <Label htmlFor="finance-csv">Choose CSV file</Label>
              <Input
                id="finance-csv"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setCsv("");
                  setFilename(file.name);
                  if (file.size > 1000000) {
                    setError("The CSV must be 1 MB or smaller.");
                    return;
                  }
                  void file
                    .text()
                    .then((text) => {
                      setError("");
                      setCsv(text);
                    })
                    .catch(() => setError("The file could not be read."));
                }}
              />
            </div>
            {parsed && (
              <div className="mt-4 space-y-3">
                <p className="text-sm font-medium">
                  {filename}: {parsed.entries.length} valid row(s)
                </p>
                {parsed.errors.length > 0 ? (
                  <ul role="alert" className="list-disc pl-4 text-xs text-destructive">
                    {parsed.errors.slice(0, 10).map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                ) : (
                  <>
                    <div className="max-h-52 overflow-auto rounded-md border p-3 text-xs">
                      {parsed.entries.slice(0, 10).map((e, i) => (
                        <p key={i} className="py-1">
                          {e.occurredOn} · {KIND_LABEL[e.kind]} · {formatGhs(e.amountPesewas)} ·{" "}
                          {e.reference}
                        </p>
                      ))}
                      {parsed.entries.length > 10 && (
                        <p>Plus {parsed.entries.length - 10} more records.</p>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Nothing is saved until you confirm. Existing references are skipped;
                      conflicting amounts or dates stop the import.
                    </p>
                  </>
                )}
                <Button
                  disabled={disabled || parsed.errors.length > 0 || parsed.entries.length === 0}
                  onClick={() =>
                    action(async () => {
                      const result = await onImport(csv);
                      setMessage(
                        `${result.added} CSV entries imported; ${result.duplicates} duplicate(s) skipped.`,
                      );
                      setCsv("");
                    })
                  }
                >
                  <FileUp size={16} />
                  Confirm CSV import
                </Button>
              </div>
            )}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
