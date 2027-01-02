import type { DiscountType } from "@/lib/referralDiscount";

export type PackageSettings = {
  default_package_product_id: string | null;
  low_package_lessons: number | null;
  package_expiry_warning_days: number | null;
  holiday_extension_days: number | null;
};

export type TenantReferral = {
  enabled: boolean;
  type: DiscountType | null;
  value: number | null;
};
