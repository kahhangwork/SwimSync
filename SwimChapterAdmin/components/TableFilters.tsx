"use client";

import { useEffect, useId, useState } from "react";
import { ListFilter, X } from "lucide-react";
import type { TableChoice } from "@/lib/tableQuery";
import { Button } from "./ui/Button";
import { useAnchoredPanel } from "./ui/useAnchoredPanel";

type Values = TableChoice["value"][];
type Filters<C extends string> = Partial<Record<C, Values>>;
type Props<C extends string> = {
  columns: readonly { key: C; label: string }[];
  filters: Filters<C>;
  loadChoices: (column: C) => Promise<TableChoice[]>;
  onChange: (filters: Filters<C>) => void;
  onClear: () => void;
  narrowed: boolean;
};

const field = "mt-1 block h-9 w-full rounded-control border border-border-strong bg-surface px-2 text-body font-normal text-ink focus:ring-2 focus:ring-primary";

export function TableFilters<C extends string>({
  columns, filters, loadChoices, onChange, onClear, narrowed,
}: Props<C>) {
  const { pos, open, trigger, panel, close, toggle } = useAnchoredPanel("left");
  const id = useId();
  const [draft, setDraft] = useState(filters);
  const [selected, setSelected] = useState<C>();
  const column = columns.find(({ key }) => key === selected) ?? columns[0];
  const active = columns.filter(({ key }) => filters[key]?.length);

  function dismiss() {
    close();
    trigger.current?.focus();
  }

  function update(key: C, values: Values) {
    const next = { ...filters };
    if (values.length) next[key] = values;
    else delete next[key];
    dismiss();
    onChange(next);
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        disabled={!column}
        onClick={() => { setDraft(filters); toggle(); }}
        className="inline-flex h-9 items-center gap-1.5 rounded-control border border-border-strong bg-surface px-3 text-body font-semibold text-ink hover:bg-ground focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ListFilter aria-hidden className="size-4" /> Filters
      </button>
      {pos && column && (
        <div
          ref={panel}
          style={pos}
          id={id}
          role="dialog"
          aria-label="Filters"
          className="fixed z-50 flex h-[27rem] max-h-[calc(100dvh-8px)] w-80 max-w-[calc(100vw-8px)] flex-col gap-3 overflow-y-auto rounded-card border border-border bg-surface p-4 text-label font-medium text-ink-secondary shadow-float"
        >
          <div className="flex items-center justify-between">
            <span className="text-body font-semibold text-ink">Filters</span>
            <button type="button" aria-label="Close" onClick={dismiss} className="rounded-control p-1.5 hover:bg-selected">
              <X className="size-4" />
            </button>
          </div>
          <label>
            Filter column
            <select autoFocus className={field} value={column.key} onChange={event => setSelected(event.target.value as C)}>
              {columns.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <ChoiceEditor
            key={column.key}
            column={column.key}
            draft={draft[column.key] ?? []}
            setDraft={values => {
              const next = { ...draft };
              if (values.length) next[column.key] = values;
              else delete next[column.key];
              setDraft(next);
            }}
            loadChoices={loadChoices}
            apply={() => { dismiss(); onChange(draft); }}
          />
        </div>
      )}
      {active.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-label={`Remove ${label} filter`}
          onClick={() => update(key, [])}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-primary bg-surface px-2 text-body font-medium text-primary hover:bg-ground"
        >
          {label} ({filters[key]?.length}) <X aria-hidden className="size-4" />
        </button>
      ))}
      {(narrowed || active.length > 0) && (
        <Button variant="link" onClick={() => { dismiss(); onClear(); }}>Clear all</Button>
      )}
    </>
  );
}

function ChoiceEditor<C extends string>({ column, draft, setDraft, loadChoices, apply }: {
  column: C;
  draft: Values;
  setDraft: (values: Values) => void;
  loadChoices: Props<C>["loadChoices"];
  apply: () => void;
}) {
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    loader: typeof loadChoices;
    attempt: number;
    choices: TableChoice[] | null;
  }>();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      let choices;
      try {
        choices = await loadChoices(column);
      } catch {
        choices = null;
      }
      if (!cancelled) setResult({ loader: loadChoices, attempt, choices });
    }
    void load();
    return () => { cancelled = true; };
  }, [column, loadChoices, attempt]);

  const choices = result?.loader === loadChoices && result.attempt === attempt ? result.choices : undefined;
  const query = search.trim().toLowerCase();
  const visible = choices?.filter(({ label }) => label.toLowerCase().includes(query));
  const selected = new Set(draft);

  return (
    <>
      <label>
        Search choices
        <input type="search" className={field} value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <div className="min-h-16 flex-1 overflow-y-auto text-body font-normal text-ink">
        {choices === undefined && <p role="status">Loading choices…</p>}
        {choices === null && (
          <div role="alert">
            Could not load choices. <Button variant="link" onClick={() => setAttempt(n => n + 1)}>Retry</Button>
          </div>
        )}
        {visible?.length === 0 && <p role="status">No matching choices</p>}
        {visible?.map(({ value, label }) => (
          <label key={JSON.stringify(value)} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-control px-2 hover:bg-ground">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={selected.has(value)}
              onChange={event => setDraft(event.target.checked ? [...draft, value] : draft.filter(item => item !== value))}
            />
            <span className="break-all">{label || "Blank"}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="link" disabled={!draft.length} onClick={() => setDraft([])}>Clear column</Button>
        <span aria-live="polite">{draft.length} selected</span>
        <Button disabled={!choices} onClick={apply}>Apply</Button>
      </div>
    </>
  );
}
