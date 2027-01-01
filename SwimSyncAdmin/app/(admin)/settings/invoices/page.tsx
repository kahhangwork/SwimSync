"use client";

import { PageHeader } from "@/components/PageHeader";
import { InvoiceSettingsForm } from "./ui/InvoiceSettingsForm";
import { PayNowCard } from "./ui/PayNowCard";

export default function InvoiceSettingsPage() {
  return (
    <div>
      <PageHeader title="Invoices and PayNow" />
      <InvoiceSettingsForm />
      <PayNowCard />
    </div>
  );
}
