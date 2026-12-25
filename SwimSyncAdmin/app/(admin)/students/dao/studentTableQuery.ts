import { validatePage } from "@/lib/tablePage";
import {
  STUDENT_COLUMNS,
  STUDENT_SORTS,
  STUDENT_STATUSES,
  type StudentQuery,
} from "../domain/studentTableContract";

const requestKeys = [
  "search", "searchField", "statusFilter", "lowOnly", "unclaimedOnly", "missedOnly",
  "filters", "sort", "offset", "limit",
] satisfies (keyof StudentQuery)[];

function checkKeys(value: unknown, allowed: readonly string[]) {
  if (
    !value || typeof value !== "object" ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
    Reflect.ownKeys(value).some(key => typeof key !== "string" || !allowed.includes(key))
  ) {
    throw new RangeError("Invalid student table fields");
  }
}

export function studentTableRequest(query: StudentQuery): StudentQuery {
  checkKeys(query, requestKeys);
  const { search, searchField, statusFilter, lowOnly, unclaimedOnly, missedOnly, sort, offset, limit } = query;
  checkKeys(sort, ["key", "dir"]);
  checkKeys(query.filters, STUDENT_COLUMNS);
  if (
    typeof search !== "string" ||
    (searchField !== "student" && searchField !== "parent") ||
    !STUDENT_STATUSES.includes(statusFilter) ||
    typeof lowOnly !== "boolean" || typeof unclaimedOnly !== "boolean" || typeof missedOnly !== "boolean" ||
    !STUDENT_SORTS.includes(sort.key) ||
    (sort.dir !== "asc" && sort.dir !== "desc")
  ) {
    throw new RangeError("Invalid student table search or sort");
  }
  validatePage(offset, limit);

  const filters: StudentQuery["filters"] = {};
  for (const column of STUDENT_COLUMNS) {
    if (!Object.hasOwn(query.filters, column)) continue;
    const values = query.filters[column];
    if (values === undefined) continue;
    if (!Array.isArray(values)) throw new RangeError("Invalid student filter");
    const unique = new Set<string | null>();
    for (const value of values) {
      if (value !== null && typeof value !== "string") {
        throw new RangeError("Invalid student filter value");
      }
      unique.add(value);
    }
    if (unique.size) filters[column] = [...unique];
  }
  return {
    search: search.trim(), searchField, statusFilter, lowOnly, unclaimedOnly, missedOnly,
    filters, sort: { key: sort.key, dir: sort.dir }, offset, limit,
  };
}
