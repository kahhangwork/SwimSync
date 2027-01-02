import { useState } from "react";

export type SheetState =
  | { kind: "lesson"; key: string }
  | { kind: "past"; key: string }
  | { kind: "cant"; childId: string; ticked: string }
  | { kind: "contact"; schoolId: string | null }
  | { kind: "pay"; bill: "invoice" | "package"; id: string }
  | { kind: "invoice"; id: string }
  | { kind: "package"; id: string }
  | { kind: "used"; id: string }
  | { kind: "buy"; id: string }
  | { kind: "invite"; schoolId: string };

export function useSheets() {
  const [open, setOpen] = useState<SheetState | null>(null);
  const swap = (from: SheetState | null, to: SheetState | null) => setOpen((now) => (now === from ? to : now));
  return { open, show: setOpen, swap, close: () => setOpen(null) };
}

export type Sheets = ReturnType<typeof useSheets>;
