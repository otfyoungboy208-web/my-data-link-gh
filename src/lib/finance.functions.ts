import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin, audit } from "./admin.server";
import { dayOf, rangeError, buildReport, revenueSnapshot, parseEntriesCsv } from "./finance";
import {
  loadFinance,
  appendEntries,
  reconcilePayments,
  supplierBalance,
  VOID_ACTION,
} from "./finance.server";
const range = z
  .object({
    from: z.string(),
    to: z.string(),
    granularity: z.enum(["day", "week", "month"]).default("day"),
  })
  .superRefine((v, c) => {
    const error = rangeError(v.from, v.to);
    if (error) c.addIssue({ code: "custom", message: error });
  });
const entry = z.object({
  kind: z.enum([
    "supplier_topup",
    "supplier_purchase",
    "supplier_credit",
    "other_expense",
    "paystack_fee",
  ]),
  occurredOn: z.string(),
  amountPesewas: z.number().int().min(0).max(100000000),
  chargePesewas: z.number().int().min(0).max(100000000),
  reference: z.string().trim().min(1).max(120),
  note: z.string().trim().max(300),
});
export const getFinancialReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => range.parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    setResponseHeader("Cache-Control", "private, no-store");
    const { facts } = await loadFinance();
    const report = buildReport(facts, data.from, data.to, data.granularity);
    const inRange = (value: string | null) =>
      value !== null && dayOf(value) >= data.from && dayOf(value) <= data.to;
    return {
      ...report,
      snapshot: revenueSnapshot(facts.orders, facts.payments, dayOf(new Date().toISOString())),
      payments: facts.payments.filter((p) => inRange(p.paidAt) || inRange(p.refundedAt)),
      orders: facts.orders.filter((o) => inRange(o.paidAt) || inRange(o.refundedAt)),
      entries: facts.entries.filter((e) => inRange(e.occurredOn)),
      from: data.from,
      to: data.to,
      granularity: data.granularity,
    };
  });
export const saveFinancialEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => entry.parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    setResponseHeader("Cache-Control", "private, no-store");
    return appendEntries(context.userId, [data], "manual");
  });
export const importFinancialCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ csv: z.string().max(1000000) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    setResponseHeader("Cache-Control", "private, no-store");
    const parsed = parseEntriesCsv(data.csv, dayOf(new Date().toISOString()));
    if (parsed.errors.length) throw new Error(parsed.errors.slice(0, 10).join("\n"));
    return appendEntries(context.userId, parsed.entries, "csv");
  });
export const voidFinancialEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(5).max(300) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    setResponseHeader("Cache-Control", "private, no-store");
    const { entries } = await loadFinance();
    if (!entries.some((e) => e.id === data.id)) throw new Error("That entry is not active.");
    await audit(context.userId, VOID_ACTION, "finance", data.id, {
      entryId: data.id,
      reason: data.reason,
    });
    return { ok: true };
  });
export const refreshPaystackFinancials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => range.parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    setResponseHeader("Cache-Control", "private, no-store");
    return reconcilePayments(context.userId, data.from, data.to);
  });
export const getFinancialSupplierBalance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase, context.userId);
    setResponseHeader("Cache-Control", "private, no-store");
    return supplierBalance();
  });
