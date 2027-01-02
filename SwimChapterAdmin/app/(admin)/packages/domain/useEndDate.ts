import { useState } from "react";
import * as rpc from "../dao/packages.rpc";
import type { Product, Purchase } from "../types";

type Shared = { setBusy: (b: boolean) => void; reload: () => void; products: Product[]; charging: boolean };

const CAN_EXPLAIN = ["23514", "42501"];

export function useEndDate({ setBusy, reload, products, charging }: Shared) {
  const [target, setTarget] = useState<Purchase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoredTo, setRestoredTo] = useState<string | null>(null);

  function actionFor(p: Purchase): "Remove end date" | "Restore end date" | null {
    if (p.status !== "active") return null;
    if (!p.no_expiry) return charging ? "Remove end date" : null;
    return products.find((product) => product.id === p.product_id)?.no_expiry === false ? "Restore end date" : null;
  }

  function open(p: Purchase) {
    setTarget(p);
    setError(null);
    setRestoredTo(null);
  }

  async function save() {
    if (!target) return;
    const removing = !target.no_expiry;
    setBusy(true);
    setError(null);
    const { data, error: err } = await rpc.setPackageEndDateRemoved(target.id, removing).then(
      (r) => r,
      () => ({ data: null, error: { code: "", message: "" } })
    );
    setBusy(false);
    if (err) {
      setError(CAN_EXPLAIN.includes(err.code) ? err.message : "Could not confirm the change. Close this and check the End date column before trying again.");
      return;
    }
    reload();
    if (removing) return setTarget(null);
    setRestoredTo(data);
  }

  return { target, error, restoredTo, actionFor, open, close: () => setTarget(null), save };
}

export type EndDateForm = ReturnType<typeof useEndDate>;
