import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Tag } from "@/components/ui/Tag";
import type { Todo } from "../types";
import { CardHead } from "./CardHead";

export function TodoCard({ state }: { state: { todos: Todo[]; unchecked: string[] } | null }) {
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
      {state && n === 0 && state.unchecked.length === 0 && (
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
            <Link
              href={t.href}
              aria-label={`${t.action}: ${t.title}`}
              className="inline-flex h-[1.875rem] shrink-0 items-center rounded-control border border-border-strong bg-surface px-3 text-label font-semibold text-ink hover:bg-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {t.action}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
