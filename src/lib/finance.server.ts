// Append-only financial entries and read-only provider snapshots use the existing admin-private audit log.
// No schema change and no writes to orders, payments, wallets or supplier balances.
import type { Json } from "@/integrations/supabase/types";
import { createHash } from "node:crypto";
import { audit } from "./admin.server";
import {
  dayOf,
  validateEntry,
  entryKey,
  type NewEntry,
  type FinanceEntry,
  type Source,
} from "./finance";
import {
  record,
  normalizeFacts,
  transactionSnapshot,
  type RecordRow,
  type PaymentSnapshot,
} from "./finance-records";
import { paystack } from "./paystack.server";
import { dataMart, object } from "./datamart.server";

export const ENTRY_ACTION = "finance.entry.v1",
  VOID_ACTION = "finance.void.v1",
  SNAPSHOT_ACTION = "finance.paystack.v1";
/** Page every table. If the safety limit is reached, fail rather than showing truncated "totals". */
export async function allRows(
  table: "payments" | "orders" | "wallet_transactions" | "provider_transactions" | "audit_logs",
  columns: string,
): Promise<RecordRow[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result: RecordRow[] = [];
  for (let offset = 0; offset < 50000; offset += 1000) {
    const q = supabaseAdmin.from(table).select(columns).order("created_at").order("id");
    const r =
      table === "audit_logs"
        ? await q
            .in("action", [ENTRY_ACTION, VOID_ACTION, SNAPSHOT_ACTION])
            .range(offset, offset + 999)
        : await q.range(offset, offset + 999);
    if (r.error) throw new Error(`Financial records could not be loaded: ${r.error.message}`);
    const rows = (r.data ?? []) as unknown as RecordRow[];
    result.push(...rows);
    if (rows.length < 1000) return result;
  }
  throw new Error("This report exceeds 50,000 records in one source. No partial totals are shown.");
}
export function readLedger(logs: RecordRow[]) {
  const entryLogs = logs.filter((l) => l["action"] === ENTRY_ACTION);
  const byId = new Map(entryLogs.map((l) => [l["id"], l]));
  const voidedBefore = new Map<string, string>();
  for (const log of logs.filter((l) => l["action"] === VOID_ACTION)) {
    const original = byId.get(record(log["details"])["entryId"]);
    if (!original) continue;
    const key = entryKey(record(record(original["details"])["entry"]) as unknown as NewEntry);
    const time = String(log["created_at"]);
    if (!voidedBefore.has(key) || voidedBefore.get(key)! < time) voidedBefore.set(key, time);
  }
  const byKey = new Map<string, FinanceEntry>();
  const snapshots: PaymentSnapshot[] = [];
  for (const log of logs) {
    const d = record(log["details"]);
    if (log["action"] === ENTRY_ACTION) {
      const e = record(d["entry"]) as unknown as FinanceEntry;
      if (validateEntry(e, dayOf(new Date().toISOString())) !== null)
        throw new Error("A saved financial entry is invalid. Review the activity log.");
      const value = {
        ...e,
        id: String(log["id"]),
        recordedAt: String(log["created_at"]),
        source: d["source"] as Source,
      };
      if (!["manual", "csv"].includes(value.source))
        throw new Error("Invalid financial entry source.");
      const key = entryKey(value);
      if (voidedBefore.has(key) && value.recordedAt <= voidedBefore.get(key)!) continue;
      const previous = byKey.get(key);
      if (
        previous &&
        (previous.amountPesewas !== value.amountPesewas ||
          previous.chargePesewas !== value.chargePesewas ||
          previous.occurredOn !== value.occurredOn)
      )
        throw new Error(
          `Conflicting financial records for ${value.reference}. Review and void the incorrect entry in the activity log before reporting.`,
        );
      if (!previous) byKey.set(key, value);
    }
    if (log["action"] === SNAPSHOT_ACTION)
      snapshots.push(d["snapshot"] as unknown as PaymentSnapshot);
  }
  return { entries: [...byKey.values()], snapshots };
}
export async function loadFinance() {
  const [payments, orders, wallet, provider, logs] = await Promise.all([
    allRows(
      "payments",
      "id,reference,order_id,amount_pesewas,currency,purpose,status,gateway_response,verified_at,created_at,updated_at,refund_id,refund_status",
    ),
    allRows(
      "orders",
      "id,reference,amount_pesewas,currency,status,payment_status,payment_method,provider_response,created_at,updated_at",
    ),
    allRows("wallet_transactions", "reference,kind,amount_pesewas,status,created_at"),
    allRows("provider_transactions", "order_id,response_payload,status,created_at"),
    allRows("audit_logs", "id,action,details,created_at"),
  ]);
  const ledger = readLedger(logs);
  return {
    facts: normalizeFacts(payments, orders, wallet, provider, ledger.entries, ledger.snapshots),
    payments,
    logs,
    ...ledger,
  };
}
export async function appendEntries(
  actorId: string,
  entries: NewEntry[],
  source: "manual" | "csv",
) {
  const current = readLedger(await allRows("audit_logs", "id,action,details,created_at")).entries;
  const seen = new Map(current.map((e) => [entryKey(e), e]));
  const fresh: NewEntry[] = [];
  let duplicates = 0;
  for (const e of entries) {
    const error = validateEntry(e, dayOf(new Date().toISOString()));
    if (error) throw new Error(error);
    const previous = seen.get(entryKey(e));
    if (previous) {
      if (
        previous.occurredOn !== e.occurredOn ||
        previous.amountPesewas !== e.amountPesewas ||
        previous.chargePesewas !== e.chargePesewas
      )
        throw new Error(
          `Reference ${e.reference} already exists with different amounts or date. Void that entry before correcting it.`,
        );
      duplicates++;
      continue;
    }
    seen.set(entryKey(e), { ...e, id: "", source, recordedAt: "" });
    fresh.push(e);
  }
  // One insert makes the whole import atomic. A failed insert cannot partially import the CSV.
  if (fresh.length) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.from("audit_logs").insert(
      fresh.map((entry) => ({
        actor_id: actorId,
        action: ENTRY_ACTION,
        entity_type: "finance",
        entity_id: createHash("sha256").update(entryKey(entry)).digest("hex"),
        details: { entry, source } as unknown as NonNullable<Json>,
      })),
    );
    if (r.error) throw new Error(r.error.message);
  }
  return { added: fresh.length, duplicates };
}
/** Read-only reconciliation, a bounded batch. It never calls checkout/fulfilment or changes the original payment. */
export async function reconcilePayments(actorId: string, from: string, to: string) {
  const { payments, snapshots } = await loadFinance();
  const now = new Date().toISOString();
  const latest = new Map<string, string>();
  for (const s of snapshots)
    if (!latest.has(s.reference) || latest.get(s.reference)! < s.checkedAt)
      latest.set(s.reference, s.checkedAt);
  const candidates = payments.filter(
    (p) =>
      ["success", "refunded"].includes(String(p["status"])) &&
      p["currency"] === "GHS" &&
      dayOf(String(p["verified_at"] ?? p["created_at"])) >= from &&
      dayOf(String(p["verified_at"] ?? p["created_at"])) <= to &&
      (!latest.has(String(p["reference"])) ||
        Date.parse(latest.get(String(p["reference"]))!) < Date.now() - 86400000),
  );
  const results = await Promise.all(
    candidates.slice(0, 5).map(async (p) => {
      try {
        const transaction = await paystack(
          "transaction/verify/" + encodeURIComponent(String(p["reference"])),
        );
        const refund = p["refund_id"]
          ? await paystack("refund/" + encodeURIComponent(String(p["refund_id"])))
          : null;
        const snapshot = transactionSnapshot(transaction, p, refund, now);
        await audit(actorId, SNAPSHOT_ACTION, "finance", String(p["reference"]), {
          snapshot,
        } as unknown as Json);
        return { ok: true, error: null };
      } catch (error) {
        return {
          ok: false,
          error: `${p["reference"]}: ${error instanceof Error ? error.message : "Provider could not be read."}`,
        };
      }
    }),
  );
  const checked = results.filter((r) => r.ok).length;
  return {
    checked,
    remaining: Math.max(0, candidates.length - checked),
    errors: results.map((r) => r.error).filter((e): e is string => e !== null),
  };
}
export async function supplierBalance() {
  try {
    const answer = await dataMart("balance");
    const balance = object(answer["data"])["balance"];
    const { providerGhsToPesewas } = await import("./finance");
    const pesewas = providerGhsToPesewas(balance);
    if (pesewas === null) throw new Error("DataMart returned no usable balance.");
    return { balancePesewas: pesewas, checkedAt: new Date().toISOString(), error: null };
  } catch (e) {
    return {
      balancePesewas: null,
      checkedAt: null,
      error: e instanceof Error ? e.message : "Supplier balance unavailable.",
    };
  }
}
