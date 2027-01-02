import { useEffect, useState } from "react";
import { ageFromDob, formatSgDate } from "@/lib/lessonDates";
import { fetchChildDetails, type ChildDetailRow } from "../dao/children.repo";

export type ChildDetail = { name: string; age: number | null; born: string | null; notes: string | null; level: string | null };

export function detailOf(row: ChildDetailRow): ChildDetail {
  return {
    name: row.full_name,
    age: ageFromDob(row.date_of_birth),
    born: row.date_of_birth ? formatSgDate(row.date_of_birth, { day: "numeric", month: "short", year: "numeric" }) : null,
    notes: row.notes?.trim() || null,
    level: row.tenant_levels?.label ?? null,
  };
}

export function useChildDetails(ids: string[]): { details: Map<string, ChildDetail>; failed: boolean; loading: boolean } {
  const [details, setDetails] = useState<Map<string, ChildDetail>>(new Map());
  const [failed, setFailed] = useState(false);
  const [answered, setAnswered] = useState("");
  const wanted = [...ids].sort().join(",");

  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    void (async () => {
      const { data, error } = await fetchChildDetails(wanted.split(","));
      if (!alive) return;
      setAnswered(wanted);
      setFailed(Boolean(error) || !data);
      if (!data) return;
      setDetails(new Map(data.map((row) => [row.id, detailOf(row)])));
    })();
    return () => {
      alive = false;
    };
  }, [wanted]);

  return { details, failed, loading: wanted !== answered };
}

export function sharedNames(names: readonly string[]): ReadonlySet<string> {
  const keys = names.map((n) => n.trim().toLowerCase());
  return new Set(names.filter((_, i) => keys.indexOf(keys[i]) !== keys.lastIndexOf(keys[i])));
}

export function tellApart(name: string, shared: ReadonlySet<string>, detail: ChildDetail | undefined, loading = false): string {
  if (!shared.has(name)) return name;
  if (loading) return `${name}, birthday loading`;
  return `${name}, ${detail?.born ? `born ${detail.born}` : "birthday not known"}`;
}

export function ageLine(detail: ChildDetail | undefined): string {
  if (!detail) return "";
  const age = detail.age === null ? "Age not known" : `${detail.age} ${detail.age === 1 ? "year" : "years"} old`;
  return `${age}, ${detail.level ?? "no level yet"}`;
}
