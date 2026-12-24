import { Example, FIELD, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { InfoTip } from "@/components/ui/InfoTip";
import { OFF, packSchedule, progressExample, progressSettings, readSchedule } from "../domain/progressSettings";

export function ProgressSettingsForm() {
  const form = useSettingsForm(progressSettings);
  const v = form.values;
  const on = v && readSchedule(v.schedule);
  return (
    <SettingsForm form={form} usedIn={{ href: "/progress", label: "Progress updates" }} notes={on && <SpreadNote />}>
      <Example>{v && progressExample(v)}</Example>
      <SettingsCard>
        <SettingRow label="Ask coaches for updates">
          {(id) => <Switch id={id} checked={!!on} onChange={(next) => form.set("schedule", next && v ? v.whenOn : OFF)} />}
        </SettingRow>
        {on && (
          <SettingRow label="How often">
            {(id) => (
              <>
                every
                <NumberField id={id} min={1} max={on.unit === "week" ? 52 : 12} value={on.every} onChange={(n) => form.set("schedule", packSchedule({ ...on, every: Number.isNaN(n) ? null : n }))} />
                <select
                  aria-label="Weeks or months"
                  value={on.unit}
                  onChange={(e) => form.set("schedule", packSchedule({ ...on, unit: e.target.value === "week" ? "week" : "month" }))}
                  className={FIELD}
                >
                  <option value="week">{on.every === 1 ? "week" : "weeks"}</option>
                  <option value="month">{on.every === 1 ? "month" : "months"}</option>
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
