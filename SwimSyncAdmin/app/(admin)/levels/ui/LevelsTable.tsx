import { InfoTip } from "@/components/ui/InfoTip";
import React from "react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { ClippedText } from "@/components/ui/CellDetails";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import type { LevelColumn } from "../types";
import type { LevelsState } from "../domain/useLevels";

const columns = [
  { key: "sort_order", label: "Order" }, { key: "label", label: "Level" },
  { key: "note", label: "Note" }, { key: "skills", label: "Skills" },
  { key: "student_count", label: "Students" },
] satisfies { key: LevelColumn; label: string }[];

export function LevelsTable(p: { l: LevelsState }) {
  const { list } = p.l;
  const { query, sort, pending, error } = list;
  const narrowed = !!query.search.trim() || Object.keys(query.filters).length > 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          aria-label="Search levels"
          placeholder="Search levels..."
          value={query.search}
          onChange={event => list.change({ search: event.target.value })}
          className="rounded-control border border-border-strong bg-surface px-4 py-2.5 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary w-72"
        />
        <TableFilters<LevelColumn>
          columns={columns}
          filters={query.filters}
          loadChoices={list.loadChoices}
          onChange={list.setFilters}
          onClear={list.clearAll}
          narrowed={narrowed}
        />
      </div>
      {p.l.moved && (
        <div role="status" className="mb-3 text-body text-ink-muted">
          Skill list updated. This level is outside the current page.
          <Button variant="ghost" onClick={p.l.dismissMoved}>Dismiss</Button>
        </div>
      )}
      {error !== null ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load levels. <Button variant="ghost" onClick={list.reload}>Retry</Button>
        </div>
      ) : pending ? (
        <p className="text-body text-ink-muted">Loading…</p>
      ) : !p.l.levels.length && narrowed ? (
        <p className="text-body text-ink-muted">No matching levels.</p>
      ) : p.l.levels.length === 0 ? (
        <div className="rounded-control border border-border bg-surface p-8 text-center">
          <p className="font-medium text-ink">No levels yet</p>
          <p className="mt-1 text-body text-ink-muted">
            Add the rungs you actually use — &ldquo;Seahorse&rdquo;,
            &ldquo;SwimSafer Level 1&rdquo;, whatever your business calls them.
            Until then a child&rsquo;s class name is the only signal of their level.
          </p>
        </div>
      ) : (
        <Table>
          <Thead>
            {columns.map(column => (
              <Th key={column.key} sort={sort} sortKey={column.key}>{column.label}</Th>
            ))}
            <Th>Actions</Th>
          </Thead>
          <Tbody>
            {p.l.visible.map((l) => (
              <React.Fragment key={l.id}>
                <Tr>
                  <Td>{l.sort_order}</Td>
                  <Td className="font-medium text-ink">
                    {l.label}
                  </Td>
                  <Td>
                    <ClippedText text={l.note} max={48} about={`note for ${l.label}`} />
                  </Td>
                  <Td>
                    <button
                      onClick={() =>
                        p.l.setExpanded(p.l.expanded === l.id ? null : l.id)
                      }
                      className="text-body font-medium text-primary hover:underline"
                    >
                      {l.skills.length === 0
                        ? "Add skills"
                        : `${l.skills.length} skill${
                            l.skills.length === 1 ? "" : "s"
                          }`}
                      {p.l.expanded === l.id ? " \u25be" : " \u25b8"}
                    </button>
                  </Td>
                  <Td>
                    <span
                      title={
                        l.inactive_count > 0
                          ? `${l.student_count} active. ${l.inactive_count} former student${
                              l.inactive_count === 1 ? "" : "s"
                            } still on this level.`
                          : undefined
                      }
                    >
                      {l.student_count}
                    </span>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => p.l.openEdit(l)}>
                        Edit
                      </Button>
                      <RowMenu>
                        <RowMenuItem destructive onClick={() => { p.l.setRemoveError(null); p.l.setRemoving(l); }}>
                          Remove
                        </RowMenuItem>
                      </RowMenu>
                    </div>
                  </Td>
                </Tr>

                {p.l.expanded === l.id && (
                  <Tr>
                    <Td colSpan={6} className="bg-ground">
                      <div className="py-2">
                        <p className="mb-2 font-medium">Skills<InfoTip about="skills" text="List skills in teaching order. Coaches and parents can see them." /></p>

                        {l.skills.length === 0 ? (
                          <p className="mb-3 text-body text-ink-muted">
                            No skills listed yet.
                          </p>
                        ) : (
                          <ol className="mb-3 space-y-1">
                            {l.skills.map((sk, i) => (
                              <li
                                key={sk.id}
                                className="flex items-center gap-2 text-body text-ink"
                              >
                                <span className="w-5 text-right text-ink-muted">
                                  {i + 1}.
                                </span>
                                <span className="flex-1">{sk.label}</span>
                                <button
                                  onClick={() => p.l.moveSkill(l, i, -1)}
                                  disabled={i === 0 || p.l.skillBusy}
                                  className="px-1 text-ink-muted hover:text-ink-secondary disabled:opacity-30"
                                  aria-label="Move up"
                                >
                                  &uarr;
                                </button>
                                <button
                                  onClick={() => p.l.moveSkill(l, i, 1)}
                                  disabled={i === l.skills.length - 1 || p.l.skillBusy}
                                  className="px-1 text-ink-muted hover:text-ink-secondary disabled:opacity-30"
                                  aria-label="Move down"
                                >
                                  &darr;
                                </button>
                                <button
                                  onClick={() => p.l.removeSkill(sk)}
                                  disabled={p.l.skillBusy}
                                  className="px-1 text-ink-muted hover:text-status-danger-text disabled:opacity-30"
                                  aria-label="Remove skill"
                                >
                                  &times;
                                </button>
                              </li>
                            ))}
                          </ol>
                        )}

                        <div className="flex gap-2">
                          <input
                            value={p.l.newSkill}
                            onChange={(e) => p.l.setNewSkill(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") p.l.addSkill(l);
                            }}
                            placeholder="Aeroplane Kick"
                            className="flex-1 rounded-control border border-border-strong px-3 py-1.5 text-body"
                          />
                          <Button
                            onClick={() => p.l.addSkill(l)}
                            disabled={p.l.skillBusy || !p.l.newSkill.trim()}
                          >
                            Add skill
                          </Button>
                        </div>
                        {p.l.skillError && (
                          <p className="mt-2 text-body text-status-danger-text">{p.l.skillError}</p>
                        )}
                      </div>
                    </Td>
                  </Tr>
                )}
              </React.Fragment>
            ))}
          </Tbody>
        </Table>
      )}
      {error === null && (
        <TablePager offset={query.offset} limit={query.limit} total={list.total}
          pending={pending} disabled={pending} onOffset={list.setOffset} />
      )}
    </>
  );
}
