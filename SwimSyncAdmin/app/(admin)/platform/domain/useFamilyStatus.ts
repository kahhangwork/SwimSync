
import { useState } from "react";
import { childrenOfParents, searchFamilyMemberships } from "../dao/platform.repo";
import { buildFamilyRows, familyMessage } from "./familyRows";
import type { FamilyStatusRow } from "../types";

export function useFamilyStatus() {
  const [famSearch, setFamSearch] = useState("");
  const [families, setFamilies] = useState<FamilyStatusRow[]>([]);
  const [famMessage, setFamMessage] = useState<string | null>(null);

  async function handleFamilySearch() {
    setFamMessage(null);
    const term = famSearch.trim();
    if (!term) {
      setFamilies([]);
      return;
    }
    const { data, error } = await searchFamilyMemberships(term);

    if (error) {
      setFamilies([]);
      setFamMessage(`Could not search families: ${error.message}`);
      return;
    }
    const matching = data ?? [];

    const { data: kids, error: kidsErr } = await childrenOfParents(
      matching.map((r) => r.parent_id)
    );

    setFamilies(buildFamilyRows(matching, kids));
    setFamMessage(familyMessage(matching.length, Boolean(kidsErr)));
  }

  return { famSearch, setFamSearch, families, famMessage, handleFamilySearch };
}
