
import { useEffect, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { autoChildFor, saleStudentFor } from "./singleChild";
import type { ChildOption, Product } from "../types";

type Shared = {
  setBusy: (b: boolean) => void;
  setError: (e: string | null) => void;
  reload: () => void;
  onActivated?: (packageId: string, packageName: string) => void;
  productName?: (productId: string) => string;
  products?: Product[];
  childOptions?: Map<string, ChildOption[]>;
};

export function useSale({
  setBusy,
  setError,
  reload,
  onActivated,
  productName,
  products = [],
  childOptions = new Map(),
}: Shared) {
  const [saleModal, setSaleModal] = useState(false);
  const [saleParent, setSaleParent] = useState("");
  const [saleProduct, setSaleProduct] = useState("");
  const [saleStart, setSaleStart] = useState("");
  const [saleChild, setSaleChild] = useState("");
  const [saleError, setSaleError] = useState<string | null>(null);
  const [carried, setCarried] = useState(false);
  const [carriedStart, setCarriedStart] = useState("");
  const [carriedLessons, setCarriedLessons] = useState("");
  const product = products.find((p) => p.id === saleProduct);
  const saleChildren = childOptions.get(saleParent) ?? [];
  const needsChild = !!product?.single_child;
  const [salePreview, setSalePreview] = useState<
    { total: number; discount: number; payable: number } | null
  >(null);

  useEffect(() => {
    setSaleChild(autoChildFor(childOptions.get(saleParent) ?? []));
    setSaleError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleParent, saleProduct]);

  const studentId = saleStudentFor(product, saleChild);
  useEffect(() => {
    setSaleStart("");
    setSalePreview(null);
    if (!saleModal || !saleParent || !saleProduct) return;
    let stale = false;
    void rpc.fetchSuggestedStart(saleParent, saleProduct, studentId).then((suggested) => {
      if (!stale) setSaleStart((typed) => typed || suggested);
    });
    void rpc.fetchPreviewPrice(saleParent, saleProduct).then((preview) => {
      if (!stale) setSalePreview(preview);
    });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleModal, saleParent, saleProduct, studentId]);

  async function recordSale() {
    if (!saleParent || !saleProduct) return;
    if (needsChild && !studentId) {
      setSaleError("Choose which child this package is for.");
      return;
    }
    setBusy(true);
    setSaleError(null);
    const { data: created, error: err } = await repo.insertPurchase({
      parent_id: saleParent,
      product_id: saleProduct,
      status: "active",
      start_date: saleStart || todayInSg(),
      tenant_id: await rpc.myTenantId(),
      student_id: studentId,
    });
    setBusy(false);
    if (err) {
      if (err.code === "23514") setSaleError(err.message);
      else setError("Could not record the sale.");
      return;
    }
    const soldProduct = saleProduct;
    setSaleModal(false);
    setSaleParent("");
    setSaleProduct("");
    setSaleStart("");
    setSaleChild("");
    reload();
    if (created?.id) onActivated?.(created.id, productName?.(soldProduct) ?? "The package");
  }

  async function recordCarried() {
    if (!saleParent || !saleProduct) return;
    if (needsChild && !studentId) {
      setSaleError("Choose which child this package is for.");
      return;
    }
    const lessons = Number(carriedLessons);
    if (!carriedStart) {
      setSaleError("Choose the date the package originally started.");
      return;
    }
    if (!Number.isInteger(lessons) || lessons < 1 || (product && lessons > product.lesson_count)) {
      setSaleError(`Lessons remaining must be between 1 and ${product?.lesson_count ?? "the package size"}.`);
      return;
    }
    setBusy(true);
    setSaleError(null);
    const { data: createdId, error: err } = await rpc.recordCarriedOverPackage({
      p_parent: saleParent,
      p_product: saleProduct,
      p_original_start: carriedStart,
      p_lessons_remaining: lessons,
      p_student: studentId,
    });
    setBusy(false);
    if (err) {
      if (err.code === "23514") setSaleError(err.message);
      else setError("Could not bring the package in.");
      return;
    }
    const soldProduct = saleProduct;
    setSaleModal(false);
    setSaleParent("");
    setSaleProduct("");
    setSaleStart("");
    setSaleChild("");
    setCarried(false);
    setCarriedStart("");
    setCarriedLessons("");
    reload();
    if (createdId) onActivated?.(String(createdId), productName?.(soldProduct) ?? "The package");
  }

  return {
    saleModal,
    setSaleModal,
    saleParent,
    setSaleParent,
    saleProduct,
    setSaleProduct,
    saleStart,
    setSaleStart,
    salePreview,
    saleChild,
    setSaleChild,
    saleChildren,
    needsChild,
    saleError,
    recordSale,
    carried,
    setCarried,
    carriedStart,
    setCarriedStart,
    carriedLessons,
    setCarriedLessons,
    selectedProduct: product,
    recordCarried,
  };
}

export type SaleForm = ReturnType<typeof useSale>;
