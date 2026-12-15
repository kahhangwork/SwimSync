
import { Tag } from "@/components/ui/Tag";
import {
  Table,
  Thead,
  Th,
  Tbody,
  Tr,
  Td,
  useTableSort,
} from "@/components/Table";
import { formatSgDate } from "@/lib/lessonDates";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import type { TenantRow } from "../types";

type Props = {
  tenants: TenantRow[];
  loadError: string | null;
  resending: string | null;
  onResend: (tenantId: string) => void;
  onChangeOwner: (t: TenantRow) => void;
  onSuspend: (m: { tenantId: string; tenantName: string; suspended: boolean }) => void;
};

export function TenantsTable({
  tenants,
  loadError,
  resending,
  onResend,
  onChangeOwner,
  onSuspend,
}: Props) {
  const tenantSort = useTableSort<TenantRow>({
    key: "display_name",
    accessors: {
      admin_status: (t) =>
        t.admin_status === "none" ? 0 : t.admin_status === "invited" ? 1 : 2,
    },
  });
  const visibleTenants = tenantSort.apply(tenants);

  return (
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
              {tenants.length === 0 && !loadError && (
                <Tr>
                  <Td colSpan={11}>No businesses.</Td>
                </Tr>
              )}
              {visibleTenants.map((t) => (
                <Tr key={t.tenant_id}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span>{t.display_name}</span>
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
                          className="text-label font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Set owner
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-label text-ink-secondary">
                          {t.admin_email}
                        </span>
                        {t.admin_status === "invited" ? (
                          <>
                            <Tag tone="info">invited</Tag>
                            <button
                              onClick={() => onResend(t.tenant_id)}
                              disabled={resending === t.tenant_id}
                              className="text-label font-medium text-primary underline-offset-2 hover:underline disabled:text-ink-muted"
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
                    <span className="font-mono">{t.join_code}</span>
                  </Td>
                  <Td>{t.active_families}</Td>
                  <Td>{t.active_students}</Td>
                  <Td>{t.active_classes}</Td>
                  <Td>
                    {t.coaches}
                    {t.staff_without_rate > 0 && (
                      <span className="ml-2 rounded bg-status-warning-bg px-1.5 py-0.5 text-label font-medium text-status-warning-text">
                        {t.staff_without_rate} unpaid
                      </span>
                    )}
                  </Td>
                  <Td>
                    {t.last_attendance_date ? (
                      formatSgDate(t.last_attendance_date)
                    ) : (
                      <span className="rounded bg-status-danger-bg px-1.5 py-0.5 text-label font-semibold text-status-danger-text">
                        never
                      </span>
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
                        {t.sessions_fully_marked}/{t.sessions_this_month} marked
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
  );
}
