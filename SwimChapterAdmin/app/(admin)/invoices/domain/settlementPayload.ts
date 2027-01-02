export function settlementPayload(args: {
  tenantId: string;
  studentId: string;
  lessons: number;
  earliest: string;
  settledThrough: string;
  kind: "paid_outside" | "written_off";
  amount: number | null;
  recordedBy: string;
}) {
  const paid = args.kind === "paid_outside";
  return {
    tenant_id: args.tenantId,
    student_id: args.studentId,
    expected_lessons: args.lessons,
    expected_from: args.earliest,
    settled_through: args.settledThrough,
    kind: args.kind,
    amount: paid ? args.amount : null,
    method: paid ? "Outside SwimChapter" : null,
    recorded_by: args.recordedBy,
  };
}
