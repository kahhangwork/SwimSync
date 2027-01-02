import { SettingsForm } from "@/components/settings/SettingsForm";
import { FIELD, SettingRow, SettingsCard } from "@/components/settings/fields";
import { PhoneInput } from "@/components/PhoneInput";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { cn } from "@/lib/utils";
import { businessSettings } from "../domain/businessSettings";

export function NameSettings({ notes }: { notes: React.ReactNode }) {
  const form = useSettingsForm(businessSettings);
  return (
    <SettingsForm form={form} notes={notes}>
      <SettingsCard>
        <SettingRow label="Business name" hint="Shown on invoices, emails and the menu">
          {(id) => (
            <input
              id={id}
              value={form.values?.display_name ?? ""}
              onChange={(e) => form.set("display_name", e.target.value)}
              className={cn(FIELD, "w-72 max-w-full")}
            />
          )}
        </SettingRow>
      </SettingsCard>
      <SettingsCard>
        <SettingRow label="Contact number" hint="Parents reach this number from &ldquo;Contact the school&rdquo; in their app.">
          {(id) => (
            <div className="w-72 max-w-full">
              <PhoneInput
                id={id}
                label="Contact number"
                placeholder="6123 4567"
                value={form.values?.contact_phone ?? ""}
                onChange={(next) => form.set("contact_phone", next || null)}
                note=""
              />
            </div>
          )}
        </SettingRow>
      </SettingsCard>
    </SettingsForm>
  );
}
