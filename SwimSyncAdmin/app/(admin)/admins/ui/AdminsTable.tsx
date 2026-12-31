
import { useMemo, useState } from "react";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { displayPhone } from "@/lib/contactPhone";
import { Person } from "@/components/ui/Person";
import { Tag } from "@/components/ui/Tag";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { ShieldCheck } from "lucide-react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { ConfirmModal } from "@/components/ConfirmModal";
import type { AdminRow, RoleOption } from "../types";
import { STATUS_TONE } from "../constants";

type Props = {
  admins: AdminRow[];
  loading: boolean;
  isOwner: boolean;
  roles: RoleOption[];
  assignable: RoleOption[];
  changeRole: (row: AdminRow, roleId: string) => void;
  busyRow: string | null;
  rowAction: (row: AdminRow, path: string) => void;
  openDelete: (row: AdminRow) => void;
};

type Column = "fullName" | "email" | "phone" | "roles" | "role" | "status";
const identity = (admin: AdminRow) => admin.id;
const adminType = (admin: AdminRow) => admin.isCoach ? "Admin + Coach" : "Admin";

export function AdminsTable(p: Props) {
  const roleNames = useMemo(() => new Map(p.roles.map(role => [role.id, role.name])), [p.roles]);
  const columns = useMemo<LocalColumn<AdminRow, Column>[]>(() => {
    const names = new Map<string, number>();
    for (const { fullName } of p.admins) names.set(fullName, (names.get(fullName) ?? 0) + 1);
    return [
      {
        key: "fullName", label: "Name", value: identity, sort: a => a.fullName,
        text: a => (names.get(a.fullName) ?? 0) > 1 ? `${a.fullName || "—"} (${a.email})` : a.fullName || null,
      },
      { key: "email", label: "Email", text: a => a.email || null },
      {
        key: "phone", label: "Phone", text: a => displayPhone(a.phone) || null,
        search: (a, term) => {
          const digits = term.replace(/[\s().+-]/g, "");
          return displayPhone(a.phone).includes(term) ||
            (!!digits && !!a.phone?.replace(/\D/g, "").includes(digits));
        },
      },
      { key: "roles", label: "Type", text: adminType },
      { key: "role", label: "Role", text: a => a.isOwner ? "Everything (owner)" : roleNames.get(a.roleId ?? "") ?? null },
      { key: "status", label: "Status", text: a => a.isOwner ? "Owner" : a.status },
    ];
  }, [p.admins, roleNames]);
  const table = useLocalTable(p.admins, columns, identity, { key: "fullName", dir: "asc" });
  const { visible, sort } = table;
  const [askingId, setAskingId] = useState<string | null>(null);
  const leaving = p.admins.find(admin => admin.id === askingId && admin.status !== "deactivated");

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="text"
          aria-label="Search admins"
          placeholder="Search admins..."
          value={table.search}
          onChange={e => table.onSearch(e.target.value)}
          className="w-72 rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <TableFilters {...table.filterProps} />
      </div>
      <Table>
        <Thead>
          {columns.map(column => (
            <Th key={column.key} sort={sort} sortKey={column.key}>{column.label}</Th>
          ))}
          <Th>Actions</Th>
        </Thead>
        <Tbody>
          {p.loading ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={7}>
                Loading…
              </Td>
            </Tr>
          ) : visible.length === 0 ? (
            <Tr>
              <Td className="text-center text-ink-muted py-8" colSpan={7}>
                {table.narrowed ? "No matching admins." : "No admin accounts."}
              </Td>
            </Tr>
          ) : (
            visible.map((admin) => (
              <Tr key={admin.id}>
                <Td>
                  <span className="font-medium text-ink">
                    <Person name={admin.fullName || "—"} />
                  </span>
                </Td>
                <Td>{admin.email}</Td>
                <Td>{displayPhone(admin.phone) || "—"}</Td>
                <Td>
                  {adminType(admin)}
                </Td>
                <Td>
                  {admin.isOwner ? (
                    <span className="text-ink-muted">Everything (owner)</span>
                  ) : p.isOwner && p.assignable.length > 0 ? (
                    <select
                      aria-label={`Role for ${admin.fullName || admin.email}`}
                      className="h-[1.875rem] rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary"
                      value={admin.roleId && roleNames.has(admin.roleId) ? admin.roleId : ""}
                      disabled={p.busyRow === admin.id}
                      onChange={(e) => p.changeRole(admin, e.target.value)}
                    >
                      {(!admin.roleId || !roleNames.has(admin.roleId)) && <option value="" disabled>—</option>}
                      {p.roles
                        .filter((r) => r.id === admin.roleId || p.assignable.some((a) => a.id === r.id))
                        .map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                    </select>
                  ) : (
                    <span className="text-ink-muted">
                      {roleNames.get(admin.roleId ?? "") ?? "—"}
                    </span>
                  )}
                </Td>
                <Td>
                  {admin.isOwner ? (
                    <Tag tone="neutral" className="gap-1">
                      <ShieldCheck className="h-3 w-3" /> Owner
                    </Tag>
                  ) : admin.status ? (
                    <Tag tone={STATUS_TONE[admin.status]}>{admin.status}</Tag>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </Td>
                <Td>
                  {p.isOwner && !admin.isOwner && (
                    <div className="flex items-center gap-1.5">
                      {admin.status === "invited" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={p.busyRow === admin.id}
                          onClick={() =>
                            p.rowAction(admin, "/api/resend-admin-invite")
                          }
                        >
                          Resend invite
                        </Button>
                      )}
                      {admin.status === "deactivated" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={p.busyRow === admin.id}
                          onClick={() =>
                            p.rowAction(admin, "/api/reactivate-admin")
                          }
                        >
                          Reactivate
                        </Button>
                      )}
                      <RowMenu>
                        {admin.status !== "deactivated" && (
                          <RowMenuItem
                            disabled={p.busyRow === admin.id}
                            onClick={() => setAskingId(admin.id)}
                          >
                            Deactivate
                          </RowMenuItem>
                        )}
                        <RowMenuItem
                          destructive
                          disabled={p.busyRow === admin.id}
                          onClick={() => p.openDelete(admin)}
                        >
                          Delete
                        </RowMenuItem>
                      </RowMenu>
                    </div>
                  )}
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
      {!p.loading && <TablePager {...table.pager} />}
      <ConfirmModal
        open={leaving !== undefined}
        title={`Deactivate ${leaving?.fullName || "this admin"}?`}
        no="Go back"
        yes="Yes, deactivate"
        onNo={() => setAskingId(null)}
        onYes={() => {
          setAskingId(null);
          if (leaving) p.rowAction(leaving, "/api/deactivate-admin");
        }}
      >
        <p><strong className="text-ink">{leaving?.email}</strong> loses admin access at once.{leaving?.isCoach && " They can still use the coach app unless their coaching is disabled."}</p>
        <p>You can bring it back with Reactivate.</p>
      </ConfirmModal>
    </>
  );
}
