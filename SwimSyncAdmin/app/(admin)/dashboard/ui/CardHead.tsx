import Link from "next/link";

type Props = { title: string; note?: string; link?: { href: string; label: string } };

export function CardHead({ title, note, link }: Props) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3">
      <h2 className="text-headline font-semibold text-ink">{title}</h2>
      <span className="flex flex-wrap items-center justify-end gap-x-3 text-body-secondary text-ink-muted">
        {note}
        {link && <Link href={link.href} className="font-medium text-primary hover:underline">{link.label}</Link>}
      </span>
    </div>
  );
}
