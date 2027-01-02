import { Logo } from "@/components/Logo";

export function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center">
          <Logo size="lg" className="mb-3" />
          <h1 className="text-center text-display font-semibold text-ink">{title}</h1>
        </div>
        <div className="space-y-4 rounded-card border border-border bg-surface p-6">{children}</div>
      </div>
    </div>
  );
}
