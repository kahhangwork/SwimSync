import { InfoTip } from "@/components/ui/InfoTip";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { Example, FIELD, NumberField, SettingRow, SettingsCard, Switch } from "@/components/settings/fields";
import { useSettingsForm } from "@/components/settings/useSettingsForm";
import type { DiscountType } from "@/lib/referralDiscount";
import { referralExample, referralSettings } from "../domain/referralSettings";

export function ReferralSettingsForm() {
  const form = useSettingsForm(referralSettings);
  const v = form.values;
  const invoices = form.canEditKey("referral_invoice_enabled");
  return (
    <SettingsForm form={form} usedIn={{ href: "/referrals", label: "Referrals" }} notes={<ReferralNotes />}>
      <Example>{v && referralExample(v)}</Example>
      <SettingsCard>
        <SettingRow label="Let families refer friends">
          {(id) => <Switch id={id} checked={v?.referral_enabled ?? false} onChange={(on) => form.set("referral_enabled", on)} />}
        </SettingRow>
        <SettingRow label="Discount type">
          {(id) => (
            <select
              id={id}
              value={v?.referral_discount_type ?? ""}
              onChange={(e) => form.set("referral_discount_type", (e.target.value || null) as DiscountType | null)}
              className={FIELD}
            >
              <option value="">None</option>
              <option value="percent">Percent off</option>
              <option value="amount">Dollars off</option>
            </select>
          )}
        </SettingRow>
        <SettingRow label="Discount">
          {(id) => (
            <NumberField id={id} min={0} step="any" value={v?.referral_discount_value ?? null} onChange={(n) => form.set("referral_discount_value", n)} />
          )}
        </SettingRow>
        <SettingRow label="Time to use a reward" hint="Leave empty for no limit">
          {(id) => (
            <>
              <NumberField
                id={id}
                min={1}
                placeholder="No limit"
                value={v?.referral_reward_expiry_days ?? null}
                onChange={(n) => form.set("referral_reward_expiry_days", n)}
              />
              days
            </>
          )}
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Monthly invoices">
        <SettingRow
          label="Discount monthly invoices"
          hint="Friends who joined with a code and haven't used their discount get it on their next invoice."
        >
          {(id) => <Switch id={id} disabled={!invoices} checked={v?.referral_invoice_enabled ?? false} onChange={(on) => form.set("referral_invoice_enabled", on)} />}
        </SettingRow>
        <SettingRow label="Monthly invoice discount type">
          {(id) => (
            <select
              id={id}
              disabled={!invoices}
              value={v?.referral_invoice_discount_type ?? ""}
              onChange={(e) => form.set("referral_invoice_discount_type", (e.target.value || null) as DiscountType | null)}
              className={FIELD}
            >
              <option value="">None</option>
              <option value="percent">Percent off</option>
              <option value="amount">Dollars off</option>
            </select>
          )}
        </SettingRow>
        <SettingRow label="Monthly invoice discount">
          {(id) => (
            <NumberField id={id} disabled={!invoices} min={0} step="any" value={v?.referral_invoice_discount_value ?? null} onChange={(n) => form.set("referral_invoice_discount_value", n)} />
          )}
        </SettingRow>
        {!invoices && <p className="px-4 py-3 text-body text-ink-secondary">Changing these needs Edit on both Packages &amp; referrals and Billing.</p>}
      </SettingsCard>
    </SettingsForm>
  );
}

function ReferralNotes() {
  return (
    <div className="flex items-center text-body text-ink-secondary">
      <p>Only the referrer&apos;s reward can run out. A friend&apos;s discount never does.</p>
      <InfoTip about="referral settings" text="You can set a different discount for each package in Packages for sale. On a monthly invoice, only attended lessons are discounted. A referring family with package lessons left gets their discount on their next package." />
    </div>
  );
}
