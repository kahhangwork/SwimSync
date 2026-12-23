export function Meter({ value, max, label }: { value: number; max: number | null; label?: React.ReactNode }) {
  const text = label ?? (max === null ? `${value}` : `${value} of ${max}`);
  if (!max) return <>{text}</>;
  const filled = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <>
      <span aria-hidden data-meter className="mr-2 inline-block h-2 w-[4.5rem] overflow-hidden rounded-tag bg-selected align-middle">
        <span className="inline-block h-full bg-primary align-top" style={{ width: `${filled}%` }} />
      </span>
      {text}
    </>
  );
}
