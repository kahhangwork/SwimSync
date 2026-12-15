import { cn } from "@/lib/utils";

interface Props {
  children: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function SectionHeading({ children, description, action, className }: Props) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div>
        <h2 className="text-headline font-semibold text-ink">{children}</h2>
        {description && <p className="text-body-secondary text-ink-secondary mt-0.5">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
