import { useState } from "react";
import { InfoTip } from "@/components/ui/InfoTip";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, FIELD, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { todayInSg } from "@/lib/lessonDates";
import { checkSgPhone } from "@/lib/sgPhone";
import { cn } from "@/lib/utils";
import { invoiceExample, invoiceSettings, qrWarning, readMobile, readUen } from "../domain/invoiceSettings";

export function InvoiceSettingsForm() {
  const form = useSettingsForm(invoiceSettings);
  const v = form.values;
  return (
    <SettingsForm form={form} usedIn={{ href: "/invoices", label: "Monthly invoices" }} notes={<PayNowNotes />}>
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
      <SettingsCard title="Where parents pay">
        <PayNowField
          id="paynow-uen"
          label="PayNow UEN"
          placeholder="e.g. 201403121W"
          value={v?.paynow_uen ?? null}
          read={readUen}
          onChange={(uen) => form.set("paynow_uen", uen)}
        />
        <PayNowField
          id="paynow-mobile"
          label="Or PayNow mobile"
          hint="Used only if there is no UEN"
          placeholder="e.g. 91234567"
          value={v?.paynow_mobile ?? null}
          read={readMobile}
          warnings={(typed) => [checkSgPhone(typed).message, qrWarning(readMobile(typed), v?.paynow_uen ?? null)]}
          onChange={(mobile) => form.set("paynow_mobile", mobile)}
        />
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

function PayNowField({
  id,
  label,
  hint,
  placeholder,
  value,
  read,
  warnings,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  placeholder: string;
  value: string | null;
  read: (typed: string) => string | null;
  warnings?: (typed: string) => (string | null | undefined)[];
  onChange: (value: string | null) => void;
}) {
  const [typed, setTyped] = useState("");
  const shown = read(typed) === value ? typed : value ?? "";
  return (
    <div>
      <FieldRow id={id} label={label} hint={hint}>
        <input
          id={id}
          type="text"
          value={shown}
          placeholder={placeholder}
          onChange={(e) => {
            setTyped(e.target.value);
            onChange(read(e.target.value));
          }}
          onBlur={() => setTyped(value ?? "")}
          className={cn(FIELD, "w-40 placeholder:text-ink-muted")}
        />
      </FieldRow>
      {warnings?.(shown).map((warning) => warning && (
        <p key={warning} className="px-4 pb-3 text-body-secondary text-status-warning-text">{warning}</p>
      ))}
    </div>
  );
}

function PayNowNotes() {
  return (
    <div className="flex items-center text-body text-ink-secondary">
      <p>The payment QR on every unpaid invoice uses these PayNow details, including invoices already sent.</p>
      <InfoTip about="PayNow details" text="The QR fixes the amount and reference. Use a UEN so the reference appears on your bank statement. With a mobile number, this depends on the bank." />
    </div>
  );
}
