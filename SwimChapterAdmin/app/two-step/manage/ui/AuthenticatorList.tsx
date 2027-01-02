import { useState } from "react";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Button } from "@/components/ui/Button";
import { formatSgStamp } from "@/lib/lessonDates";
import type { Authenticator } from "@/lib/twoStep";

type Props = { list: Authenticator[]; keep: number; removing: boolean; onRemove: (id: string) => void };

export function AuthenticatorList({ list, keep, removing, onRemove }: Props) {
  const [leaving, setLeaving] = useState<Authenticator | null>(null);
  const fixed = list.length <= keep;

  return (
    <>
      <p className="text-body text-ink-secondary">
        {list.length === 0
          ? "Add an authenticator app to ask for a code each time you sign in."
          : "Any of these can give you a code when you sign in."}
      </p>
      <ul className="divide-y divide-border">
        {list.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-body font-medium text-ink">{item.name}</p>
              <p className="text-body-secondary text-ink-secondary">
                Added {formatSgStamp(item.added, { day: "numeric", month: "short", year: "numeric" })}
              </p>
            </div>
            {!fixed && (
              <Button variant="destructive" size="row" disabled={removing} onClick={() => setLeaving(item)}>
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {fixed && list.length > 0 && (
        <p className="text-body-secondary text-ink-secondary">To replace one, add the new one first, then remove the old one.</p>
      )}
      <ConfirmModal
        title={`Remove ${leaving?.name ?? ""}?`}
        open={leaving !== null}
        no="Keep it"
        yes="Remove"
        onNo={() => setLeaving(null)}
        onYes={() => {
          if (leaving) onRemove(leaving.id);
          setLeaving(null);
        }}
      >
        <p>Its codes will stop working here. Your other authenticators are not affected.</p>
      </ConfirmModal>
    </>
  );
}
