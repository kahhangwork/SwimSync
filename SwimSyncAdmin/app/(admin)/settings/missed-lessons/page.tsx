"use client";

import { PageHeader } from "@/components/PageHeader";
import { MissedLessonsForm } from "./ui/MissedLessonsForm";

export default function MissedLessonsPage() {
  return (
    <div>
      <PageHeader title="Missed lessons" />
      <MissedLessonsForm />
    </div>
  );
}
