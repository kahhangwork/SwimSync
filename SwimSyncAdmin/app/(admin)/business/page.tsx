"use client";

import { PageHeader } from "@/components/PageHeader";
import { useJoinCode } from "./domain/useJoinCode";
import { JoinCodeCard } from "./ui/JoinCodeCard";
import { NameSettings } from "./ui/NameSettings";

export default function BusinessPage() {
  const joinCode = useJoinCode();
  return (
    <div>
      <PageHeader title="Business profile" />
      <NameSettings notes={<JoinCodeCard {...joinCode} />} />
    </div>
  );
}
