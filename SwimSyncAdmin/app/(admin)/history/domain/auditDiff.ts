
export type ChangeKind = "created" | "updated" | "deleted" | "unknown";
export type FieldChange = { field: string; from: unknown; to: unknown };
export type AuditDiff = { kind: ChangeKind; changes: FieldChange[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function formatAuditValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function diffSnapshots(oldVal: unknown, newVal: unknown): AuditDiff {
  const oldObj = isRecord(oldVal) ? oldVal : null;
  const newObj = isRecord(newVal) ? newVal : null;

  if (!oldObj && newObj) {
    return {
      kind: "created",
      changes: Object.keys(newObj)
        .sort()
        .map((f) => ({ field: f, from: undefined, to: newObj[f] })),
    };
  }
  if (oldObj && !newObj) {
    return {
      kind: "deleted",
      changes: Object.keys(oldObj)
        .sort()
        .map((f) => ({ field: f, from: oldObj[f], to: undefined })),
    };
  }
  if (oldObj && newObj) {
    const fields = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
    const changes: FieldChange[] = [];
    for (const f of [...fields].sort()) {
      if (!sameValue(oldObj[f], newObj[f])) {
        changes.push({ field: f, from: oldObj[f], to: newObj[f] });
      }
    }
    return { kind: "updated", changes };
  }
  return { kind: "unknown", changes: [] };
}

export function actorLabel(actorId: string | null, name: string | null): string {
  if (!actorId) return "system";
  if (name && name.trim()) return name;
  return `unknown user (${actorId.slice(0, 8)}…)`;
}
