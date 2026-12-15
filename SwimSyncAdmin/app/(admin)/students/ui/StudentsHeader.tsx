
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/Button";
import { formatActiveStudents } from "@/lib/studentCounts";
import type { StudentRow } from "../types";

export function StudentsHeader(p: { students: StudentRow[]; onAdd: () => void }) {
  const activeStudentCount = p.students.filter((s) => s.is_active).length;
  const inactiveStudentCount = p.students.length - activeStudentCount;
  return (
    <PageHeader
      title="Students"
      subtitle={formatActiveStudents(activeStudentCount, inactiveStudentCount)}
      action={<Button onClick={p.onAdd}>Add student</Button>}
    />
  );
}
