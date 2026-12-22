import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { displayPhone } from "@/lib/contactPhone";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Meter } from "@/components/ui/Meter";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { StatusBadge } from "@/components/StatusBadge";
import { PackageChip } from "@/components/PackageChip";
import { TablePager } from "@/components/TablePager";
import type { useParents } from "../domain/useParents";
import { activeChildCount } from "../domain/parentsRows";

export function ParentsTable({ model }: { model: ReturnType<typeof useParents> }) {
  const { list, canSeePayment, lessonsBought, nothingYet, openModal } = model;
  const { sort, pending, page, error } = list;
  const visible = page?.rows ?? [];
  if (error) {
    return (
      <div role="alert" className="text-body text-status-danger-text">
        Could not load families. <Button variant="ghost" onClick={list.reload}>Retry</Button>
      </div>
    );
  }
  if (nothingYet) {
    return (
      <EmptyState
        title="No families found."
        action={
          <Link href="/students" className="inline-flex items-center gap-1 text-body font-medium text-primary hover:underline">
            Go to Students <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        }
      />
    );
  }
  return (
    <>
      <Table>
        <Thead>
          <Th sort={sort} sortKey="full_name">Parent</Th>
          <Th sort={sort} sortKey="email">Email</Th>
          <Th sort={sort} sortKey="phone">Phone</Th>
          <Th sort={sort} sortKey="is_active">Status</Th>
          {canSeePayment && <Th sort={sort} sortKey="payment">Payment</Th>}
          <Th sort={sort} sortKey="children">Children here</Th>
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {pending ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={canSeePayment ? 7 : 6}>
                Loading…
              </Td>
            </Tr>
          ) : visible.length === 0 ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={canSeePayment ? 7 : 6}>
                No families found.
              </Td>
            </Tr>
          ) : (
            visible.map((f) => (
              <Tr key={`${f.parent_id}:${f.tenant_id}`}>
                <Td className="font-medium text-ink"><Person name={f.full_name} /></Td>
                <Td>{f.email}</Td>
                <Td>{displayPhone(f.phone) || "—"}</Td>
                <Td>
                  <StatusBadge status={f.is_active ? "Active" : "Inactive"} />
                </Td>
                {canSeePayment && (
                  <Td>
                    <Meter
                      value={f.lessons_remaining ?? 0}
                      max={lessonsBought.get(f.id) ?? null}
                      label={
                        <PackageChip
                          coverage={{
                            coverage: f.lessons_remaining === null ? "ad_hoc" : "package",
                            lessonsRemaining: f.lessons_remaining,
                          }}
                          title={f.lessons_remaining === null
                            ? "No prepaid package — this family is billed per lesson by invoice"
                            : "The family's prepaid lessons remaining at your business, counting attended-but-uninvoiced lessons"}
                        />
                      }
                    />
                  </Td>
                )}
                <Td>
                  {f.children.length === 0 ? (
                    "—"
                  ) : (
                    <span>
                      {activeChildCount(f)} of {f.children.length} active
                      {f.is_active && activeChildCount(f) === 0 && (
                        <Tag tone="warning" className="ml-2">
                          none active
                        </Tag>
                      )}
                    </span>
                  )}
                </Td>
                <Td>
                  {f.is_active ? (
                    <RowMenu>
                      <RowMenuItem destructive onClick={() => openModal(f)}>
                        Set inactive
                      </RowMenuItem>
                    </RowMenu>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => openModal(f)}>
                      Reactivate
                    </Button>
                  )}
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
