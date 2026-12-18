import { queryOptions } from "@tanstack/react-query";
import { getCatalogue, getPublicBundle } from "./catalogue.functions";

export const catalogueQueryOptions = queryOptions({
  queryKey: ["catalogue"],
  queryFn: () => getCatalogue(),
  staleTime: 60_000,
});

export function bundleQueryOptions(slug: string) {
  return queryOptions({
    queryKey: ["bundle", slug],
    queryFn: () => getPublicBundle({ data: { slug } }),
    staleTime: 60_000,
  });
}
