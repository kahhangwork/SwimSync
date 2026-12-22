import { IDENTICAL_CLASSES, type ClassChoice } from "@/lib/classChoices";

export function ClassOptions({ choices }: { choices: readonly ClassChoice[] }) {
  return choices.map((c) => (
    <option key={c.id} value={c.id} disabled={c.ambiguous}>
      {c.label}
    </option>
  ));
}

export function IdenticalClassesNotice({ choices }: { choices: readonly ClassChoice[] }) {
  return choices.some((c) => c.ambiguous) ? (
    <p role="alert" className="mt-1 text-label text-status-warning-text">{IDENTICAL_CLASSES}</p>
  ) : null;
}
