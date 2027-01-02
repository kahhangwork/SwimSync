import Link from "next/link";
import { Tag } from "@/components/ui/Tag";
import { colourFor } from "@/lib/classColours";
import { cn } from "@/lib/utils";
import type { TodayBoard as Board, TodayLesson } from "../types";

const ROW_PX = 72;

const place = ({ left, width, row }: TodayLesson) =>
  ({ "--left": `${left}%`, "--width": `${width}%`, "--top": `${row * ROW_PX}px` }) as React.CSSProperties;

export function TodayBoard({ lanes, hours, minWidth }: Board) {
  return (
    <div className="overflow-x-auto">
      <div className="lg:min-w-[var(--board)]" style={{ "--board": `calc(${minWidth}px + 9rem)` } as React.CSSProperties}>
        <div aria-hidden className="hidden border-b border-divider lg:flex">
          <span className="sticky left-0 z-10 w-36 shrink-0 bg-surface" />
          <span className="relative h-7 flex-1">
            {hours.map((h) => (
              <span
                key={h.label}
                className="absolute inset-y-0 border-l border-divider pl-1.5 pt-1 text-label text-ink-muted"
                style={{ left: `${h.left}%` }}
              >
                {h.label}
              </span>
            ))}
          </span>
        </div>
        <ul className="divide-y divide-divider">
          {lanes.map((lane) => (
            <li key={lane.key} data-testid="today-lane" className="px-4 py-3 lg:flex lg:p-0">
              <h3 className="mb-2 text-body font-semibold text-ink lg:sticky lg:left-0 lg:z-10 lg:mb-0 lg:w-36 lg:shrink-0 lg:break-words lg:bg-surface lg:px-4 lg:py-3">
                {lane.coach}
              </h3>
              <ul
                className="space-y-2 lg:relative lg:h-[var(--lane)] lg:flex-1 lg:space-y-0"
                style={{ "--lane": `${lane.rows * ROW_PX}px` } as React.CSSProperties}
              >
                {lane.lessons.map((l) => (
                  <li
                    key={l.key}
                    className="lg:absolute lg:left-[var(--left)] lg:top-[var(--top)] lg:h-[72px] lg:w-[var(--width)] lg:p-0.5"
                    style={place(l)}
                  >
                    <Link
                      href={l.href}
                      title={`${l.title}, ${l.time}, ${l.children}, ${l.status}`}
                      className={cn(
                        "block h-full overflow-hidden rounded-control border px-1.5 py-1 text-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        colourFor(l.colour).card
                      )}
                    >
                      <span className="block truncate font-semibold">{l.title}</span>
                      <span className="block truncate">
                        <span className="lg:sr-only">{l.time} · </span>
                        {l.children}
                      </span>
                      <Tag tone={l.tone} className="mt-0.5 whitespace-nowrap">{l.status}</Tag>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
