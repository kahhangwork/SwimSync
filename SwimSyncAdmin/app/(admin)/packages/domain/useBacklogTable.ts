import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import { completeTable } from "@/lib/tableQuery";
import { fetchBacklogChoices, fetchBacklogPage } from "../dao/backlogPage.rpc";
import {
  initialBacklogQuery, type BacklogQuery, type BacklogColumn, type BacklogPage, type BacklogRecord, type BacklogSummary, type BacklogWindow,
} from "./backlogDraw";

function sameSummary(before: BacklogSummary, after?: BacklogSummary) {
  return after?.fingerprint === before.fingerprint && after.total === before.total && after.thisPackage === before.thisPackage &&
    after.otherPackage === before.otherPackage && after.adhoc === before.adhoc;
}

export function useBacklogTable(packageId: string, window: BacklogWindow, initialPage: BacklogPage) {
  const [changed, setChanged] = useState(false);
  const read = useCallback((query: BacklogQuery) =>
    query === initialBacklogQuery ? Promise.resolve(initialPage) : fetchBacklogPage(packageId, window, query),
  [packageId, window, initialPage]);
  const choices = useCallback((query: BacklogQuery, column: BacklogColumn) =>
    fetchBacklogChoices(packageId, window, query, column), [packageId, window]);
  const table = useServerTable<BacklogRecord, BacklogColumn, BacklogColumn, "all", BacklogSummary>(
    initialBacklogQuery, read, choices,
  );
  const [choiceError, setChoiceError] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const latest = useRef<symbol | null>(null);
  const { query } = table;
  useLayoutEffect(() => {
    setChoiceError(false);
    setChoosing(false);
    return () => { latest.current = null; };
  }, [query, packageId]);
  const checkChoices = useCallback(async (column: BacklogColumn) => {
    const request = Symbol();
    latest.current = request;
    const current = () => latest.current === request;
    setChoosing(true);
    try {
      const rows = await completeTable(async (offset, limit) => {
        const options = await choices({ ...query, offset, limit }, column);
        if (current() && !sameSummary(initialPage.summary, options.summary)) setChanged(true);
        return options;
      }, row => row.value, current);
      if (current()) setChoiceError(false);
      return rows;
    } catch (cause) {
      if (current()) setChoiceError(true);
      throw cause;
    } finally {
      if (current()) setChoosing(false);
    }
  }, [choices, initialPage, query]);
  const initial = query === initialBacklogQuery && !table.error;
  const page = initial ? initialPage : table.page;
  const revisions = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    if (!page) return;
    const key = JSON.stringify([query.search, query.sort.key, query.sort.dir, Object.entries(query.filters).sort()]);
    const previous = revisions.current.get(key);
    if (!sameSummary(initialPage.summary, page.summary) || (previous && previous !== page.revision)) {
      setChanged(true);
    } else {
      revisions.current.set(key, page.revision);
    }
  }, [page, query, initialPage]);
  return {
    ...table, page, pending: !initial && table.pending, total: initial ? initialPage.total : table.total,
    changed, loadChoices: checkChoices, choiceError, choosing,
  };
}
