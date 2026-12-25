import Link from "next/link";
import { usePermissions } from "@/components/PermissionsProvider";
import { InfoTip } from "@/components/ui/InfoTip";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, FIELD, NumberField, SettingRow, SettingsCard } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { TermChange } from "@/app/(admin)/classes/ui/TermChange";
import { useTermChange } from "@/app/(admin)/classes/domain/useTermChange";
import { formatSgDate, todayInSg } from "@/lib/lessonDates";
import { COACHES_ASKED_FROM, coachPayExample, coachPaySettings } from "../domain/coachPaySettings";
import { RAIN_PAY } from "../domain/rainPay";

const PAID = { yes: true, no: false } as const;
const yesNo = (pays: boolean) => (pays ? "Yes" : "No");

export function CoachPayForm() {
  const form = useSettingsForm(coachPaySettings);
  const { tenantId } = usePermissions();
  const rain = useTermChange(RAIN_PAY, () => {}, tenantId);
  const v = form.values && { ...form.values, rain_pays_coach: rain.today?.value ?? form.values.rain_pays_coach };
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
        {v && tenantId && (
          <div className="px-4">
            <TermChange
              label="Pay coaches for lessons cancelled by rain" noun="rain pay" longLabel ownerId={tenantId}
              change={rain} readOnly={!form.canEdit} now={yesNo(v.rain_pays_coach)} show={yesNo}
              value={rain.typed === "yes" || rain.typed === "no" ? PAID[rain.typed] : null}
              afterSave="If coach pay was already calculated for these lessons, calculate it again."
            >
              <div>
                <label htmlFor="new-rain-pay" className="mb-1.5 block text-body font-medium text-ink-secondary">Pay for rain</label>
                <select id="new-rain-pay" value={rain.typed} disabled={rain.saving} onChange={(e) => rain.setTyped(e.target.value)} className={`w-full ${FIELD}`}>
                  <option value="">Choose…</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
            </TermChange>
          </div>
        )}
      </SettingsCard>
    </SettingsForm>
  );
}

function PayNotes() {
  return (
    <SettingsCard>
      <div className="space-y-2 px-4 py-3.5 text-body text-ink-secondary">
        <div className="flex items-center">
          <p>Coaches earn pay when anyone attends. If no child came or it rained, the coach is asked if they were there, and Yes pays. They earn no pay if the lesson was cancelled.</p>
          <InfoTip about="lesson pay" text="You can override a single session. Expand a payout to see cover and shadow lessons." />
        </div>
        <p>Coaches are asked about lessons from {formatSgDate(COACHES_ASKED_FROM, { day: "numeric", month: "short", year: "numeric" })}. Before that, the rain setting above decides, and a lesson with every child absent pays nothing.</p>
        <p>Substitutes and shadow coaches earn their own rates. The replaced coach receives no pay for that lesson.</p>
        <p>
          Each coach&apos;s rate is on <Link href="/coaches" className="text-primary underline">Coaches</Link>.
        </p>
      </div>
    </SettingsCard>
  );
}
