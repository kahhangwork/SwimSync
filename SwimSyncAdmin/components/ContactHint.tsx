import type { ContactCheck } from "@/lib/sgPhone";

export function ContactHint({ check }: { check: ContactCheck }) {
  if (check.level === "ok" || !check.message) return null;
  return (
    <p
      className={`mt-1 text-[11px] ${
        check.level === "warn" ? "text-status-warning-text" : "text-ink-muted"
      }`}
    >
      {check.message}
    </p>
  );
}
