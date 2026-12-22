"use client";

import { PageHeader } from "@/components/PageHeader";
import { ReferralSettingsForm } from "./ui/ReferralSettingsForm";

export default function ReferralSettingsPage() {
  return (
    <div>
      <PageHeader title="Referral programme" />
      <ReferralSettingsForm />
    </div>
  );
}
