import { AlertTriangle } from "lucide-react";
import { Tag } from "@/components/ui/Tag";
import type { TodoList } from "../types";
import { ActionLink } from "./ActionLink";
import { CardHead } from "./CardHead";
import { CoverageFollowup } from "./CoverageFollowup";
import type { Coverage } from "../domain/useCoverage";

export function TodoCard({ state, coverage }: { state: TodoList | null; coverage: Coverage }) {
  const n = state?.todos.length ?? 0;
  return (
    <section data-testid="todo-card" className="rounded-card border border-border bg-surface">
      <CardHead title="To do" note={n > 0 ? `${n} ${n === 1 ? "thing" : "things"}` : undefined} />
      {!state && <p className="p-4 text-body text-ink-muted">Checking…</p>}
      {state && state.unchecked.length > 0 && (
        <p role="alert" className="border-b border-divider px-4 py-3 text-body text-status-danger-text">
          Could not check: {state.unchecked.join(", ")}. Reload to try again.
        </p>
      )}
      {state && state.checking.length > 0 && (
        <p role="status" className="border-b border-divider px-4 py-3 text-body text-ink-muted">Still checking {state.checking.join(", ")}…</p>
      )}
      {state && n === 0 && state.unchecked.length === 0 && state.checking.length === 0 && (
        <p className="p-4 text-body text-ink-secondary">Nothing waiting. You&rsquo;re up to date.</p>
      )}
      <ul className="divide-y divide-divider">
        {state?.todos.map((t) => (
          <li key={t.key} data-testid={`todo-${t.key}`} className="flex items-center gap-3 px-4 py-3">
            <Tag tone={t.tone} className="h-8 min-w-8 justify-center text-body font-semibold tabular-nums">
              {t.count ?? <AlertTriangle aria-hidden className="h-4 w-4" />}
            </Tag>
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold text-ink">{t.title}</p>
              <p className="text-body-secondary text-ink-secondary">{t.detail}</p>
            </div>
            {t.key === "coverage"
              ? <CoverageFollowup families={coverage.families} save={coverage.save} checking={coverage.checking.includes("coverage")} />
              : <ActionLink href={t.href} label={`${t.action}: ${t.title}`}>{t.action}</ActionLink>}
          </li>
        ))}
      </ul>
    </section>
  );
}
