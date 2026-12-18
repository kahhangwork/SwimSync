import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/Button";

type Props = {
  code: string;
  copy: "idle" | "copied" | "failed";
  onCopy: () => void;
  showSettings: boolean;
};

export function JoinCodeRow({ code, copy, onCopy, showSettings }: Props) {
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-border bg-surface px-4 py-3">
      <span className="text-body text-ink-secondary">Parent join code</span>
      <span className="text-headline font-semibold tracking-wide text-ink">{code}</span>
      <Button size="sm" variant="outline" onClick={onCopy}>Copy</Button>
      <span role="status" className="text-label text-ink-muted">
        {copy === "copied" ? "Copied" : copy === "failed" ? "Could not copy. Select the code and copy it." : ""}
      </span>
      {showSettings && (
        <Link href="/business" className="ml-auto inline-flex items-center gap-1 text-body font-medium text-primary hover:underline">
          Business settings <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      )}
    </section>
  );
}
