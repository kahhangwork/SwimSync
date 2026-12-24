import { useState } from "react";
import { studentSections } from "./children";
import { useChildren } from "./useChildren";

export function useStudents() {
  const { status, children, reload } = useChildren();
  const [query, setQuery] = useState("");
  return { status, reload, query, setQuery, ...studentSections(children, query) };
}

export type Students = ReturnType<typeof useStudents>;
