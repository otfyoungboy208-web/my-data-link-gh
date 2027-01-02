import { describe, it, expect, vi, beforeEach } from "vitest";
// Exercise each handler's real active-admin check. The test transport never creates a real session.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (v: unknown) => v;
    const builder = {
      middleware: vi.fn(() => builder),
      inputValidator: (fn: (v: unknown) => unknown) => {
        parse = fn;
        return builder;
      },
      handler: (fn: (v: unknown) => unknown) => (options: { data: unknown; context: unknown }) =>
        fn({ ...options, data: parse(options.data) }),
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server",()=>({setResponseHeader:vi.fn()}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { sessionRequired: true },
}));
vi.mock("@/lib/finance.server", () => ({
  loadFinance: vi.fn(async () => ({
    facts: { orders: [], payments: [], entries: [] },
    entries: [],
  })),
  appendEntries: vi.fn(async () => ({ added: 1, duplicates: 0 })),
  reconcilePayments: vi.fn(),
  supplierBalance: vi.fn(),
  VOID_ACTION: "finance.void.v1",
}));
import * as handlers from "@/lib/finance.functions";
import {
  loadFinance,
  appendEntries,
  reconcilePayments,
  supplierBalance,
} from "@/lib/finance.server";
const data = {
  from: "2026-12-01",
  to: "2026-12-31",
  granularity: "day",
  kind: "supplier_topup",
  occurredOn: "2026-12-30",
  amountPesewas: 10000,
  chargePesewas: 0,
  reference: "TOP",
  note: "Receipt",
  csv: "date,type,amount,reference\n2026-12-30,topup,100,TOP",
  id: "11111111-1111-4111-8111-111111111111",
  reason: "Correction",
};
const ctx = (role: boolean, status: string) => ({
  userId: "user",
  supabase: {
    rpc: async () => ({ data: role, error: null }),
    from: () => ({
      select: () => ({
        eq: () => ({ single: async () => ({ data: { account_status: status } }) }),
      }),
    }),
  },
});
beforeEach(() => vi.clearAllMocks());
describe("financial report administrator permissions", () => {
  for (const [name, handler] of Object.entries(handlers)) {
    it(`${name} rejects a non-admin before touching private finance or providers`, async () => {
      await expect(
        (handler as unknown as (v: unknown) => Promise<unknown>)({
          data,
          context: ctx(false, "active"),
        }),
      ).rejects.toThrow("Administrator access required");
      expect(loadFinance).not.toHaveBeenCalled();
      expect(appendEntries).not.toHaveBeenCalled();
      expect(reconcilePayments).not.toHaveBeenCalled();
      expect(supplierBalance).not.toHaveBeenCalled();
    });
    it(`${name} rejects a suspended admin`, async () => {
      await expect(
        (handler as unknown as (v: unknown) => Promise<unknown>)({
          data,
          context: ctx(true, "suspended"),
        }),
      ).rejects.toThrow("active administrator");
    });
  }
  it("allows an active administrator to read a report", async () => {
    const r = await (
      handlers.getFinancialReport as unknown as (
        v: unknown,
      ) => Promise<{ summary: { received: number } }>
    )({ data, context: ctx(true, "active") });
    expect(r.summary.received).toBe(0);
    expect(loadFinance).toHaveBeenCalledOnce();
  });
});
