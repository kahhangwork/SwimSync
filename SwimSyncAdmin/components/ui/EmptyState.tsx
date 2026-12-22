function Pool() {
  return (
    <svg viewBox="0 0 180 120" aria-hidden="true" className="w-[180px] max-w-full shrink-0">
      <rect width="180" height="120" rx="8" className="fill-primary/20" />
      <path d="M0 70q15-12 30 0t30 0 30 0 30 0 30 0 30 0v50H0z" className="fill-primary/50" />
      <path d="M0 88q15-12 30 0t30 0 30 0 30 0 30 0 30 0v32H0z" className="fill-primary" />
      <circle cx="112" cy="56" r="11" className="fill-ink" />
      <path d="M101 54a11 11 0 0 1 22 0z" className="fill-surface" />
      <path d="M54 74q22-20 46-7" strokeWidth="8" strokeLinecap="round" className="fill-none stroke-ink" />
    </svg>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-6 rounded-card border border-border bg-surface p-6 text-body sm:flex-row sm:items-center">
      <Pool />
      <div>
        <p className="font-medium text-ink">{title}</p>
        {hint && <p className="mt-1 text-ink-muted">{hint}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
