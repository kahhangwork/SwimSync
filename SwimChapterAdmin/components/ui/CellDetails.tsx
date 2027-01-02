"use client";

import { useId } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAnchoredPanel } from "./useAnchoredPanel";

function CellPanel({
  label,
  trigger,
  triggerClass,
  lines,
}: {
  label?: string;
  trigger: React.ReactNode;
  triggerClass: string;
  lines: React.ReactNode[];
}) {
  const p = useAnchoredPanel("left");
  const id = useId();
  return (
    <span className="ml-1.5 inline-flex align-middle">
      <button
        ref={p.trigger}
        type="button"
        aria-label={label}
        aria-expanded={p.open}
        aria-controls={p.open ? id : undefined}
        onClick={p.toggle}
        className={cn(
          "inline-flex items-center rounded-control text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          triggerClass
        )}
      >
        {trigger}
      </button>
      {p.pos && (
        <div
          ref={p.panel}
          id={id}
          data-cell-details
          style={p.pos}
          className="fixed z-40 flex max-h-[min(20rem,calc(100vh-1rem))] w-max max-w-sm flex-col gap-1 overflow-y-auto whitespace-normal break-words rounded-card border border-border bg-surface px-3 py-2 text-left text-body font-normal text-ink-secondary shadow-float"
        >
          {lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}
    </span>
  );
}

export function CellInfo({ about, lines }: { about: string; lines: React.ReactNode[] }) {
  if (lines.length === 0) return null;
  return (
    <CellPanel
      label={`Details: ${about}`}
      trigger={<Info className="h-4 w-4" />}
      triggerClass="p-1 hover:bg-selected"
      lines={lines}
    />
  );
}

export function FirstOfMany({ items, about }: { items: React.ReactNode[]; about: string }) {
  if (items.length === 0) return <>—</>;
  const rest = items.slice(1);
  return (
    <>
      {items[0]}
      {rest.length > 0 && (
        <CellPanel
          label={`+${rest.length} more ${about}`}
          trigger={`+${rest.length} more`}
          triggerClass="text-body font-medium underline-offset-2 hover:underline"
          lines={rest}
        />
      )}
    </>
  );
}

export function ClippedText({ text, max, about }: { text: string | null; max: number; about: string }) {
  if (!text) return <>—</>;
  if (text.length <= max) return <>{text}</>;
  return (
    <>
      {text.slice(0, max - 1).trimEnd()}…
      <CellInfo about={about} lines={[text]} />
    </>
  );
}

export function NameStack({ names }: { names: string[] }) {
  if (names.length === 0) return <>—</>;
  return (
    <>
      {names.map((name, i) => (
        <div key={i}>{name}</div>
      ))}
    </>
  );
}
