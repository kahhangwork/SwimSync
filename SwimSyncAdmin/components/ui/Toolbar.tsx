import { cn } from "@/lib/utils";

export function Toolbar({ children, end, className }: { children: React.ReactNode; end?: React.ReactNode; className?: string }) {
  return (
    <div data-testid="toolbar" className={cn("mb-4 flex flex-wrap items-center gap-3", className)}>
      {children}
      {end && <div className="ml-auto flex flex-wrap items-center gap-3">{end}</div>}
    </div>
  );
}

type SearchProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

export function SearchBox({ label, value, onChange, className, ...rest }: SearchProps) {
  return (
    <input
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-9 w-64 max-w-full rounded-control border border-border-strong bg-surface px-3 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary",
        className
      )}
      {...rest}
    />
  );
}
