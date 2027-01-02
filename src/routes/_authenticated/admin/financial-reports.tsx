import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FinancialReports } from "@/components/financial-reports";
import {
  saveFinancialEntry,
  importFinancialCsv,
  voidFinancialEntry,
  refreshPaystackFinancials,
  getFinancialSupplierBalance,
} from "@/lib/finance.functions";
import { financialRange, financialReportOptions } from "@/lib/finance-queries";
import { PageError, PageNotFound } from "@/components/page-state";
export const Route = createFileRoute("/_authenticated/admin/financial-reports")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { from?: string; to?: string; granularity?: string } => ({
    ...(typeof search["from"] === "string" ? { from: search["from"] } : {}),
    ...(typeof search["to"] === "string" ? { to: search["to"] } : {}),
    ...(typeof search["granularity"] === "string" ? { granularity: search["granularity"] } : {}),
  }),
  loaderDeps: ({ search }) => financialRange(search),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(financialReportOptions(deps)),
  head: () => ({
    meta: [
      { title: "Financial Reports | MyDataLinkGH" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  component: Page,
});
function Page() {
  const range = financialRange(Route.useSearch()),
    navigate = Route.useNavigate(),
    client = useQueryClient();
  const query = useSuspenseQuery(financialReportOptions(range));
  const saveFn = useServerFn(saveFinancialEntry),
    importFn = useServerFn(importFinancialCsv),
    voidFn = useServerFn(voidFinancialEntry),
    refreshFn = useServerFn(refreshPaystackFinancials),
    balanceFn = useServerFn(getFinancialSupplierBalance);
  const updated = () => client.invalidateQueries({ queryKey: ["admin", "financial-reports"] });
  const save = useMutation({ mutationFn: saveFn, onSuccess: updated }),
    importCsv = useMutation({ mutationFn: importFn, onSuccess: updated }),
    voidEntry = useMutation({ mutationFn: voidFn, onSuccess: updated }),
    refresh = useMutation({ mutationFn: refreshFn, onSuccess: updated }),
    balance = useMutation({ mutationFn: balanceFn });
  return (
    <FinancialReports
      key={`${range.from}-${range.to}-${range.granularity}`}
      report={query.data}
      busy={
        query.isFetching ||
        save.isPending ||
        importCsv.isPending ||
        voidEntry.isPending ||
        refresh.isPending ||
        balance.isPending
      }
      onRange={(v) => void navigate({ search: v })}
      onSave={(entry) => save.mutateAsync({ data: entry })}
      onImport={(csv) => importCsv.mutateAsync({ data: { csv } })}
      onVoid={(id, reason) => voidEntry.mutateAsync({ data: { id, reason } })}
      onReconcile={() => refresh.mutateAsync({ data: range })}
      onBalance={() => balance.mutateAsync({})}
    />
  );
}
