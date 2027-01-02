"use client";

import { PageHeader } from "@/components/PageHeader";
import { CoachPayForm } from "./ui/CoachPayForm";

export default function CoachPayPage() {
  return (
    <div>
      <PageHeader title="Coach pay rules" />
      <CoachPayForm />
    </div>
  );
}
