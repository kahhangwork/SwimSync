import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { check, hoursText, missedLessonsExample, missedLessonSettings } from "../domain/missedLessons";
import type { MissedLessonSettings } from "../types";

export function MissedLessonsForm() {
  const form = useSettingsForm(missedLessonSettings);
  const v = form.values;
  return (
    <SettingsForm form={form} notes={<WhatIsCharged />} confirm={v && !check(v) ? confirmation(v) : null}>
      <Example>{v && missedLessonsExample(v)}</Example>
      <SettingsCard>
        <SettingRow label="Charge for lessons missed without notice">
          {(id) => <Switch id={id} checked={v?.enabled ?? false} onChange={(on) => form.set("enabled", on)} />}
        </SettingRow>
        <SettingRow label="Notice needed" hint={v?.enabled ? "From 1 to 168" : "From 1 to 168. No effect while charging is off"}>
          {(id) => (
            <>
              <NumberField id={id} min={1} max={168} value={v?.notice_hours ?? null} onChange={(n) => form.set("notice_hours", n)} />
              hours before the lesson
            </>
          )}
        </SettingRow>
      </SettingsCard>
    </SettingsForm>
  );
}

function confirmation({ enabled, notice_hours: hours }: MissedLessonSettings) {
  if (!enabled) {
    return {
      title: "Stop charging for missed lessons?",
      action: "Stop charging",
      body: (
        <>
          <p>Lessons that start after you save are free to miss. Lessons already charged stay charged, unless you undo them.</p>
          <p>Packages with no end date come off sale. Families keep the ones they have.</p>
        </>
      ),
    };
  }
  return {
    title: "Charge for missed lessons?",
    action: "Save",
    body: (
      <>
        <p>If a child misses a lesson and you weren&apos;t told at least {hoursText(hours!)} before it starts, the family pays for it.</p>
        <p>If the time to give notice has already passed for a lesson, a miss stays free. Parents see the new rule in the app straight away, so tell them first.</p>
      </>
    ),
  };
}

function WhatIsCharged() {
  return (
    <ul className="list-disc space-y-1 pl-5 text-body text-ink-secondary">
      <li>A family on a package with no end date loses one lesson.</li>
      <li>A family who pays by the lesson pays for one lesson.</li>
      <li>A family on a package with an end date pays nothing. The end date is their limit.</li>
      <li>If the family&apos;s package is used up, a miss is free until the child comes to a lesson they pay for.</li>
      <li>Trials, rained-off lessons and lessons you cancel are never charged.</li>
    </ul>
  );
}
