import { UserCheck } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { TablePager } from "@/components/TablePager";
import { Button } from "@/components/Button";
import { PackageChip } from "@/components/PackageChip";
import type { useUnassigned } from "../domain/useUnassigned";

export function UnassignedTable({ model }: { model: ReturnType<typeof useUnassigned> }) {
  const { list, canSeePayment, openAssign } = model;
  const { sort, pending, page, error } = list;
  const visible = page?.rows ?? [];
  if (error) {
    return (
      <div role="alert" className="text-body text-status-danger-text">
        {model.paymentError ?? "Could not load unassigned children."} <Button variant="ghost" onClick={model.retry}>Retry</Button>
      </div>
    );
  }
  return (
    <>
      <Table>
        <Thead>
          <Th sort={sort} sortKey="full_name">Student</Th>
          <Th sort={sort} sortKey="parent_name">Parent</Th>
          {canSeePayment && <Th sort={sort} sortKey="payment">Payment</Th>}
          <Th>Action</Th>
        </Thead>
        <Tbody>
          {pending || !visible.length ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={canSeePayment ? 4 : 3}>
                {pending ? "Loading…" : "No unassigned children found."}
              </Td>
            </Tr>
          ) : (
            visible.map(student => (
              <Tr key={student.id}>
                <Td className="font-medium text-ink">{student.full_name}</Td>
                <Td>{student.parent_name}</Td>
                {canSeePayment && (
                  <Td>{student.coverage ? <PackageChip coverage={student.coverage} /> : "—"}</Td>
                )}
                <Td>
                  <Button size="sm" onClick={() => openAssign(student)}>
                    <UserCheck className="h-3.5 w-3.5" />
                    Assign
                  </Button>
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      <TablePager offset={list.query.offset} limit={list.query.limit} total={list.total}
        pending={pending} disabled={pending} onOffset={list.setOffset} />
    </>
  );
}
