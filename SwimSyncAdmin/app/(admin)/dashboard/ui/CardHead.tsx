export function CardHead({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3">
      <h2 className="text-headline font-semibold text-ink">{title}</h2>
      {note && <span className="text-body-secondary text-ink-muted">{note}</span>}
    </div>
  );
}
