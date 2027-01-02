import { Tag } from "@/components/ui/Tag";
import { formatSgMoment } from "@/lib/sgMoment";

export function ParentInformed({ receivedAt, className }: { receivedAt: string; className?: string }) {
  return (
    <Tag tone="info" className={className} title={`Received ${formatSgMoment(receivedAt)}`}>
      Parent informed
    </Tag>
  );
}
