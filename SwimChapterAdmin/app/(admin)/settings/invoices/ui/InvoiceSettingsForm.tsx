import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { todayInSg } from "@/lib/lessonDates";
import { invoiceExample, invoiceSettings } from "../domain/invoiceSettings";

export function InvoiceSettingsForm() {
  const form = useSettingsForm(invoiceSettings);
  const v = form.values;
  return (
    <SettingsForm form={form} usedIn={{ href: "/invoices", label: "Monthly invoices" }}>
      <Example>{v && invoiceExample(v, todayInSg())}</Example>
      <SettingsCard title="When invoices go out">
        <fieldset disabled className="min-w-0 divide-y divide-divider">
          <SettingRow label="Send invoices automatically" hint="Automatic billing isn't available yet. Make the invoices yourself on Monthly invoices">
            {(id) => <Switch id={id} checked={v?.auto_invoice_enabled ?? false} onChange={(on) => form.set("auto_invoice_enabled", on)} />}
          </SettingRow>
          <FieldRow id="run-day" label="Send from day" hint="Only for automatic billing">
            <NumberField id="run-day" value={v?.invoice_run_day ?? null} onChange={(n) => form.set("invoice_run_day", n)} />
            of the month
          </FieldRow>
        </fieldset>
        <FieldRow id="payment-days" label="Days to pay" hint="After this an unpaid invoice shows as Overdue. New invoices only">
          <NumberField id="payment-days" min={1} max={90} value={v?.invoice_payment_days ?? null} onChange={(n) => form.set("invoice_payment_days", n)} />
          days
        </FieldRow>
      </SettingsCard>
    </SettingsForm>
  );
}

function FieldRow({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3.5">
      <div>
        <label htmlFor={id} className="text-body font-medium text-ink">{label}</label>
        {hint && <p className="text-body-secondary text-ink-muted">{hint}</p>}
      </div>
      <div className="flex items-center gap-2 text-body text-ink-secondary">{children}</div>
    </div>
  );
}
