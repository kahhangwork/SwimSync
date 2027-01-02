import { supabase } from "@/lib/supabase";
import type { TableChoice, TablePage } from "@/lib/tableQuery";
import {
  STUDENT_COLUMNS,
  type StudentColumn,
  type StudentPage,
  type StudentQuery,
} from "../domain/studentTableContract";
import { studentTableRequest } from "./studentTableQuery";

function checkPage(page: TablePage<unknown>, request: StudentQuery) {
  if (
    !page || !Array.isArray(page.rows) || page.offset !== request.offset ||
    !Number.isSafeInteger(page.total) || page.total < 0 ||
    page.rows.length !== Math.min(request.limit, Math.max(0, page.total - request.offset))
  ) {
    throw new Error("Incomplete student table response");
  }
}

export async function fetchStudentPage(query: StudentQuery): Promise<StudentPage> {
  const request = studentTableRequest(query);
  const { data, error } = await supabase.rpc("student_table_page", { p_query: request });
  if (error) throw new Error(error.message, { cause: error.code });
  const page = data as StudentPage;
  checkPage(page, request);
  return page;
}

export async function fetchStudentChoices(query: StudentQuery, column: StudentColumn): Promise<TableChoice[]> {
  if (!STUDENT_COLUMNS.includes(column)) throw new RangeError("Invalid student column");
  const request = studentTableRequest(query);
  const choices: TableChoice[] = [];
  const seen = new Set<TableChoice["value"]>();
  let total: number | undefined;
  do {
    const batch = studentTableRequest({ ...request, offset: choices.length, limit: 1000 });
    const { data, error } = await supabase.rpc("student_table_choices", {
      p_query: batch,
      p_column: column,
    });
    if (error) throw new Error(error.message);
    const page = data as TablePage<TableChoice>;
    checkPage(page, batch);
    total ??= page.total;
    if (page.total !== total) throw new Error("Student choices changed while loading");
    for (const choice of page.rows) {
      if (typeof choice.label !== "string" || (choice.value !== null && typeof choice.value !== "string")) {
        throw new Error("Invalid student choice");
      }
      if (seen.has(choice.value)) throw new Error("Duplicate student choice");
      seen.add(choice.value);
      choices.push(choice);
    }
  } while (choices.length < total);
  return choices;
}
