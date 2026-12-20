import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import type { DiscountType } from "@/lib/referralDiscount";
import type { Settings } from "../types";

export function SettingsSection({
  settings,
  setSettings,
  saving,
  onSave,
}: {
  settings: Settings;
  setSettings: (s: Settings) => void;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <section className="mb-8 rounded-card border border-border bg-surface p-5">
      <div className="flex items-center mb-3">
        <h2 className="text-headline font-semibold text-ink">Programme settings</h2>
        <InfoTip about="referral settings" text="The referrer’s reward can expire. A friend’s first-package discount never expires. You can set a different discount for each product on Packages." />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 text-body">
          <input
            type="checkbox"
            checked={settings.referral_enabled}
            onChange={(e) => setSettings({ ...settings, referral_enabled: e.target.checked })}
          />
          <span className="font-medium text-ink-secondary">Referrals enabled</span>
        </label>

        <div>
          <div className="text-label font-semibold text-ink-muted mb-1">Discount type</div>
          <select
            value={settings.referral_discount_type ?? ""}
            onChange={(e) => setSettings({
              ...settings,
              referral_discount_type: (e.target.value || null) as DiscountType | null,
            })}
            className="rounded-control border border-border-strong px-3 py-2 text-body"
          >
            <option value="">—</option>
            <option value="percent">Percent (%)</option>
            <option value="amount">Fixed (S$)</option>
          </select>
        </div>

        <div>
          <div className="text-label font-semibold text-ink-muted mb-1">Value</div>
          <input
            type="number"
            min={0}
            value={settings.referral_discount_value ?? ""}
            onChange={(e) => setSettings({
              ...settings,
              referral_discount_value: e.target.value === "" ? null : Number(e.target.value),
            })}
            className="w-24 rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </div>

        <div>
          <div className="text-label font-semibold text-ink-muted mb-1">
            Referrer reward expires (days)
          </div>
          <input
            type="number"
            min={1}
            placeholder="never"
            value={settings.referral_reward_expiry_days ?? ""}
            onChange={(e) => setSettings({
              ...settings,
              referral_reward_expiry_days: e.target.value === "" ? null : Number(e.target.value),
            })}
            className="w-28 rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </div>

        <Button onClick={onSave} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </section>
  );
}
