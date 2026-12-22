import { supabase } from "@/lib/supabase";
import { checkServerPage, type ServerPage, type TableChoice } from "@/lib/tableQuery";
import type {
  BacklogColumn, BacklogPage, BacklogQuery, BacklogRecord, BacklogSummary, BacklogWindow,
} from "../domain/backlogDraw";

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function date(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function incomplete(): never {
  throw new Error("Incomplete marked lesson preview");
}

async function read<Row>(packageId: string, window: BacklogWindow, query: BacklogQuery, column: BacklogColumn | "") {
  const { data, error } = await supabase.rpc("package_backlog_page", {
    p_package: packageId, p_after: window.after, p_through: window.through, p_query: query, p_column: column,
  });
  if (error) throw new Error(error.message);
  const page = data as ServerPage<Row> & { summary: BacklogSummary };
  checkServerPage(page, query.offset, query.limit);
  const s = page.summary;
  if (!s || s.total !== page.scopeTotal || page.total > s.total || !/^[a-f0-9]{64}$/.test(page.revision) ||
    !/^[a-f0-9]{64}$/.test(s.fingerprint) || ![s.thisPackage, s.otherPackage, s.adhoc].every(n => Number.isSafeInteger(n) && n >= 0) ||
    s.thisPackage + s.otherPackage + s.adhoc !== s.total) incomplete();
  return page;
}

export async function fetchBacklogPage(
  packageId: string, window: BacklogWindow, query: BacklogQuery,
): Promise<BacklogPage> {
  const page = await read<BacklogRecord>(packageId, window, query, "");
  if (!query.search.trim() && !Object.values(query.filters).some(values => values?.length) &&
    page.total !== page.scopeTotal) incomplete();
  const remaining = { ...page.summary };
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (!row || !uuid(row.lesson_session_id) || !uuid(row.student_id) || !uuid(row.class_id) ||
      row.id !== row.lesson_session_id + ":" + row.student_id || seen.has(row.id) ||
      !date(row.session_date) || typeof row.start_time !== "string" ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?$/.test(row.start_time) ||
      typeof row.student_name !== "string" || typeof row.class_title !== "string" ||
      row.funds_this !== (row.funding_package_id === packageId) ||
      (row.funding_package_id === null ? row.funding_package_name !== null :
        !uuid(row.funding_package_id) || typeof row.funding_package_name !== "string")) incomplete();
    seen.add(row.id);
    const bucket = row.funds_this ? "thisPackage" : row.funding_package_id ? "otherPackage" : "adhoc";
    if (--remaining[bucket] < 0) incomplete();
  }
  return page;
}

export async function fetchBacklogChoices(
  packageId: string, window: BacklogWindow, query: BacklogQuery, column: BacklogColumn,
): Promise<ServerPage<TableChoice> & { summary: BacklogSummary }> {
  const page = await read<TableChoice>(packageId, window, query, column);
  const seen = new Set<string | null>();
  for (const row of page.rows) {
    if (!row || typeof row.label !== "string" || seen.has(row.value) ||
      !(column === "session_date" ? date(row.value) : uuid(row.value) || (column === "funding" && row.value === null))) {
      incomplete();
    }
    seen.add(row.value);
  }
  return page;
}
