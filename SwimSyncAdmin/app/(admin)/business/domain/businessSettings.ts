import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { contactNumber, displayPhone } from "@/lib/contactPhone";
import { loadBusinessProfile, saveBusinessProfile } from "../dao/business.repo";

export type BusinessSettings = { display_name: string; contact_phone: string | null };

export const businessSettings: SettingsSpec<BusinessSettings> = {
  id: "business",
  area: "profile",
  labels: { display_name: "Business name", contact_phone: "Contact number" },
  groups: [["display_name"], ["contact_phone"]],
  check: ({ display_name, contact_phone }) => {
    if (!display_name.trim()) return "Enter a business name.";
    return contact_phone && !contactNumber(contact_phone) ? "Enter a full contact number, or leave it empty." : null;
  },
  describe: (key, value) => (key === "contact_phone" && value ? displayPhone(value) : value || "None"),
  load: loadBusinessProfile,
  save: (tenantId, patch, seen) => {
    const next = { ...patch };
    if (next.display_name !== undefined) next.display_name = next.display_name.trim();
    return saveBusinessProfile(tenantId, next, seen);
  },
};
