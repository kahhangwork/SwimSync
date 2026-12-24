import { useEffect, useRef } from "react";
import { useLocalSearchParams } from "expo-router";
import type { Family } from "../types";
import type { Sheets } from "./useSheets";

export function useOpenFromLink(family: Family | null, show: Sheets["show"]) {
  const { payInvoice, payPackage, invoice } = useLocalSearchParams<{ payInvoice?: string; payPackage?: string; invoice?: string }>();
  const opened = useRef("");
  const wanted = payInvoice ?? payPackage ?? invoice ?? "";

  const link = `${payInvoice ?? ""}|${payPackage ?? ""}|${invoice ?? ""}`;

  useEffect(() => {
    if (!family || !wanted || opened.current === link) return;
    opened.current = link;
    if (invoice || family.invoices.some((i) => i.id === wanted && i.paid)) show({ kind: "invoice", id: wanted });
    else show({ kind: "pay", bill: payPackage ? "package" : "invoice", id: wanted });
  }, [family, link]);
}
