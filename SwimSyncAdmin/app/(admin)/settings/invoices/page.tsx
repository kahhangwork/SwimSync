"use client";

import { PageHeader } from "@/components/PageHeader";
import { InvoiceSettingsForm } from "./ui/InvoiceSettingsForm";

export default function InvoiceSettingsPage() {
  return (
    <div>
      <PageHeader title="Invoices and PayNow" />
      <InvoiceSettingsForm />
    </div>
  );
}
