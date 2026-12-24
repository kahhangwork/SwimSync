import { Tag } from "@/components/ui/Tag";
import { formatSgStamp } from "@/lib/lessonDates";

const RECEIVED: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" };

export function ParentInformed({ receivedAt, className }: { receivedAt: string; className?: string }) {
  return (
    <Tag tone="info" className={className} title={`Received ${formatSgStamp(receivedAt, RECEIVED)}`}>
      Parent informed
    </Tag>
  );
}
