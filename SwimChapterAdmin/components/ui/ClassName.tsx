import { cn } from "@/lib/utils";
import { colourFor } from "@/lib/classColours";

export function ClassName({ title, colour }: { title: string; colour: string | null | undefined }) {
  return (
    <>
      <span
        aria-hidden
        title={colour === undefined ? undefined : colourFor(colour).label}
        className={cn("mr-2 inline-block h-2 w-2 rounded-full align-middle", colourFor(colour).dot)}
      />
      {title}
    </>
  );
}
