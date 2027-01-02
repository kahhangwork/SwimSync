import { useMemo } from "react";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Tag } from "@/components/ui/Tag";
import { formatSgDate } from "@/lib/lessonDates";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import type { TenantRow } from "../types";

type Column = "display_name" | "admin_status" | "join_code" | "active_families" | "active_students" |
  "active_classes" | "coaches" | "last_attendance_date" | "sessions_this_month" | "last_month_billing";
const identity = (t: TenantRow) => t.tenant_id;
const admin = (t: TenantRow) => t.admin_status === "none" ? "no admin" : t.admin_status;
const attendance = (t: TenantRow) => t.last_attendance_date ? formatSgDate(t.last_attendance_date) : "never";
const sessions = (t: TenantRow) => t.sessions_this_month === 0 ? "none recorded"
  : `${t.sessions_fully_marked}/${t.sessions_this_month} marked`;

type Props = {
  tenants: TenantRow[];
  loadError: string | null;
  resending: string | null;
  onResend: (tenantId: string) => void;
  onChangeOwner: (t: TenantRow) => void;
  onSuspend: (m: { tenantId: string; tenantName: string; suspended: boolean }) => void;
  onCheckLogins: (m: { tenantId: string; tenantName: string }) => void;
  onResetTwoStep: (m: { tenantId: string; tenantName: string }) => void;
};

export function TenantsTable({
  tenants,
  loadError,
  resending,
  onResend,
  onChangeOwner,
  onSuspend,
  onCheckLogins,
  onResetTwoStep,
}: Props) {
  const columns = useMemo<LocalColumn<TenantRow, Column>[]>(() => {
    const counts = new Map<string, number>();
    for (const t of tenants) counts.set(t.display_name, (counts.get(t.display_name) ?? 0) + 1);
    return [
      { key: "display_name", label: "Name", value: identity, sort: t => t.display_name,
        text: t => counts.get(t.display_name) === 1 ? t.display_name : `${t.display_name} · ${t.join_code}`,
        search: (t, term) => t.display_name.toLowerCase().includes(term) || (!!t.suspended_at && "suspended".includes(term)) },
      { key: "admin_status", label: "Admin", text: admin,
        sort: t => t.admin_status === "none" ? 0 : t.admin_status === "invited" ? 1 : 2,
        search: (t, term) => admin(t).includes(term) || (t.admin_status !== "none" && !!t.admin_email?.toLowerCase().includes(term)) },
      { key: "join_code", label: "Join code", text: t => t.join_code },
      { key: "active_families", label: "Families", text: t => String(t.active_families), sort: t => t.active_families },
      { key: "active_students", label: "Students", text: t => String(t.active_students), sort: t => t.active_students },
      { key: "active_classes", label: "Classes", text: t => String(t.active_classes), sort: t => t.active_classes },
      { key: "coaches", label: "Coaches", sort: t => t.coaches,
        text: t => t.staff_without_rate > 0 ? `${t.coaches} · ${t.staff_without_rate} unpaid` : String(t.coaches) },
      { key: "last_attendance_date", label: "Last attendance",
        text: t => t.last_attendance_date ? formatSgDate(t.last_attendance_date, { day: "numeric", month: "short", year: "numeric" }) : "never",
        value: t => t.last_attendance_date, sort: t => t.last_attendance_date,
        search: (t, term) => attendance(t).toLowerCase().includes(term) || !!t.last_attendance_date?.includes(term) },
      { key: "sessions_this_month", label: "Sessions this month", text: sessions, sort: t => t.sessions_this_month },
      { key: "last_month_billing", label: "Last month's billing", text: t => t.last_month_billing },
    ];
  }, [tenants]);
  const table = useLocalTable(tenants, columns, identity, { key: "display_name", dir: "asc" });
  const { sort: tenantSort, visible: visibleTenants } = table;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input
          type="text"
          aria-label="Search businesses"
          placeholder="Search businesses…"
          value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <TableFilters {...table.filterProps} />
      </div>
      <Table>
        <Thead>
          <Th sort={tenantSort} sortKey="display_name">Name</Th>
          <Th sort={tenantSort} sortKey="admin_status">Admin</Th>
          <Th sort={tenantSort} sortKey="join_code">Join code</Th>
          <Th sort={tenantSort} sortKey="active_families" firstDir="desc">Families</Th>
          <Th sort={tenantSort} sortKey="active_students" firstDir="desc">Students</Th>
          <Th sort={tenantSort} sortKey="active_classes" firstDir="desc">Classes</Th>
          <Th sort={tenantSort} sortKey="coaches" firstDir="desc">Coaches</Th>
          <Th sort={tenantSort} sortKey="last_attendance_date" firstDir="desc">Last attendance</Th>
          <Th sort={tenantSort} sortKey="sessions_this_month" firstDir="desc">Sessions this month</Th>
          <Th sort={tenantSort} sortKey="last_month_billing">Last month&apos;s billing</Th>
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {!table.total && !loadError && (
            <Tr>
              <Td colSpan={11}>{table.narrowed ? "No matching businesses." : "No businesses."}</Td>
            </Tr>
          )}
          {visibleTenants.map((t) => (
            <Tr key={t.tenant_id}>
              <Td>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-ink">{t.display_name}</span>
                  {t.suspended_at && (
                    <Tag tone="danger">suspended</Tag>
                  )}
                </div>
              </Td>
              <Td>
                {t.admin_status === "none" ? (
                  <div className="flex items-center gap-2">
                    <Tag tone="danger">no admin</Tag>
                    <button
                      onClick={() => onChangeOwner(t)}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      Set owner
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span>{t.admin_email}</span>
                    {t.admin_status === "invited" ? (
                      <>
                        <Tag tone="info">invited</Tag>
                        <button
                          onClick={() => onResend(t.tenant_id)}
                          disabled={resending === t.tenant_id}
                          className="font-medium text-primary underline-offset-2 hover:underline disabled:text-ink-muted"
                        >
                          {resending === t.tenant_id ? "Sending…" : "Resend"}
                        </button>
                      </>
                    ) : (
                      <Tag tone="success">active</Tag>
                    )}
                  </div>
                )}
              </Td>
              <Td>
                {t.join_code}
              </Td>
              <Td>{t.active_families}</Td>
              <Td>{t.active_students}</Td>
              <Td>{t.active_classes}</Td>
              <Td>
                {t.coaches}
                {t.staff_without_rate > 0 && (
                  <Tag tone="warning" className="ml-2">
                    {t.staff_without_rate} unpaid
                  </Tag>
                )}
              </Td>
              <Td>
                {t.last_attendance_date ? (
                  attendance(t)
                ) : (
                  <Tag tone="danger">never</Tag>
                )}
              </Td>
              <Td>
                {t.sessions_this_month === 0 ? (
                  <span className="text-ink-muted">none recorded</span>
                ) : (
                  <span
                    className={
                      t.sessions_fully_marked < t.sessions_this_month
                        ? "font-medium text-status-warning-text"
                        : ""
                    }
                  >
                    {sessions(t)}
                  </span>
                )}
              </Td>
              <Td>
                {t.last_month_billing === "sealed" && (
                  <span className="text-status-success-text">sealed</span>
                )}
                {t.last_month_billing === "open" && (
                  <span className="text-status-warning-text">open</span>
                )}
                {t.last_month_billing === "never run" && (
                  <span className="text-ink-muted">never run</span>
                )}
              </Td>
              <Td>
                <RowMenu>
                  {t.admin_status !== "none" && (
                    <RowMenuItem onClick={() => onChangeOwner(t)}>Change owner</RowMenuItem>
                  )}
                  <RowMenuItem
                    onClick={() => onCheckLogins({ tenantId: t.tenant_id, tenantName: t.display_name })}
                  >
                    Check staff logins
                  </RowMenuItem>
                  {t.admin_status !== "none" && (
                    <RowMenuItem onClick={() => onResetTwoStep({ tenantId: t.tenant_id, tenantName: t.display_name })}>
                      Reset two-step sign-in
                    </RowMenuItem>
                  )}
                  <RowMenuItem
                    destructive={!t.suspended_at}
                    onClick={() =>
                      onSuspend({
                        tenantId: t.tenant_id,
                        tenantName: t.display_name,
                        suspended: t.suspended_at !== null,
                      })
                    }
                  >
                    {t.suspended_at ? "Unsuspend" : "Suspend"}
                  </RowMenuItem>
                </RowMenu>
              </Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
      <TablePager {...table.pager} />
    </>
  );
}
