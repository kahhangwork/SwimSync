import React from "react";
import { Tag } from "@/components/ui/Tag";
import { statusTone } from "@/lib/statusTone";


const LABEL: Record<string, string> = { "Not Marked": "–" };

interface Props {
  status: string;
  size?: "sm" | "md";
}

export default function StatusBadge({ status }: Props) {
  return <Tag label={LABEL[status] ?? status} tone={statusTone(status)} />;
}
