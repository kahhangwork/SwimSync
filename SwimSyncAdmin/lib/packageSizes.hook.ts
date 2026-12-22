import { useEffect, useState } from "react";
import type { PackageSize } from "./packageSizes";
import { readPackageSizes } from "./packageSizes.repo";

const none: PackageSize[] = [];

export function usePackageSizes(list: unknown, parentIds: string[]): PackageSize[] {
  const [loaded, setLoaded] = useState<{ list: unknown; sizes: PackageSize[] }>();
  const wanted = [...new Set(parentIds)].sort().join(",");
  useEffect(() => {
    if (!wanted) return;
    let stale = false;
    readPackageSizes(wanted.split(",")).then(
      (sizes) => { if (!stale) setLoaded({ list, sizes }); },
      () => { if (!stale) setLoaded(undefined); },
    );
    return () => { stale = true; };
  }, [wanted, list]);
  return wanted && loaded && loaded.list === list ? loaded.sizes : none;
}
