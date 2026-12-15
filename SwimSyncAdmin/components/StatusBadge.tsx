import { Tag } from "@/components/ui/Tag";
import { statusTone, type StatusTone } from "@/lib/statusTone";

export function StatusBadge({ status, tone }: { status: string; tone?: StatusTone }) {
  return <Tag tone={tone ?? statusTone(status)}>{status}</Tag>;
}
