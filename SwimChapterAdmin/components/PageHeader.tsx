import { InfoTip } from "./ui/InfoTip";
import { SectionTabs } from "./SectionTabs";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const TITLE_BAR_HEIGHT = "min-[800px]:min-h-[4.875rem]";

type PageLink = { href: string; label: string };

interface Props {
  help?: { about: string; text: string };
  title: React.ReactNode;
  count?: React.ReactNode;
  subtitle?: string;
  note?: string;
  action?: React.ReactNode;
  back?: PageLink;
  related?: PageLink;
}

export function PageHeader({ title, help, subtitle, note, count, action, back, related }: Props) {
  return (
    <>
      <div
        data-testid="title-bar"
        className={cn(
          "-mx-4 -mt-4 mb-5 flex flex-wrap items-center gap-y-2 border-b border-border bg-surface px-4 py-3 min-[800px]:-mx-8 min-[800px]:-mt-8 min-[800px]:px-8",
          TITLE_BAR_HEIGHT
        )}
      >
        <h1 className="text-[1.625rem] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">
          {title}
          {subtitle && (
            <span className="text-[1.375rem] font-normal tracking-[-0.01em] text-ink-secondary"> · {subtitle}</span>
          )}
        </h1>
        {note && <span className="ml-3 text-body text-ink-secondary">{note}</span>}
        {help && <InfoTip {...help} />}
      </div>
      <SectionTabs />
      {(back || related || count || action) && (
        <div data-testid="title-links" className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {back && (
            <Link href={back.href} className="inline-flex items-center gap-1 text-body text-primary hover:underline">
              <ArrowLeft aria-hidden className="h-4 w-4" /> {back.label}
            </Link>
          )}
          {count}
          {related && (
            <Link href={related.href} className="ml-auto inline-flex items-center gap-1 text-body text-primary hover:underline">
              {related.label} <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          )}
          {action && <div className="ml-auto">{action}</div>}
        </div>
      )}
    </>
  );
}
