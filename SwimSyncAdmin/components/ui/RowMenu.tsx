"use client";

import { Children, useId } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAnchoredPanel } from "./useAnchoredPanel";

export function RowMenu({
  children,
  label = "More actions",
}: {
  children: React.ReactNode;
  label?: string;
}) {
  const { pos, open, trigger, panel, close, toggle } = useAnchoredPanel("right");
  const panelId = useId();

  const items = Children.toArray(children);
  if (items.length === 0) return null;

  return (
    <span className="inline-flex">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={label}
        onClick={toggle}
        className="inline-flex h-[1.875rem] w-[1.875rem] items-center justify-center rounded-control border border-transparent text-ink-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {pos && (
        <div
          ref={panel}
          id={panelId}
          data-row-menu
          style={pos}
          onClick={close}
          className="fixed z-40 flex min-w-[10rem] flex-col rounded-card border border-border bg-surface py-1 shadow-float"
        >
          {items}
        </div>
      )}
    </span>
  );
}

export function RowMenuItem({
  destructive,
  className,
  children,
  ...rest
}: { destructive?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "w-full px-3 py-1.5 text-left text-body transition-colors hover:bg-ground focus-visible:bg-ground focus-visible:outline-none disabled:cursor-not-allowed disabled:text-ink-muted",
        destructive ? "text-status-danger-text" : "text-ink",
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
