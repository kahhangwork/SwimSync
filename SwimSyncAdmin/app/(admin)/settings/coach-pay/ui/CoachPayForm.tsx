import Link from "next/link";
import { InfoTip } from "@/components/ui/InfoTip";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { todayInSg } from "@/lib/lessonDates";
import { coachPayExample, coachPaySettings } from "../domain/coachPaySettings";

export function CoachPayForm() {
  const form = useSettingsForm(coachPaySettings);
  const v = form.values;
  return (
    <SettingsForm form={form} usedIn={{ href: "/wages", label: "Monthly pay" }} notes={<PayNotes />}>
      <Example>{v && coachPayExample(v, todayInSg())}</Example>
      <SettingsCard>
        <SettingRow label="Pay coaches on day" hint="Of the following month, from 1 to 28">
          {(id) => (
            <>
              <NumberField id={id} min={1} max={28} value={v?.wage_run_day ?? null} onChange={(day) => form.set("wage_run_day", day)} />
              of the month
            </>
          )}
        </SettingRow>
        <SettingRow label="Pay coaches for lessons cancelled by rain">
          {(id) => <Switch id={id} checked={v?.rain_pays_coach ?? false} onChange={(on) => form.set("rain_pays_coach", on)} />}
        </SettingRow>
      </SettingsCard>
    </SettingsForm>
  );
}

function PayNotes() {
  return (
    <SettingsCard>
      <div className="space-y-2 px-4 py-3.5 text-body text-ink-secondary">
        <div className="flex items-center">
          <p>Coaches earn pay when anyone attends. They earn no pay if everyone is absent or the coach cancels.</p>
          <InfoTip about="lesson pay" text="You can override a single session. Expand a payout to see cover and shadow lessons." />
        </div>
        <p>Substitutes and shadow coaches earn their own rates. The replaced coach receives no pay for that lesson.</p>
        <p>
          Each coach&apos;s rate is on <Link href="/coaches" className="text-primary underline">Coaches</Link>.
        </p>
      </div>
    </SettingsCard>
  );
}
