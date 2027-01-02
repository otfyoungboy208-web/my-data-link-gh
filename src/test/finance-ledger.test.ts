import { beforeEach, describe, it, expect, vi } from "vitest";
import { db, table } from "./fake-supabase";
import {
  allRows,
  readLedger,
  appendEntries,
  reconcilePayments,
  supplierBalance,
  ENTRY_ACTION,
  VOID_ACTION,
  SNAPSHOT_ACTION,
} from "@/lib/finance.server";
import type { NewEntry } from "@/lib/finance";
vi.mock("@/lib/paystack.server", () => ({ paystack: vi.fn() }));
vi.mock("@/lib/datamart.server", () => ({ dataMart: vi.fn(), object: (v: unknown) => v ?? {} }));
import { paystack } from "@/lib/paystack.server";
import { dataMart } from "@/lib/datamart.server";
const date = "2026-12-30T10:00:00Z";
const entry: NewEntry = {
  kind: "supplier_topup",
  occurredOn: "2026-12-30",
  amountPesewas: 10000,
  chargePesewas: 300,
  reference: "TOP-1",
  note: "Receipt",
};
const log = (id: string, changes: Partial<NewEntry> = {}, created_at = date) => ({
  id,
  action: ENTRY_ACTION,
  details: { entry: { ...entry, ...changes }, source: "manual" },
  created_at,
});
beforeEach(() => {
  Object.keys(db).forEach((k) => delete db[k]);
  vi.clearAllMocks();
});
describe("private append-only financial ledger", () => {
  it("retains original entries and excludes voided values from reports", () => {
    const original = log("e1");
    const logs = [
      original,
      {
        id: "v1",
        action: VOID_ACTION,
        details: { entryId: "e1" },
        created_at: "2026-12-30T11:00:00Z",
      },
    ];
    expect(readLedger(logs).entries).toEqual([]);
    expect(logs[0]).toBe(original);
  });
  it("deduplicates identical records and voids all copies of the same logical entry", () => {
    const records = [log("e1"), log("e2")];
    expect(readLedger(records).entries).toHaveLength(1);
    expect(
      readLedger([
        ...records,
        {
          id: "v",
          action: VOID_ACTION,
          details: { entryId: "e1" },
          created_at: "2026-12-30T11:00:00Z",
        },
      ]).entries,
    ).toHaveLength(0);
  });
  it("accepts a correction after voiding without deleting the old financial evidence", () => {
    const records = [
      log("e1"),
      {
        id: "v",
        action: VOID_ACTION,
        details: { entryId: "e1" },
        created_at: "2026-12-30T11:00:00Z",
      },
      log("e2", { amountPesewas: 9000 }, "2026-12-30T12:00:00Z"),
    ];
    expect(readLedger(records).entries[0]?.amountPesewas).toBe(9000);
    expect(records).toHaveLength(3);
  });
  it("fails on conflicting concurrent records instead of making up a total", () => {
    expect(() => readLedger([log("e1"), log("e2", { amountPesewas: 9000 })])).toThrow(
      "Conflicting financial records",
    );
  });
  it("stores a batch in the existing audit log and skips duplicate references", async () => {
    const r = await appendEntries("admin", [entry, entry], "csv");
    expect(r).toEqual({ added: 1, duplicates: 1 });
    expect(table("audit_logs")).toHaveLength(1);
    expect(table("audit_logs")[0]?.["details"]).toMatchObject({ source: "csv", entry });
    expect(Object.keys(db)).toEqual(["audit_logs"]);
  });
  it("refuses a conflicting import before writing any of its records", async () => {
    table("audit_logs").push(log("e1"));
    await expect(
      appendEntries(
        "admin",
        [
          { ...entry, reference: "NEW" },
          { ...entry, amountPesewas: 9000 },
        ],
        "csv",
      ),
    ).rejects.toThrow("different amounts");
    expect(table("audit_logs")).toHaveLength(1);
  });
  it("validates every entry before the atomic insert", async () => {
    await expect(
      appendEntries("admin", [entry, { ...entry, reference: "BAD", amountPesewas: -1 }], "csv"),
    ).rejects.toThrow("Invalid amount");
    expect(table("audit_logs")).toHaveLength(0);
  });
  it("paginates past 1,000 records without presenting a first-page total", async () => {
    table("payments").push(...Array.from({ length: 1001 }, (_, i) => ({ id: String(i) })));
    expect(await allRows("payments", "id")).toHaveLength(1001);
  });
  it("reconciles with GET-only reads and does not change payments, orders or wallets", async () => {
    const p = {
      id: "p",
      reference: "PAY",
      amount_pesewas: 10000,
      currency: "GHS",
      purpose: "wallet_funding",
      status: "success",
      created_at: date,
      verified_at: date,
    };
    table("payments").push({ ...p });
    vi.mocked(paystack).mockResolvedValue({
      reference: "PAY",
      amount: 10000,
      currency: "GHS",
      status: "success",
      paid_at: date,
      fees: 300,
    });
    const r = await reconcilePayments("admin", "2026-12-01", "2026-12-31");
    expect(r.checked).toBe(1);
    expect(paystack).toHaveBeenCalledWith("transaction/verify/PAY");
    expect(table("payments")[0]).toEqual(p);
    expect(table("orders")).toEqual([]);
    expect(table("wallet_transactions")).toEqual([]);
    expect(table("audit_logs")[0]?.["action"]).toBe(SNAPSHOT_ACTION);
  });
  it("never stores a snapshot after a mismatched provider response", async () => {
    table("payments").push({
      reference: "PAY",
      amount_pesewas: 10000,
      currency: "GHS",
      status: "success",
      created_at: date,
    });
    vi.mocked(paystack).mockResolvedValue({ reference: "OTHER", amount: 10000, currency: "GHS" });
    const r = await reconcilePayments("admin", "2026-12-01", "2026-12-31");
    expect(r.checked).toBe(0);
    expect(r.errors[0]).toContain("does not match");
    expect(table("audit_logs")).toHaveLength(0);
  });
  it("shows an unreadable supplier balance as unavailable, never zero", async () => {
    vi.mocked(dataMart).mockResolvedValue({ data: {} });
    expect((await supplierBalance()).balancePesewas).toBeNull();
    vi.mocked(dataMart).mockResolvedValue({ data: { balance: "0.00" } });
    expect((await supplierBalance()).balancePesewas).toBe(0);
  });
});
