// Test double for the privileged database client. vitest.config.ts points
// "@/integrations/supabase/client.server" here, so tests can never reach a real database.
// ---- A small in-memory stand-in for the database, so no real records, wallets or providers are touched. ----
type Row = Record<string, unknown>;
export const db: Record<string, Row[]> = {};
export const rpcCalls: string[] = [];
export function table(name: string) { return (db[name] ??= []); }
class Query {
  private filters: Array<(row: Row) => boolean> = [];
  private op: "select" | "update" | "insert" | "upsert" | "delete" = "select";
  private payload: Row | Row[] = {};
  private conflict = "";
  private max = Infinity;
  constructor(private name: string) {}
  select() { return this; }
  update(payload: Row) { this.op = "update"; this.payload = payload; return this; }
  insert(payload: Row | Row[]) { this.op = "insert"; this.payload = payload; return this; }
  upsert(payload: Row, options: { onConflict: string }) { this.op = "upsert"; this.payload = payload; this.conflict = options.onConflict; return this; }
  delete() { this.op = "delete"; return this; }
  eq(column: string, value: unknown) { this.filters.push((row) => row[column] === value); return this; }
  is(column: string, value: unknown) { this.filters.push((row) => (row[column] ?? null) === value); return this; }
  in(column: string, values: unknown[]) { this.filters.push((row) => values.includes(row[column])); return this; }
  not(column: string, operator: string, value: unknown) {
    if (operator === "is") this.filters.push((row) => (row[column] ?? null) !== value);
    if (operator === "in") { const list = String(value).replace(/[()]/g, "").split(","); this.filters.push((row) => !list.includes(String(row[column]))); }
    return this;
  }
  lt() { return this; } gt() { return this; } order() { return this; }
  limit(count: number) { this.max = count; return this; }
  private run(): { data: Row[]; error: null } {
    const rows = table(this.name);
    if (this.op === "insert") { const added = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((row) => ({ id: crypto.randomUUID(), ...row })); rows.push(...added); return { data: added, error: null }; }
    if (this.op === "upsert") {
      const payload = this.payload as Row; const existing = rows.find((row) => row[this.conflict] === payload[this.conflict]);
      if (existing) { Object.assign(existing, payload); return { data: [existing], error: null }; }
      const added = { id: crypto.randomUUID(), ...payload }; rows.push(added); return { data: [added], error: null };
    }
    const matched = rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.op === "update") { matched.forEach((row) => Object.assign(row, this.payload)); return { data: matched, error: null }; }
    if (this.op === "delete") { db[this.name] = rows.filter((row) => !matched.includes(row)); return { data: matched, error: null }; }
    return { data: matched.slice(0, this.max), error: null };
  }
  async maybeSingle() { const { data } = this.run(); return { data: data[0] ?? null, error: null }; }
  async single() { const { data } = this.run(); return data[0] ? { data: data[0], error: null } : { data: null, error: { message: "not found" } }; }
  then<T>(resolve: (value: { data: Row[]; error: null }) => T) { return Promise.resolve(this.run()).then(resolve); }
}
export const supabaseAdmin = {
  from: (name: string) => new Query(name),
  async rpc(name: string, args: Record<string, string>) {
    rpcCalls.push(name);
    if (name === "claim_order_delivery") {
      const order = table("orders").find((row) => row["id"] === args["p_order_id"] && row["payment_status"] === "success" && ["PENDING", "PROCESSING"].includes(String(row["status"])) && !row["delivery_claimed_at"]);
      if (!order) return { data: false, error: null };
      order["delivery_claimed_at"] = new Date().toISOString(); return { data: true, error: null };
    }
    if (name === "create_wallet_order") {
      const existing = table("orders").find((row) => row["idempotency_key"] === args["p_idempotency_key"]);
      if (existing) return { data: existing["id"], error: null };
      const wallet = table("wallets")[0]!; const bundle = table("bundles").find((row) => row["id"] === args["p_bundle_id"])!;
      const price = Number(bundle["price_pesewas"]);
      if (Number(wallet["balance_pesewas"]) < price) return { data: null, error: { message: "Insufficient wallet balance" } };
      wallet["balance_pesewas"] = Number(wallet["balance_pesewas"]) - price;
      table("wallet_transactions").push({ kind: "debit", amount_pesewas: price, reference: `WALLET-${args["p_reference"]}` });
      const order = { id: crypto.randomUUID(), reference: args["p_reference"], idempotency_key: args["p_idempotency_key"], user_id: "user-1", network_id: bundle["network_id"], bundle_id: bundle["id"], bundle_name: "MTN 1GB", recipient_phone: args["p_recipient_phone"], amount_pesewas: price, payment_method: "wallet", payment_status: "success", status: "PROCESSING", provider_reference: null, provider_status: null, provider_checked_at: null, delivery_claimed_at: null };
      table("orders").push(order); return { data: order.id, error: null };
    }
    if (name === "refund_wallet_order") {
      const order = table("orders").find((row) => row["id"] === args["p_order_id"])!;
      if (order["status"] === "REFUNDED") return { data: true, error: null };
      const reference = `REFUND-${order["reference"]}`;
      if (!table("wallet_transactions").some((row) => row["reference"] === reference)) {
        const wallet = table("wallets")[0]!; wallet["balance_pesewas"] = Number(wallet["balance_pesewas"]) + Number(order["amount_pesewas"]);
        table("wallet_transactions").push({ kind: "refund", amount_pesewas: order["amount_pesewas"], reference });
      }
      order["status"] = "REFUNDED"; order["payment_status"] = "refunded"; return { data: true, error: null };
    }
    if (name === "confirm_paystack_payment") {
      // Mirrors the database function: a confirmed payment is applied once, and a top-up credits the payment's original amount.
      const payment = table("payments").find((row) => row["reference"] === args["p_reference"]);
      if (!payment) return { data: null, error: { message: "Payment not found" } };
      if (payment["status"] === "success") return { data: { status: "success", duplicate: true }, error: null };
      payment["status"] = args["p_status"]; payment["gateway_response"] = args["p_gateway_response"];
      if (args["p_status"] === "success" && payment["purpose"] === "wallet_funding") {
        const wallet = table("wallets")[0]!; wallet["balance_pesewas"] = Number(wallet["balance_pesewas"]) + Number(payment["amount_pesewas"]);
        table("wallet_transactions").push({ kind: "credit", amount_pesewas: payment["amount_pesewas"], reference: `PAYSTACK-${args["p_reference"]}` });
      } else if (payment["order_id"]) {
        const order = table("orders").find((row) => row["id"] === payment["order_id"]);
        if (order) { order["payment_status"] = args["p_status"]; order["status"] = args["p_status"] === "success" ? "PROCESSING" : "FAILED"; }
      }
      return { data: { status: args["p_status"], duplicate: false }, error: null };
    }
    return { data: null, error: { message: `unexpected rpc ${name}` } };
  },
};

