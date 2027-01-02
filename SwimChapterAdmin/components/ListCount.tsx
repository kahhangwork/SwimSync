import { cn } from "@/lib/utils";
import type { PageCount } from "@/components/usePageCount";

export function ListCount({
  noun,
  total,
  shown,
  narrowed = false,
  className,
}: {
  noun: string;
  total: PageCount;
  shown?: number;
  narrowed?: boolean;
  className?: string;
}) {
  if (total === undefined) return null;
  const strong = "font-semibold tabular-nums text-ink";
  return (
    <p data-testid="list-count" className={cn("text-body text-ink-secondary", className)}>
      {narrowed && shown !== undefined ? (
        <>
          Showing <span className={strong}>{shown}</span> of {total} {noun}
        </>
      ) : (
        <>
          Total {noun}: <span className={strong}>{total}</span>
        </>
      )}
    </p>
  );
}
