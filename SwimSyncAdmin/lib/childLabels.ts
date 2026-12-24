import { formatSgDate } from "@/lib/lessonDates";
import { nameKey, repeated } from "@/lib/personLabels";

export type LabelledChild = { id: string; full_name: string; date_of_birth: string | null };

export function childLabels(children: LabelledChild[]): Map<string, string> {
  const sameName = repeated(children, (c) => nameKey(c.full_name));
  const sameBirthday = repeated(children, (c) => `${nameKey(c.full_name)}\n${c.date_of_birth ?? ""}`);
  return new Map(
    children.map((c) => {
      if (!sameName(c)) return [c.id, c.full_name];
      const birthday = c.date_of_birth
        ? `born ${formatSgDate(c.date_of_birth, { day: "numeric", month: "short", year: "numeric" })}`
        : "no birthday";
      return [c.id, [c.full_name.trim(), birthday, ...(sameBirthday(c) ? [c.id] : [])].join(" · ")];
    })
  );
}

type NamedBooking = { student_id: string; student_name: string; date_of_birth?: string | null };

export function labelBookings<Row extends NamedBooking>(rows: Row[], others: LabelledChild[]): Row[] {
  const booked = rows.flatMap((r) =>
    r.date_of_birth === undefined ? [] : [{ id: r.student_id, full_name: r.student_name, date_of_birth: r.date_of_birth }]);
  const names = childLabels([...others, ...booked]);
  return rows.map((r) => (r.date_of_birth === undefined ? r : { ...r, student_name: names.get(r.student_id) ?? r.student_name }));
}
