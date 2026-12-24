import { Tag, type Tone } from "@/components/ui/Tag";
import type { NavCounts } from "@/components/NavContext";

function badgeTitle(href: string, count: number): string {
  if (href === "/invoices") {
    return `${count} lesson line${count === 1 ? "" : "s"} recorded after billing — nobody has been billed for them`;
  }
  if (href === "/claims") {
    return `${count} parent${count === 1 ? " is" : "s are"} waiting — they cannot add that child until you decide`;
  }
  if (href === "/progress") {
    return `${count} progress update${count === 1 ? "" : "s"} to check before parents see ${count === 1 ? "it" : "them"}`;
  }
  if (href === "/lessons") {
    return `${count} lesson${count === 1 ? "" : "s"} below today still need${count === 1 ? "s" : ""} marking`;
  }
  return `${count} child${count === 1 ? "" : "ren"} not yet assigned to a class`;
}

const tone = (href: string): Tone => (href === "/lessons" ? "danger" : "warning");

export function NavBadge({
  hrefs,
  counts,
  className,
  testId,
}: {
  hrefs: readonly string[];
  counts: NavCounts;
  className?: string;
  testId?: string;
}) {
  const badged = hrefs.filter((href) => (counts[href] ?? 0) > 0);
  if (badged.length === 0) return null;
  return (
    <Tag
      tone={badged.some((href) => tone(href) === "danger") ? "danger" : "warning"}
      className={className}
      data-testid={testId}
      title={badged.map((href) => badgeTitle(href, counts[href])).join("; ")}
    >
      {badged.reduce((sum, href) => sum + counts[href], 0)}
    </Tag>
  );
}
