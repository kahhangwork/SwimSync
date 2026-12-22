import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { loadBusinessName, saveBusinessName } from "../dao/business.repo";

export type BusinessSettings = { display_name: string };

export const businessSettings: SettingsSpec<BusinessSettings> = {
  id: "business",
  area: "profile",
  labels: { display_name: "Business name" },
  groups: [["display_name"]],
  check: ({ display_name }) => (display_name.trim() ? null : "Enter a business name."),
  describe: (_key, value) => value,
  load: loadBusinessName,
  save: (tenantId, patch, seen) => saveBusinessName(tenantId, { display_name: patch.display_name?.trim() }, seen),
};
