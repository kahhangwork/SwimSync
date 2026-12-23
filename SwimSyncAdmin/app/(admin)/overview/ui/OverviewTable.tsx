import Link from "next/link";
import { Button } from "@/components/Button";
import { PackageChip } from "@/components/PackageChip";
import { PaymentTagField } from "@/components/PaymentTagField";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { TablePager } from "@/components/TablePager";
import { Meter } from "@/components/ui/Meter";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { formatSgDate } from "@/lib/lessonDates";
import { money } from "@/lib/money";
import type { useOverview } from "../domain/useOverview";
import type { OverviewChild, OverviewRow } from "../types";

const DMY = { day: "numeric", month: "short", year: "numeric" } as const;

function Owes({ row }: { row: OverviewRow }) {
  if (row.owed === 0 && row.charge === 0) return <>Nothing owed</>;
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      {row.owed > 0 ? (
        <Link href="/invoices?status=outstanding" className="font-semibold text-ink hover:underline">
          {money(row.owed)}
        </Link>
      ) : (
        "Nothing owed"
      )}
      {row.overdue > 0 && (
        <Tag tone="danger">{row.overdue === row.owed ? "Overdue" : `${money(row.overdue)} overdue`}</Tag>
      )}
      {row.charge > 0 && <span>{money(row.charge)} goes on the next invoice</span>}
    </span>
  );
}

function coverageText(child: OverviewChild): string | undefined {
  if (!child.coverage) return undefined;
  if (child.coverage === "ad_hoc") return "No package covers this child";
  return `${child.coverage === "mixed" ? "Mixed" : "Package"}, ${child.lessons_left ?? 0} left`;
}

type ChildProps = { child: OverviewChild; canEdit: boolean; canSeePackages: boolean; siblings: boolean; onSaved: () => void };

function ChildLine({ child, canEdit, canSeePackages, siblings, onSaved }: ChildProps) {
  return (
    <li className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span title={canSeePackages ? coverageText(child) : undefined}>{child.full_name}</span>
      <PaymentTagField student={child} tag={child.tag} canEdit={canEdit} onSaved={onSaved} plain />
      {canSeePackages && child.coverage && (child.mismatch || child.coverage === "mixed" || (siblings && child.coverage === "package")) && (
        <PackageChip coverage={{ coverage: child.coverage, lessonsRemaining: child.lessons_left }} />
      )}
      {canSeePackages && child.mismatch && <Tag tone="warning">Doesn&apos;t match</Tag>}
      {canSeePackages && child.starts_on && <span>Package starts {formatSgDate(child.starts_on, DMY)}</span>}
    </li>
  );
}

export function OverviewTable({ model }: { model: ReturnType<typeof useOverview> }) {
  const { list, canSeePackages, canEdit, narrowed, lessonsBought } = model;
  const { sort, query, error } = list;
  const rows = list.page?.rows ?? [];
  if (error) {
    return (
      <div role="alert" className="text-body text-status-danger-text">
        Could not load what families owe. <Button variant="ghost" onClick={list.reload}>Retry</Button>
      </div>
    );
  }
  return (
    <>
      <Table>
        <Thead>
          <Th sort={sort} sortKey="parent_name">Family</Th>
          <Th sort={sort} sortKey="owed" firstDir="desc">Owes</Th>
          {canSeePackages && <Th sort={sort} sortKey="lessons_left">Package lessons left</Th>}
          <Th sort={sort} sortKey="credit" firstDir="desc">Credit waiting</Th>
          <Th sort={sort} sortKey="children">Children</Th>
        </Thead>
        <Tbody>
          {list.loading ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={canSeePackages ? 5 : 4}>
                Loading…
              </Td>
            </Tr>
          ) : rows.length === 0 ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={canSeePackages ? 5 : 4}>
                {narrowed ? "No families match." : "No families yet."}
              </Td>
            </Tr>
          ) : (
            rows.map((row) => (
              <Tr key={row.id}>
                <Td className="font-medium text-ink"><Person name={row.parent_name} /></Td>
                <Td><Owes row={row} /></Td>
                {canSeePackages && <Td className="tabular-nums">
                  {row.lessons_left === null ? "—" : (
                    <Meter value={row.lessons_left} max={lessonsBought.get(row.id) ?? null} label={`${row.lessons_left} left`} />
                  )}
                </Td>}
                <Td className="tabular-nums">{row.credit > 0 ? money(row.credit) : "—"}</Td>
                <Td className="min-w-64 whitespace-normal">
                  {row.children.length === 0 ? (
                    "No active children"
                  ) : (
                    <ul>
                      {row.children.map((child) => (
                        <ChildLine key={child.id} child={child} canEdit={canEdit}
                          canSeePackages={canSeePackages} siblings={row.children.length > 1} onSaved={list.reload} />
                      ))}
                    </ul>
                  )}
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      <TablePager offset={query.offset} limit={query.limit} total={list.total}
        pending={list.pending} disabled={list.pending} onOffset={list.setOffset} />
    </>
  );
}
