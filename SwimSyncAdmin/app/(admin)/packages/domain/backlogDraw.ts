
export type BacklogRow = {
  session_date: string;
  student_id: string;
  student_name: string;
  class_title: string;
  funding_package_id: string | null;
  funding_package_name: string | null;
  funds_this: boolean;
};

export type BacklogSummary = {
  total: number;
  thisPackage: number;
  otherPackage: number;
  adhoc: number;
};

export function summariseBacklog(rows: BacklogRow[]): BacklogSummary {
  let thisPackage = 0;
  let otherPackage = 0;
  let adhoc = 0;
  for (const r of rows) {
    if (r.funds_this) thisPackage += 1;
    else if (r.funding_package_id) otherPackage += 1;
    else adhoc += 1;
  }
  return { total: rows.length, thisPackage, otherPackage, adhoc };
}

const lessons = (n: number) => `${n} lesson${n === 1 ? "" : "s"}`;

export function backlogRowFunding(r: BacklogRow): string {
  if (r.funds_this) return "this package";
  if (r.funding_package_id) return r.funding_package_name ?? "another package";
  return "stays ad-hoc";
}

export function drawResultText(drawn: number): string {
  return drawn === 0
    ? "Nothing to draw — these lessons were already drawn or billed."
    : `Drew ${lessons(drawn)} from the family's packages.`;
}

export { lessons as lessonCount };
