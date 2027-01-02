import { NO_END_DATE } from "@/lib/packageCoverage";
import type { Product } from "../types";

export function validityText(product: Pick<Product, "validity_weeks" | "no_expiry">): string {
  if (product.no_expiry) return NO_END_DATE;
  return `${product.validity_weeks} week${product.validity_weeks === 1 ? "" : "s"}`;
}
