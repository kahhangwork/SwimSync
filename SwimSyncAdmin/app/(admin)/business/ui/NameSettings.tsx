import { SettingsForm } from "@/components/settings/SettingsForm";
import { FIELD, SettingRow, SettingsCard } from "@/components/settings/fields";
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
    </SettingsForm>
  );
}
