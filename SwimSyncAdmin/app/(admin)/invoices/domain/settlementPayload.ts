export function settlementPayload(args: {
  tenantId: string;
  studentId: string;
  settledThrough: string;
  kind: "paid_outside" | "written_off";
  amount: number | null;
  recordedBy: string;
}) {
  const paid = args.kind === "paid_outside";
  return {
    tenant_id: args.tenantId,
    student_id: args.studentId,
    settled_through: args.settledThrough,
    kind: args.kind,
    amount: paid ? args.amount : null,
    method: paid ? "Outside SwimSync" : null,
    recorded_by: args.recordedBy,
  };
}
