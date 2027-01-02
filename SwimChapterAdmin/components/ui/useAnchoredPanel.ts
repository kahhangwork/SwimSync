import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Pos = { top: number; left?: number; right?: number };

const GAP = 4;

export function useAnchoredPanel(align: "left" | "right", shielded = false) {
  const [pos, setPos] = useState<Pos | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const open = pos !== null;

  const place = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const h = panel.current?.offsetHeight ?? 0;
    const w = panel.current?.offsetWidth ?? 0;
    const below = r.bottom + GAP;
    const above = r.top - h - GAP;
    const top = below + h <= vh - GAP ? below : above >= GAP ? above : Math.max(GAP, vh - h - GAP);
    const next: Pos =
      align === "right" ? { top, right: vw - r.right } : { top, left: Math.max(GAP, Math.min(r.left, vw - w - GAP)) };
    setPos((p) => (p && p.top === next.top && p.left === next.left && p.right === next.right ? p : next));
  };

  const close = () => setPos(null);

  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (shielded) return;
      const t = e.target as Node;
      if (panel.current?.contains(t) || trigger.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        if (!shielded || panel.current?.contains(document.activeElement)) trigger.current?.focus();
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
  }, [open, shielded]);

  return { pos, open, trigger, panel, close, toggle: () => (open ? close() : place()) };
}
