import { useId } from "react";
import { cleanCode } from "@/lib/twoStep";

export function CodeField({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-body font-medium text-ink">
        6-digit code
      </label>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        value={value}
        onChange={(e) => onChange(cleanCode(e.target.value))}
        required
        className="h-9 w-full rounded-control border border-border-strong bg-surface px-3 text-body tracking-widest text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
      />
    </div>
  );
}
