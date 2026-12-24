import { useState } from "react";
import { priceFrom } from "@/lib/classPrice";
import { formatSgDate } from "@/lib/lessonDates";
import type { UnclaimedStudent, UnpricedClass } from "../types";
import * as rpc from "../dao/invoices.rpc";

export function useUnpriced() {
  const [unpriced, setRows] = useState<UnpricedClass[]>([]);
  const [uncounted, setUncounted] = useState<UnclaimedStudent[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  function setUnpriced(rows: UnpricedClass[], noParent: UnclaimedStudent[] = []) {
    setRows(rows);
    setUncounted(noParent);
    setPrices({});
    setSaveError(null);
  }

  async function savePrice(c: UnpricedClass, setGenResult: (s: string | null) => void) {
    const price = priceFrom(prices[c.class_id] ?? "");
    if (price === null) return;
    setSaving(c.class_id);
    setSaveError(null);
    try {
      const { data: until, error } = await rpc.setClassPrice({
        p_class_id: c.class_id, p_price: price, p_from: c.first_session_date, p_expected: 0,
      });
      if (error) {
        setSaveError(error.message);
        return;
      }
      setRows((prev) => prev.filter((x) => x.class_id !== c.class_id));
      setPrices((prev) => ({ ...prev, [c.class_id]: "" }));
      setGenResult(
        `${c.class_title} is S$${price.toFixed(2)} a lesson from ${formatSgDate(c.first_session_date)}${until ? ` to ${formatSgDate(until)}` : ""}. Press Generate again.`
      );
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "The price could not be saved. Try again.");
    } finally {
      setSaving(null);
    }
  }

  return {
    unpriced,
    uncounted,
    setUnpriced,
    prices,
    setPrices,
    saving,
    saveError,
    savePrice,
    close: () => {
      if (saving === null) setUnpriced([]);
    },
  };
}
