import { useState } from "react";
import { Columns3, ChevronDown } from "lucide-react";
import { Button } from "@/components/Button";
import { useAnchoredPanel } from "@/components/ui/useAnchoredPanel";
import { defaults, labels, paymentColumns, type useColumns } from "../domain/useColumns";

export function ColumnPicker({ columns: c }: { columns: ReturnType<typeof useColumns> }) {
  const panel = useAnchoredPanel("right");
  const [draft, change] = useState(c.hidden);
  return (
    <div className="flex items-center gap-2 text-body">
      {c.error && !panel.open && <span role="alert">{c.error}</span>}
      <button
        type="button"
        ref={panel.trigger}
        disabled={c.pending}
        aria-expanded={panel.open}
        onClick={() => {
          change(c.hidden);
          panel.toggle();
        }}
        className="flex items-center gap-2 rounded-control border border-border-strong bg-surface px-3 py-2 text-label font-semibold"
      >
        <Columns3 size={14} /> Columns <ChevronDown size={13} />
      </button>
      {panel.open && (
        <div
          ref={panel.panel}
          style={panel.pos!}
          className="fixed z-40 max-h-[85vh] w-80 max-w-[95vw] overflow-auto rounded-card border border-border bg-surface p-4 shadow-float"
        >
          <div className="mb-4 flex justify-between">
            <strong>Visible columns</strong>
            <button onClick={() => change(defaults)} className="text-primary">
              Reset to default
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {Object.entries({ student: "Student", ...labels, actions: "Actions" }).map(([id, label]) =>
              !c.packages && paymentColumns.includes(id) ? null : (
                <label key={id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={!draft.includes(id)}
                    disabled={c.pending || id === "student" || id === "actions"}
                    onChange={() =>
                      change(draft.includes(id) ? draft.filter((x) => x !== id) : [...draft, id])
                    }
                  />
                  {label}
                </label>
              ),
            )}
          </div>
          {c.error && (
            <p role="alert" className="mt-2 text-status-danger-text">
              {c.error}
            </p>
          )}
          <Button
            size="sm"
            className="mt-4"
            disabled={c.pending}
            onClick={async () => {
              if (await c.save(draft)) {
                panel.close();
                panel.trigger.current?.focus();
              }
            }}
          >
            Done
          </Button>
        </div>
      )}
    </div>
  );
}
