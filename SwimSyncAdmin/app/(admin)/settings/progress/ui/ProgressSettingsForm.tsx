import { Example, FIELD, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { InfoTip } from "@/components/ui/InfoTip";
import { progressExample, progressSettings } from "../domain/progressSettings";

export function ProgressSettingsForm() {
  const form = useSettingsForm(progressSettings);
  const v = form.values;
  return (
    <SettingsForm form={form} usedIn={{ href: "/progress", label: "Progress updates" }} notes={v?.on && <SpreadNote />}>
      <Example>{v && progressExample(v)}</Example>
      <SettingsCard>
        <SettingRow label="Ask coaches for updates">
          {(id) => <Switch id={id} checked={v?.on ?? false} onChange={(on) => form.set("on", on)} />}
        </SettingRow>
        {v?.on && (
          <SettingRow label="How often">
            {(id) => (
              <>
                every
                <NumberField id={id} min={1} max={v.unit === "week" ? 52 : 12} value={v.every} onChange={(n) => form.set("every", Number.isNaN(n) ? null : n)} />
                <select
                  aria-label="Weeks or months"
                  value={v.unit}
                  onChange={(e) => form.set("unit", e.target.value === "week" ? "week" : "month")}
                  className={FIELD}
                >
                  <option value="week">{v.every === 1 ? "week" : "weeks"}</option>
                  <option value="month">{v.every === 1 ? "month" : "months"}</option>
                </select>
              </>
            )}
          </SettingRow>
        )}
      </SettingsCard>
    </SettingsForm>
  );
}

function SpreadNote() {
  return (
    <div className="flex items-center text-body text-ink-secondary">
      <p>Saving a change spreads the first round, so no coach gets every child at once.</p>
      <InfoTip
        about="when an update is due"
        text="Each child has their own date. It counts from the last update, or from the day they joined their class if that is later. Substitutes are never asked."
      />
    </div>
  );
}
