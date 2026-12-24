import { ClassName } from "@/components/ui/ClassName";
import { EmptyState } from "@/components/ui/EmptyState";
import { Meter } from "@/components/ui/Meter";
import { Person } from "@/components/ui/Person";
import { InfoTip } from "@/components/ui/InfoTip";
import type { StudentQuery } from "../domain/studentTableContract";
import { Tag } from "@/components/ui/Tag";
import { MoreHorizontal } from "lucide-react";
import { FirstOfMany } from "@/components/ui/CellDetails";
import { ageFromDob, formatSgStamp } from "@/lib/lessonDates";
import { Table, Thead, Th, Tbody, Tr, Td, controlledTableSort } from "@/components/Table";
import { StatusBadge } from "@/components/StatusBadge";
import { PAYMENT_TAG_LABEL, isPaymentTag } from "@/lib/paymentTag";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { hasNoEndDate, NO_END_DATE } from "@/lib/packageCoverage";
import { classTime, isUnclaimed, statusLabel } from "../domain/studentRows";
import type { ClassColourOf } from "../domain/useClassColours";
import type { StudentRow } from "../types";
import { LevelSelect } from "./LevelSelect";

export type StudentTableProps = {
  students: StudentRow[];
  serverSort: StudentQuery["sort"];
  onSort: (sort: StudentQuery["sort"]) => void;
  hidden?: string[];
  codes?: Map<string, string[]> | null;
  postalError?: boolean;
  readOnly?: boolean;
  packageLoading?: boolean;
  packageError?: boolean;
  loading: boolean;
  levels: { id: string; label: string }[];
  savingLevelFor: string | null;
  onSetLevel: (s: StudentRow, levelId: string | null) => void;
  covMap: Map<string, StudentCoverage>;
  lessonsBought?: Map<string, number | null>;
  classColour?: ClassColourOf;
  nothingYet?: boolean;
  firstAction?: React.ReactNode;
  busyId: string | null;
  onActions: (s: StudentRow) => void;
  statusFilter: string;
};

export function StudentTable(p: StudentTableProps) {
  const show = (id: string) => !(p.hidden ?? ["postal"]).includes(id);
  const packageMessage = p.packageLoading ? "Loading…" : p.packageError ? "Unavailable" : null;
  const sort = controlledTableSort<StudentRow, StudentQuery["sort"]["key"]>(p.serverSort, p.onSort);
  const visible = sort.apply(p.students);

  return (
    <>
      {show("level") && p.levels.length === 0 && !p.loading && !p.readOnly && (
        <p className="mb-2 text-body text-ink-muted">No levels defined. Add them on the Levels and grades page.</p>
      )}
    {p.nothingYet ? (
      <EmptyState title="No students found." action={p.firstAction} />
    ) : (
    <Table className="isolate [&_td]:px-3 [&_th]:px-3">
      <Thead>
        <Th className="sticky left-0 z-10 border-r border-border bg-ground" sort={sort} sortKey="full_name">
          Student
        </Th>
        {show("age") && (
          <Th sort={sort} sortKey="age">
            Age
          </Th>
        )}
        {show("gender") && (
          <Th sort={sort} sortKey="gender">
            Gender
          </Th>
        )}
        {show("dob") && (
          <Th sort={sort} sortKey="date_of_birth">
            DOB
          </Th>
        )}
        {show("level") && (
          <Th sort={sort} sortKey="level_label">
            Level
          </Th>
        )}
        {show("parent") && (
          <Th sort={sort} sortKey="parent_name">
            Parent
          </Th>
        )}
        {show("postal") && <Th>Postal code</Th>}
        {show("payment_tag") && (
          <Th sort={sort} sortKey="payment_tag">
            Payment tag
          </Th>
        )}
        {show("package") && <Th>Package</Th>}
        {show("left") && <Th>Left</Th>}
        {show("expires") && <Th>Expires</Th>}
        {show("status") && (
          <Th sort={sort} sortKey="status">
            Status
          </Th>
        )}
        {show("class") && (
          <Th sort={sort} sortKey="class_sort_key">
            Class
          </Th>
        )}
        {show("coach") && (
          <Th sort={sort} sortKey="coach_name">
            Coach
          </Th>
        )}
        <Th className="sticky right-0 z-10 border-l border-border bg-ground">Actions</Th>
      </Thead>
      <Tbody>
        {p.loading ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={15 - (p.hidden ?? ["postal"]).length}>
              Loading…
            </Td>
          </Tr>
        ) : visible.length === 0 ? (
          <Tr>
            <Td className="text-center text-ink-muted py-8" colSpan={15 - (p.hidden ?? ["postal"]).length}>
              No students found.
              {p.statusFilter !== "All" && ` Showing ${p.statusFilter} only — try All.`}
            </Td>
          </Tr>
        ) : (
          visible.map((s) => (
            <Tr key={s.id}>
              <Td className="sticky left-0 z-10 border-r border-border bg-surface font-medium text-ink">
                <button
                  className="max-w-32 min-[600px]:max-w-60 max-[599px]:[&_[data-initials]]:hidden truncate align-middle hover:underline"
                  title={s.full_name}
                  onClick={() => p.onActions(s)}
                  disabled={p.busyId === s.id}
                >
                  <Person name={s.full_name} />
                </button>
                {!!s.missedInARow && <Tag tone="warning" className="mt-1 block w-fit">Missed {s.missedInARow} in a row</Tag>}
              </Td>
              {show("age") && <Td>{ageFromDob(s.date_of_birth) ?? "—"}</Td>}
              {show("gender") && <Td className="capitalize">{s.gender ?? "—"}</Td>}
              {show("dob") && (
                <Td>
                  {s.date_of_birth
                    ? formatSgStamp(s.date_of_birth, { day: "numeric", month: "short", year: "numeric" })
                    : "—"}
                </Td>
              )}
              {show("level") && (
                <Td>
                  {p.readOnly ? (
                    (s.level_label ?? "—")
                  ) : (
                    <LevelSelect
                      student={s}
                      levels={p.levels}
                      saving={p.savingLevelFor !== null}
                      onChange={(levelId) => p.onSetLevel(s, levelId)}
                    />
                  )}
                </Td>
              )}
              {show("parent") && (
                <Td>
                  {isUnclaimed(s) ? (
                    <>
                      <Tag tone="warning">No parent account</Tag>
                      <InfoTip about={`the missing parent account for ${s.full_name}`} text="A coach added this child before registration. A parent account is needed to invoice their lessons." />
                    </>
                  ) : (
                    s.parent_name
                  )}
                </Td>
              )}
              {show("postal") && (
                <Td>
                  {p.postalError ? (
                    "Unavailable"
                  ) : !p.codes ? (
                    "Loading…"
                  ) : (
                    <FirstOfMany about={"postal codes for " + s.full_name} items={p.codes.get(s.id) ?? []} />
                  )}
                </Td>
              )}
              {show("payment_tag") && (
                <Td>
                  {packageMessage ?? (isPaymentTag(s.paymentTag) ? PAYMENT_TAG_LABEL[s.paymentTag] : "Unavailable")}
                </Td>
              )}
              {(() => {
                const cov = p.covMap.get(s.id);
                const adHoc = !cov || cov.coverage === "ad_hoc";
                const amber = cov?.low ? "text-status-warning-text font-medium" : "text-ink-secondary";
                return (
                  <>
                    {show("package") && (
                      <Td className={adHoc ? undefined : amber}>
                        {packageMessage ? packageMessage : adHoc ? "Ad-hoc" : (cov?.packageName ?? "Package")}
                      </Td>
                    )}
                    {show("left") && (
                      <Td className={adHoc ? undefined : amber}>
                        {packageMessage
                          ? packageMessage
                          : adHoc || cov?.lessonsRemaining == null
                            ? "—"
                            : <Meter value={cov.lessonsRemaining} max={p.lessonsBought?.get(s.id) ?? null} label={<>{cov.lessonsRemaining}<span className="sr-only"> left</span></>} />}
                        {!packageMessage && !adHoc && cov?.low && <Tag tone="warning" className="ml-1.5">Low</Tag>}
                      </Td>
                    )}
                    {show("expires") && (
                      <Td>
                        {packageMessage
                          ? packageMessage
                          : cov && hasNoEndDate(cov)
                            ? NO_END_DATE
                          : adHoc || !cov?.expiresOn
                            ? "—"
                            : formatSgStamp(cov.expiresOn, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                      </Td>
                    )}
                  </>
                );
              })()}
              {show("status") && (
                <Td>
                  {statusLabel(s) === "Assigned" ? (
                    <span className="text-ink-secondary">Assigned</span>
                  ) : (
                    <StatusBadge status={statusLabel(s)} />
                  )}
                </Td>
              )}
              {show("class") && (
                <Td>
                  <FirstOfMany
                    about={`classes for ${s.full_name}`}
                    items={s.classes.map((c) => (
                      <span key={c.id} title={`${c.title}${c.coach_name ? ` · ${c.coach_name}` : ""}`}>
                        <ClassName title={classTime(c)} colour={p.classColour?.(c.id)} />
                      </span>
                    ))}
                  />
                </Td>
              )}
              {show("coach") && (
                <Td>{[...new Set(s.classes.map((c) => c.coach_name).filter(Boolean))].join(", ") || "—"}</Td>
              )}
              <Td className="sticky right-0 z-10 border-l border-border bg-surface">
                <button
                  type="button"
                  aria-label="Actions"
                  title={`Actions for ${s.full_name}`}
                  onClick={() => p.onActions(s)}
                  disabled={p.busyId === s.id}
                  className="inline-flex h-[1.875rem] w-[1.875rem] items-center justify-center rounded-control border border-border-strong bg-surface text-ink-secondary hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:text-ink-muted"
                >
                  <MoreHorizontal aria-hidden className="h-4 w-4" />
                </button>
              </Td>
            </Tr>
          ))
        )}
      </Tbody>
    </Table>
    )}
    </>
  );
}
