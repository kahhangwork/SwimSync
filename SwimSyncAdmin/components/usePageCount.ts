import { useEffect, useState } from "react";

export type PageCount = number | string | undefined;

export function usePageCount(
  rows: number,
  { loading, failed, capped = false }: { loading: boolean; failed: boolean; capped?: boolean }
): PageCount {
  const [total, setTotal] = useState<PageCount>(undefined);

  useEffect(() => {
    if (failed) setTotal(undefined);
    else if (!loading) setTotal(capped ? `${rows}+` : rows);
  }, [rows, loading, failed, capped]);

  return total;
}
