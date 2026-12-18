"use client";

import { PageHeader } from "@/components/PageHeader";
import { useBusiness } from "./domain/useBusiness";
import { BusinessCard } from "./ui/BusinessCard";

export default function BusinessPage() {
  const { error, tenant, ...b } = useBusiness();

  return (
    <div>
      <PageHeader title="Business settings" />

      {error && (
        <p role="alert" className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {error}
        </p>
      )}

      {tenant ? <BusinessCard tenant={tenant} {...b} /> : !error && <p className="text-body text-ink-muted">Loading…</p>}
    </div>
  );
}
