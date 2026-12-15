
import type { StudentRow } from "../types";

export function LevelSelect(p: {
  student: StudentRow;
  levels: { id: string; label: string }[];
  saving: boolean;
  onChange: (levelId: string | null) => void;
}) {
  if (p.levels.length === 0) {
    return (
      <span className="text-ink-muted" title="No levels defined — add them on the Levels page">
        —
      </span>
    );
  }
  return (
    <select
      value={p.student.level_id ?? ""}
      onChange={(e) => p.onChange(e.target.value || null)}
      disabled={p.levels.length === 0 || p.saving}
      className="h-[1.875rem] rounded-control border border-border-strong bg-surface px-2 text-body text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary disabled:bg-status-neutral-bg disabled:text-ink-muted"
    >
      <option value="">{p.levels.length === 0 ? "No levels defined" : "—"}</option>
      {p.levels.map((l) => (
        <option key={l.id} value={l.id}>
          {l.label}
        </option>
      ))}
    </select>
  );
}
