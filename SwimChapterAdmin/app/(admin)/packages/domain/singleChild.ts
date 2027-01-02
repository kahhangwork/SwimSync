
import type { CandidateRow, ChildOption, Product } from "../types";

export function saleStudentFor(
  product: Pick<Product, "single_child"> | undefined,
  childId: string
): string | null {
  if (!product?.single_child) return null;
  return childId || null;
}

export function autoChildFor(children: ChildOption[]): string {
  return children.length === 1 ? children[0].id : "";
}

export function candidateKey(row: Pick<CandidateRow, "parent_id" | "student_id">): string {
  return `${row.parent_id}:${row.student_id ?? "family"}`;
}

export function productFitsRow(
  row: Pick<CandidateRow, "student_id">,
  product: Pick<Product, "single_child">
): boolean {
  return row.student_id ? product.single_child : !product.single_child;
}

export function offerStudentFor(
  row: Pick<CandidateRow, "student_id">,
  product: Pick<Product, "single_child"> | undefined
): string | null {
  if (!product?.single_child) return null;
  return row.student_id ?? null;
}
