"use client";

import { pageRange } from "@/lib/tablePage";
import { Button } from "./ui/Button";

type Props = {
  offset: number;
  limit: number;
  total: number;
  onOffset: (offset: number) => void;
  disabled?: boolean;
  pending?: boolean;
};

export function TablePager({ offset, limit, total, onOffset, disabled, pending }: Props) {
  if (total <= limit) return null;
  const range = pageRange({ offset, limit }, total);

  return (
    <nav aria-label="Table pages" className="flex flex-wrap items-center justify-end gap-3 text-body">
      <span aria-live="polite" className="tabular-nums text-ink-secondary">
        {pending ? "Loading…" : `${range.from}–${range.to} of ${total}`}
      </span>
      <Button variant="secondary" aria-disabled={disabled || range.offset === 0}
        className="aria-disabled:opacity-50" onClick={() => { if (!disabled && range.offset > 0) onOffset(range.offset - limit); }}>
        Previous
      </Button>
      <Button variant="secondary" aria-disabled={disabled || range.to === total}
        className="aria-disabled:opacity-50" onClick={() => { if (!disabled && range.to < total) onOffset(range.to); }}>
        Next
      </Button>
    </nav>
  );
}
