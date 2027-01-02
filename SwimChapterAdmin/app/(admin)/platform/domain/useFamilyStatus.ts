import { useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { childrenOfParents, searchFamilyMemberships } from "../dao/platform.repo";
import { buildFamilyRows, familyMessage } from "./familyRows";
import type { FamilyStatusRow } from "../types";

export function useFamilyStatus() {
  const [famSearch, setTerm] = useState("");
  const [families, setFamilies] = useState<FamilyStatusRow[]>([]);
  const [famMessage, setFamMessage] = useState<string | null>(null);
  const search = useGuardedLoad(async (isStale, term: string) => {
    setFamilies([]);
    setFamMessage(null);
    if (!term) return;
    setFamMessage("Searching families…");
    try {
      const { data, error } = await searchFamilyMemberships(term);
      if (isStale()) return;
      if (error || !data) throw new Error();
      if (!data.length) {
        setFamMessage(familyMessage(0, false));
        return;
      }
      const ids = [...new Set(data.map(row => row.parent_id))];
      const children = await childrenOfParents(ids);
      if (isStale()) return;
      if (children.error || !children.data) {
        setFamMessage(familyMessage(data.length, true));
        return;
      }
      setFamilies(buildFamilyRows(data, children.data));
      setFamMessage(null);
    } catch {
      if (!isStale()) setFamMessage("Could not search families. Please try again.");
    }
  });

  function setFamSearch(value: string) {
    setTerm(value);
    void search("");
  }

  return { famSearch, setFamSearch, families, famMessage, handleFamilySearch: () => search(famSearch.trim()) };
}
