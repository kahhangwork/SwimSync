import { useEffect, useState } from "react";
import { fetchItemPackages } from "../dao/family.repo";

export function useInvoicePackages(itemIds: string[], wanted: boolean): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const key = wanted ? itemIds.join(",") : "";

  useEffect(() => {
    if (!key) return;
    let alive = true;
    fetchItemPackages(key.split(",")).then(
      ({ data }) => {
        if (!alive) return;
        setNames(new Map((data ?? []).flatMap((r) => (r.invoice_item_id && r.parent_packages ? [[r.invoice_item_id, r.parent_packages.name]] : []))));
      },
      () => undefined
    );
    return () => {
      alive = false;
    };
  }, [key]);

  return names;
}
