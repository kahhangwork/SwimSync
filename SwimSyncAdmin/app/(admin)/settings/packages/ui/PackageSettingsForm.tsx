import { useEffect, useRef } from "react";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, FIELD, NumberField, SettingRow, SettingsCard } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import { distinctNames } from "@/lib/packageNames";
import type { Product } from "@/app/(admin)/packages/types";
import { defaultChoices, packageExample, packageSettings } from "../domain/packageSettings";

export function PackageSettingsForm({ products: sold, productsReady, charging, refreshVersion }: {
  products: Product[];
  productsReady: boolean;
  charging: boolean | null;
  refreshVersion: number;
}) {
  const products = distinctNames(sold);
  const form = useSettingsForm(packageSettings(products, charging));
  const { saving, problem, retry } = form;
  const read = useRef(refreshVersion);
  const duringSave = useRef(false);
  useEffect(() => {
    if (read.current === refreshVersion) return;
    if (saving) {
      duringSave.current = true;
      return;
    }
    const saveFailed = duringSave.current && problem !== null;
    duringSave.current = false;
    read.current = refreshVersion;
    if (!saveFailed) void retry();
  }, [refreshVersion, saving, problem, retry]);
  const v = form.values;
  return (
    <SettingsForm form={form} usedIn={{ href: "/packages", label: "Packages" }}>
      <Example>{v && packageExample(v)}</Example>
      <SettingsCard>
        <SettingRow
          label="Default package for all classes"
          hint="Suggested for a renewal when the family's last package is retired and its class type has no default"
        >
          {(id) => (
            <select
              id={id}
              value={v?.default_package_product_id ?? ""}
              onChange={(e) => form.set("default_package_product_id", e.target.value || null)}
              disabled={!productsReady}
              className={FIELD}
            >
              <option value="">None</option>
              {defaultChoices(products, v?.default_package_product_id ?? null, charging).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </SettingRow>
        <SettingRow label="Running low at" hint="Or fewer. Families then show on Students for renewal">
          {(id) => (
            <>
              <NumberField id={id} min={0} value={v?.low_package_lessons ?? null} onChange={(n) => form.set("low_package_lessons", n)} />
              lessons left
            </>
          )}
        </SettingRow>
        <SettingRow label="Or this close to the end date">
          {(id) => (
            <>
              <NumberField id={id} min={0} value={v?.package_expiry_warning_days ?? null} onChange={(n) => form.set("package_expiry_warning_days", n)} />
              days
            </>
          )}
        </SettingRow>
        <SettingRow label="A cancelled holiday adds" hint="To each affected package, from 0 to 90">
          {(id) => (
            <>
              <NumberField id={id} min={0} max={90} value={v?.holiday_extension_days ?? null} onChange={(n) => form.set("holiday_extension_days", n)} />
              days
            </>
          )}
        </SettingRow>
      </SettingsCard>
    </SettingsForm>
  );
}
