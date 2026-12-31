import { Modal } from "@/components/Modal";
import { Tag } from "@/components/ui/Tag";
import type { StaffLogin } from "@/lib/staffLogins";

const STATE = { blocked: "Blocked", allowed: "Not blocked" } as const;

function problem(row: StaffLogin) {
  if (row.actual === null) return "This login could not be confirmed.";
  return row.expected === "blocked"
    ? "Can still sign in. This login should be blocked."
    : "Still blocked. This person should be able to sign in.";
}

function Person({ row }: { row: StaffLogin }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-body font-medium text-ink">{row.name || row.email || row.id}</p>
        {row.name && row.email && <p className="truncate text-body text-ink-muted">{row.email}</p>}
        {!row.verified && <p className="text-body text-status-danger-text">{problem(row)}</p>}
      </div>
      <Tag tone={row.verified ? "success" : "danger"}>
        {row.verified ? STATE[row.expected] : "Needs attention"}
      </Tag>
    </li>
  );
}

export function StaffLoginsModal({
  target,
  rows,
  total,
  busy,
  fixing,
  error,
  unfinished,
  onFix,
  onCheck,
  onClose,
}: {
  target: { tenantId: string; tenantName: string } | null;
  rows: StaffLogin[];
  total: number | null;
  busy: boolean;
  fixing: boolean;
  error: string | null;
  unfinished: boolean;
  onFix: () => void;
  onCheck: () => void;
  onClose: () => void;
}) {
  const waiting = rows.filter((row) => !row.verified);
  const verified = rows.filter((row) => row.verified);
  const summary =
    total === null
      ? null
      : total === 0
        ? "This business has no staff logins."
        : `${verified.length} of ${total} staff logins verified.`;
  const canFix = !busy && (unfinished || waiting.length > 0);
  return (
    <Modal title={`Staff logins at ${target?.tenantName ?? ""}`} open={target !== null} onClose={onClose} dismissDisabled={fixing}>
      <p role="status" className="mb-3 text-body text-ink-secondary">
        {[fixing ? "Updating staff logins. Keep this open…" : busy ? "Checking staff logins…" : null, summary].filter(Boolean).join(" ")}
      </p>
      {error && (
        <p role="alert" className="mb-3 text-body font-medium text-status-danger-text">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="mb-4 divide-y divide-border">
          {[...waiting, ...verified].map((row) => (
            <Person key={row.id} row={row} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        {canFix && (
          <button
            type="button"
            onClick={onFix}
            className="h-9 rounded-control bg-primary px-4 text-body font-semibold text-white hover:bg-primary-hover"
          >
            {unfinished ? "Continue and fix logins" : "Fix logins"}
          </button>
        )}
        <button
          type="button"
          onClick={onCheck}
          disabled={busy}
          className="h-9 rounded-control border border-border bg-surface px-4 text-body font-medium text-ink-secondary disabled:cursor-not-allowed disabled:opacity-60"
        >
          Check again
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={fixing}
          className="h-9 rounded-control border border-border bg-surface px-4 text-body font-medium text-ink-secondary disabled:cursor-not-allowed disabled:opacity-60"
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
