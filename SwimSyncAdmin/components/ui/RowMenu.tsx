"use client";

import { Children, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export function RowMenu({
  children,
  label = "More actions",
}: {
  children: React.ReactNode;
  label?: string;
}) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const open = pos !== null;

  const place = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const h = panel.current?.offsetHeight ?? 0;
    const below = r.bottom + 4;
    const top = below + h > vh - 4 && r.top - h - 4 >= 4 ? r.top - h - 4 : below;
    setPos((p) => (p && p.top === top && p.right === vw - r.right ? p : { top, right: vw - r.right }));
  };

  useLayoutEffect(() => {
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || trigger.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        trigger.current?.focus();
      }
    };
    const follow = place;
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
    };
  }, [open]);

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
        onClick={() => {
          if (open) return setPos(null);
          place();
        }}
        className="inline-flex h-[1.875rem] w-[1.875rem] items-center justify-center rounded-control border border-transparent text-ink-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div
          ref={panel}
          id={panelId}
          data-row-menu
          style={{ top: pos.top, right: pos.right }}
          onClick={() => setPos(null)}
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
