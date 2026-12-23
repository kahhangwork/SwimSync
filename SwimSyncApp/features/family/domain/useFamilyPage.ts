import { useAbsence } from "./useAbsence";
import { useBuy } from "./useBuy";
import { useFamily } from "./useFamily";
import { useSheets } from "./useSheets";

export function useFamilyPage() {
  const load = useFamily();
  const sheets = useSheets();
  const absence = useAbsence(load.load);
  const buy = useBuy(load.family?.parentId ?? "", load.load);
  const show: typeof sheets.show = (next) => {
    absence.clear();
    buy.clear();
    sheets.show(next);
  };
  return { load, sheets: { ...sheets, show }, absence, buy, reload: load.load };
}

export type FamilyPage = ReturnType<typeof useFamilyPage>;
