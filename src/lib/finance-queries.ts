import { queryOptions } from "@tanstack/react-query";
import { getFinancialReport } from "./finance.functions";
import { dayOf, monthStart, rangeError, type Granularity } from "./finance";
export interface FinancialRange {
  from: string;
  to: string;
  granularity: Granularity;
}
export function financialRange(search: {
  from?: string;
  to?: string;
  granularity?: string;
}): FinancialRange {
  const today = dayOf(new Date().toISOString());
  const from = search.from ?? monthStart(today),
    to = search.to ?? today;
  return {
    from: rangeError(from, to) ? monthStart(today) : from,
    to: rangeError(from, to) ? today : to,
    granularity:
      search.granularity === "week" || search.granularity === "month" ? search.granularity : "day",
  };
}
export function financialReportOptions(range: FinancialRange) {
  return queryOptions({
    queryKey: ["admin", "financial-reports", range],
    queryFn: () => getFinancialReport({ data: range }),
    staleTime: 60000,
  });
}
