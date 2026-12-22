"use client";


import { Th } from "./Table";
import { TableFilters } from "./TableFilters";
import { TablePager } from "./TablePager";
import { useLocalTable, type LocalColumn } from "./useLocalTable";
import { Tag } from "@/components/ui/Tag";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { cycleGrade } from "@/lib/skillProgress";
import {
  groupRosterByLevel,
  canPromote,
  nextLevel,
  dedupeStroke,
  optimisticGradedAt,
  type GradeLevel,
  type GradeWrites,
  type Level,
  type LevelGroup,
  type RosterStudent,
  type StudentRow,
  type StrokeCell,
} from "@/lib/assessment";
import { toSgDate, formatSgDate } from "@/lib/lessonDates";

const STROKE_IDLE_MS = 350;
const LATE_SAVE_FAILED =
  "The last grades you painted could not be saved. Open the grid again and repaint them.";

type Props = {
  tenantId: string;
  roster: RosterStudent[];
  levels: Level[];
  scale: GradeLevel[];
  since: string;
  onReload: (outcome: string, promotedTo?: string) => void | Promise<void>;
  compact?: boolean;
  writes: GradeWrites;
};

export function AssessmentGrid({
  tenantId,
  roster,
  levels,
  scale,
  since,
  onReload,
  compact = false,
  writes,
}: Props) {
  const [grades, setGrades] = useState<Record<string, Record<string, string>>>({});
  const [armed, setArmed] = useState<GradeLevel | null>(null);
  const [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const stroke = useRef<StrokeCell[]>([]);
  const strokeSnapshot = useRef<Record<string, Record<string, string>> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writtenThisSession = useRef<Set<string>>(new Set());
  const latestWrites = useRef(writes);
  latestWrites.current = writes;

  useEffect(() => {
    const seeded: Record<string, Record<string, string>> = {};
    for (const s of roster) {
      seeded[s.id] = Object.fromEntries(
        s.progress.map((p) => [p.skill_id, p.grade_level_id])
      );
    }
    setGrades(seeded);
    writtenThisSession.current = new Set();
  }, [roster]);

  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setArmed(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      const unsaved = dedupeStroke(stroke.current);
      stroke.current = [];
      if (unsaved.length === 0) return;
      void (async () => {
        const { error: err } = await latestWrites.current.upsertGrades(unsaved);
        if (err) window.alert(LATE_SAVE_FAILED);
      })();
    };
  }, []);

  const flushStroke = useCallback(async () => {
    const cells = dedupeStroke(stroke.current);
    const snapshot = strokeSnapshot.current;
    stroke.current = [];
    strokeSnapshot.current = null;
    if (cells.length === 0) return;

    setQueued(false);
    setBusy(true);
    const { error: err } = await writes.upsertGrades(cells);
    setBusy(false);

    if (err) {
      if (snapshot) setGrades(snapshot);
      setError(
        "That batch of grades could not be saved, so none of them were. The grid has been reloaded from the server."
      );
      await onReload("Could not save the painted grades.");
    }
  }, [onReload]);

  function queueStroke(next: StrokeCell, snapshot: Record<string, Record<string, string>>) {
    if (stroke.current.length === 0) strokeSnapshot.current = snapshot;
    setQueued(true);
    stroke.current.push(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushStroke(), STROKE_IDLE_MS);
  }

  async function writeOne(cell: StrokeCell | null, studentId: string, skillId: string,
                          snapshot: Record<string, Record<string, string>>) {
    setBusy(true);
    const { error: err } = cell
      ? await writes.upsertGrades([cell])
      : await writes.clearGrade(studentId, skillId);
    setBusy(false);

    if (err) {
      setGrades(snapshot);
      setError("Could not save that grade. The grid has been reloaded.");
      await onReload("Could not save that grade.");
    }
  }

  function applyLocal(studentId: string, skillId: string, gradeId: string | null) {
    if (gradeId) writtenThisSession.current.add(`${studentId}:${skillId}`);
    else writtenThisSession.current.delete(`${studentId}:${skillId}`);
    setGrades((g) => {
      const forStudent = { ...(g[studentId] ?? {}) };
      if (gradeId) forStudent[skillId] = gradeId;
      else delete forStudent[skillId];
      return { ...g, [studentId]: forStudent };
    });
  }

  function onCellClick(studentId: string, skillId: string) {
    setError(null);
    const snapshot = grades;

    if (armed) {
      applyLocal(studentId, skillId, armed.id);
      queueStroke(
        { student_id: studentId, skill_id: skillId, tenant_id: tenantId, grade_level_id: armed.id },
        snapshot
      );
      return;
    }

    const currentId = grades[studentId]?.[skillId] ?? null;
    const current = currentId ? scale.find((g) => g.id === currentId) ?? null : null;
    const next = cycleGrade(current, scale);
    applyLocal(studentId, skillId, next?.id ?? null);
    void writeOne(
      next
        ? { student_id: studentId, skill_id: skillId, tenant_id: tenantId, grade_level_id: next.id }
        : null,
      studentId,
      skillId,
      snapshot
    );
  }

  function onPaintRow(row: StudentRow) {
    if (!armed) return;
    setError(null);
    const snapshot = grades;
    for (const cell of row.cells) {
      applyLocal(row.student.id, cell.skill.id, armed.id);
      queueStroke(
        {
          student_id: row.student.id,
          skill_id: cell.skill.id,
          tenant_id: tenantId,
          grade_level_id: armed.id,
        },
        snapshot
      );
    }
  }

  async function onPromote(row: StudentRow, to: Level) {
    if (!row.student.level_id) return;
    setPromoting(row.student.id);
    setError(null);
    const { error: err } = await writes.promoteStudent(row.student.id, to.id, row.student.level_id);
    if (err) {
      setPromoting(null);
      setError(`Could not move ${row.student.full_name} up: ${err.message}`);
      return;
    }
    setFlash(`${row.student.full_name} moved up to ${to.label}.`);
    await onReload("Promotion saved.", to.id);
    setPromoting(null);
  }

  const optimisticRoster: RosterStudent[] = roster.map((s) => {
    const byId = new Map(s.progress.map((p) => [p.skill_id, p]));
    const current = grades[s.id] ?? {};
    const progress = Object.entries(current).map(([skill_id, grade_level_id]) => {
      const existing = byId.get(skill_id);
      return {
        skill_id,
        grade_level_id,
        graded_at: optimisticGradedAt(
          existing,
          grade_level_id,
          writtenThisSession.current.has(`${s.id}:${skill_id}`),
          new Date().toISOString()
        ),
      };
    });
    return { ...s, progress };
  });

  const saved = groupRosterByLevel(roster, levels, scale, since);
  const groups = groupRosterByLevel(optimisticRoster, levels, scale, since);

  return (
    <div>
      {!compact && scale.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface p-3">
          <span className="text-label font-semibold text-ink-secondary">Paint:</span>
          {scale.map((g) => (
            <button
              key={g.id}
              onClick={() => setArmed(armed?.id === g.id ? null : g)}
              className={
                "rounded-control border px-3 py-1.5 text-label font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
                (armed?.id === g.id
                  ? "border-ink bg-selected text-ink"
                  : "border-border-strong bg-surface text-ink-secondary hover:bg-ground")
              }
            >
              {g.label}
            </button>
          ))}
          {armed ? (
            <button
              onClick={() => setArmed(null)}
              className="rounded-control border border-border-strong bg-surface px-3 py-1.5 text-label font-semibold text-ink-secondary hover:bg-ground"
            >
              Done painting (Esc)
            </button>
          ) : null}
          <span className="ml-auto text-label text-ink-muted">
            {armed
              ? `Click a cell to mark it ${armed.label}.`
              : "Click a cell to cycle its grade, or pick a grade to paint."}
          </span>
        </div>
      ) : null}

      {armed ? (
        <div className="mb-3 rounded-card border border-status-info-border bg-status-info-bg px-3 py-2 text-body text-status-info-text">
          Painting <span className="font-semibold">{armed.label}</span> — every cell
          you click is marked {armed.label}. Press Esc to stop.
        </div>
      ) : null}

      {error ? (
        <div className="mb-3 rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body text-status-danger-text">
          {error}
        </div>
      ) : null}

      {flash ? (
        <div className="mb-3 flex items-center justify-between rounded-card border border-status-success-border bg-status-success-bg px-3 py-2 text-body text-status-success-text">
          <span>{flash}</span>
          <button onClick={() => setFlash(null)} className="text-label font-semibold">
            Dismiss
          </button>
        </div>
      ) : null}

      {groups.length === 0 ? (
        <p className="rounded-card border border-border bg-surface p-6 text-center text-body text-ink-muted">
          No children on this roster.
        </p>
      ) : null}

      <div className="space-y-6">
        {groups.map((group, index) => {
          const up = group.level ? nextLevel(levels, group.level.id) : null;
          return (
            <AssessmentTable key={JSON.stringify([group.level?.id, group.rows[0].cells.map(c => c.skill.id)])}
              group={group} saved={saved[index]} compact={compact}>
              {(row, name) => (
                <tr key={row.student.id} className="border-b border-border">
                  <td
                    title={name}
                    className="max-w-[8rem] truncate bg-surface px-4 py-2 font-medium text-ink sm:max-w-none sm:sticky sm:left-0 sm:z-10"
                  >
                    {name}
                  </td>

                  {row.noSkills ? (
                    <td className="px-2 py-2 text-ink-secondary">
                      {group.level
                        ? "This level has no skills yet — add them on the Levels and grades page."
                        : "Set a level on the Students page before assessing."}
                    </td>
                  ) : (
                    row.cells.map((cell) => (
                      <td key={cell.skill.id} className="px-2 py-2">
                        <button
                          onClick={() =>
                            onCellClick(row.student.id, cell.skill.id)
                          }
                          disabled={busy || promoting !== null || (queued && !armed)}
                          title={
                            cell.gradedAt
                              ? `Last graded ${formatSgDate(
                                  toSgDate(cell.gradedAt),
                                  {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  }
                                )}`
                              : "Not yet graded"
                          }
                          className={
                            "min-w-[5.5rem] rounded-control px-3 py-1.5 text-label font-semibold transition disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
                            (!cell.grade
                              ? "bg-status-neutral-bg text-ink-muted hover:bg-selected"
                              : !cell.fresh
                              ?
                                "bg-ground text-ink-muted ring-1 ring-inset ring-border hover:bg-selected"
                              : cell.done
                              ? "bg-status-success-bg text-status-success-text ring-1 ring-inset ring-status-success-border"
                              : "bg-status-info-bg text-status-info-text ring-1 ring-inset ring-status-info-border")
                          }
                        >
                          {cell.grade ? cell.grade.label : "—"}
                          {cell.grade && !cell.fresh && cell.gradedAt ? (
                            <span className="ml-1 font-normal">
                              ·{" "}
                              {formatSgDate(toSgDate(cell.gradedAt), {
                                day: "numeric",
                                month: "short",
                              })}
                            </span>
                          ) : null}
                        </button>
                      </td>
                    ))
                  )}

                  <td className="whitespace-nowrap px-4 py-2">
                    {row.noSkills ? (
                      <Tag tone="neutral">
                        Needs a level
                      </Tag>
                    ) : row.assessedThisRound ? (
                      <Tag tone="success">
                        {row.freshCount}/{row.total} ✓
                      </Tag>
                    ) : (
                      <Tag tone="warning">
                        {row.freshCount}/{row.total}
                      </Tag>
                    )}

                    {row.promotedThisRound && row.freshCount === 0 ? (
                      <Tag tone="info" className="ml-2">
                        Promoted this round
                      </Tag>
                    ) : null}

                    {armed && !row.noSkills ? (
                      <button
                        onClick={() => onPaintRow(row)}
                        disabled={busy || promoting !== null || (queued && !armed)}
                        className="ml-2 rounded-card border border-status-info-border bg-status-info-bg px-2 py-0.5 text-label font-semibold text-primary hover:bg-status-info-bg disabled:opacity-50"
                      >
                        All {armed.label}
                      </button>
                    ) : null}

                    {up && canPromote(row) ? (
                      <button
                        onClick={() => void onPromote(row, up)}
                        disabled={busy || queued || promoting !== null}
                        className="ml-2 rounded-card border border-status-success-border bg-status-success-bg px-2 py-0.5 text-label font-semibold text-status-success-text hover:bg-status-success-bg disabled:opacity-50"
                      >
                        {promoting === row.student.id
                          ? "Moving…"
                          : `Move up to ${up.label} →`}
                      </button>
                    ) : null}
                  </td>
                </tr>
              )}
            </AssessmentTable>
          );
        })}
      </div>
    </div>
  );
}

function AssessmentTable({ group, saved, compact, children }: {
  group: LevelGroup;
  saved: LevelGroup;
  compact: boolean;
  children: (row: StudentRow, name: string) => React.ReactNode;
}) {
  const label = group.level?.label ?? "No level set";
  const cells = saved.rows[0].cells;
  const repeated = new Set(saved.rows.filter((row, index, rows) =>
    rows[index - 1]?.student.full_name === row.student.full_name ||
    rows[index + 1]?.student.full_name === row.student.full_name
  ).map(row => row.student.full_name));
  const name = ({ student }: StudentRow) => repeated.has(student.full_name)
    ? student.full_name + " · " + student.id : student.full_name;
  const columns: LocalColumn<StudentRow, string>[] = [
    { key: "child", label: "Child", text: name, value: row => row.student.id, sort: row => row.student.full_name },
    ...cells.map(({ skill }, index): LocalColumn<StudentRow, string> => ({
      key: skill.id,
      label: skill.label,
      text: row => row.cells[index].grade?.label ?? null,
      value: row => row.cells[index].grade?.id ?? null,
      sort: row => row.cells[index].grade?.rank ?? null,
    })),
    { key: "round", label: "This round",
      text: row => row.noSkills ? "Needs a level" :
        row.freshCount + "/" + row.total + (row.promotedThisRound && !row.freshCount ? " · Promoted this round" : ""),
      sort: row => row.noSkills ? null : row.freshCount },
  ];
  const table = useLocalTable(saved.rows, columns, row => row.student.id, { key: "child", dir: "asc" });
  const current = new Map(group.rows.map(row => [row.student.id, row]));
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="border-b border-border bg-ground px-4 py-2.5">
        <h3 className="text-body font-semibold text-ink">{label}</h3>
        <p className="text-label text-ink-muted">
          {table.narrowed ? table.total + " of " : ""}{group.rows.length} {group.rows.length === 1 ? "child" : "children"}
          {group.level ? " · " + cells.length + " skills" : ""}
        </p>
        {!compact && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input aria-label={"Search " + label} placeholder="Search children or grades" value={table.search}
              className="h-9 rounded-control border border-border-strong bg-surface px-3 text-body"
              onChange={event => table.onSearch(event.target.value)} />
            <TableFilters {...table.filterProps} />
            <span className="text-label text-ink-muted">Search, filters and order use grades from when the grid opened.</span>
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-body">
          <thead>
            <tr className="border-b border-border text-left">
              {columns.map((column, i) => (
                <React.Fragment key={column.key}>
                {i === 1 && !cells.length && <th className="px-2">Guidance</th>}
                <Th key={column.key} sort={compact ? undefined : table.sort} sortKey={column.key}
                  className={i ? "px-2 py-2" : "bg-surface sm:sticky sm:left-0 sm:z-10"}>
                  {column.label}
                </Th>
                </React.Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.visible.map(row => children(current.get(row.student.id)!, name(row)))}
            {!table.total && <tr><td colSpan={columns.length + (cells.length ? 0 : 1)} className="p-4">No matching children.</td></tr>}
          </tbody>
        </table>
      </div>
      <TablePager {...table.pager} />
    </div>
  );
}
