import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { testPayload } from "../domain/payNow";
import type { PayNowKind } from "../types";

type Props = { kind: PayNowKind; value: string; school: string; onShown?: (value: string | null) => void };

export function TestQr({ kind, value, school, onShown }: Props) {
  const [picture, setPicture] = useState<{ value: string; src: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    const settle = (src: string | null) => {
      if (!alive) return;
      setPicture(src ? { value, src } : null);
      setFailed(!src);
      onShown?.(src ? value : null);
    };
    Promise.resolve()
      .then(() => QRCode.toDataURL(testPayload(kind, value, school), { width: 512, margin: 2 }))
      .then(settle, () => settle(null));
    return () => {
      alive = false;
    };
  }, [kind, value, school, onShown]);

  return (
    <div className="flex flex-wrap items-start gap-4">
      {failed ? (
        <p role="alert" className="text-body text-status-danger-text">The test QR could not be made. Reload this page and try again.</p>
      ) : picture?.value === value ? (
        <img src={picture.src} alt={`Test QR for ${value}`} className="size-44 rounded-control border border-border bg-surface" />
      ) : (
        <div className="size-44 rounded-control border border-border bg-ground" />
      )}
      <ol className="min-w-56 flex-1 list-decimal space-y-1.5 pl-5 text-body text-ink">
        <li>Open your bank app and scan this QR.</li>
        <li>Check that the account name is your school&apos;s.</li>
        <li>Leave without paying. The amount shown is S$0.01.</li>
      </ol>
    </div>
  );
}
