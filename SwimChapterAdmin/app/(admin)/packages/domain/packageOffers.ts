
export function defaultConfirmStart(
  rowStart: string | null,
  suggested: string,
): string {
  return rowStart ?? suggested;
}

export interface OfferProductCandidate {
  productId: string;
  isActive: boolean;
}

export function pickOfferProduct(
  original: OfferProductCandidate | null,
  categoryDefaultId: string | null,
  allClassesDefaultId: string | null,
): string | null {
  if (original && original.isActive) return original.productId;
  return categoryDefaultId ?? allClassesDefaultId ?? null;
}
