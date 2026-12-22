import { cn } from "@/lib/utils";
import { initialsColour } from "@/lib/classColours";

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .flatMap((word) => word.match(/[\p{L}\p{N}]/u) ?? [])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export function Person({ name, muted }: { name: string; muted?: boolean }) {
  const [plain] = name.split(" · ");
  return (
    <span className={muted ? "text-ink-muted" : undefined}>
      <span
        aria-hidden
        data-initials={initialsOf(plain)}
        className={cn(
          "mr-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full align-middle text-label font-semibold before:content-[attr(data-initials)]",
          muted ? "bg-selected text-ink-secondary" : initialsColour(plain),
        )}
      />
      {name}
    </span>
  );
}
