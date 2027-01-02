
import { APP_URL } from "@/lib/siteUrls";
import { useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import {
  buildPackageOfferMessage,
  buildWaLink,
  toWaNumber,
} from "@/lib/waMessage";
import type { WaQueueRow } from "@/components/WhatsAppQueue";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { pickOfferProduct } from "./packageOffers";
import { candidateKey, offerStudentFor, productFitsRow } from "./singleChild";
import { money } from "../constants";
import type { CandidateRow, Product } from "../types";

type QueueRow = WaQueueRow & { link: string | null };

type Shared = {
  activeProducts: Product[];
  businessName: string;
  setQueue: (rows: QueueRow[]) => void;
  setError: (e: string | null) => void;
  reload: () => Promise<void>;
};

export function useGenerateOffers({
  activeProducts,
  businessName,
  setQueue,
  setError,
  reload,
}: Shared) {
  const [genModal, setGenModal] = useState(false);
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [genBusy, setGenBusy] = useState(false);
  const [genProgress, setGenProgress] = useState<string | null>(null);

  async function createOneOffer(c: CandidateRow): Promise<QueueRow> {
    const product = activeProducts.find((p) => p.id === c.chosenProduct);
    const { data: offerId, error: err } = await rpc.createPackageOffer({
      p_parent_id: c.parent_id,
      p_product_id: c.chosenProduct,
      p_start_date: c.chosenStart || todayInSg(),
      p_student_id: offerStudentFor(c, product),
    });
    if (err || !offerId) {
      throw new Error(err?.message ?? "offer failed");
    }

    const { data: row } = await repo.loadOfferRow(offerId as string);

    rpc
      .invokePackageEmail({ type: "offered", package_id: offerId })
      .catch(() => {});

    const waNumber = toWaNumber(c.parent_phone);
    const payUrl = row?.public_token
      ? `${APP_URL}/package/${row.public_token}`
      : "";
    const waLink =
      waNumber && row
        ? buildWaLink(
            waNumber,
            buildPackageOfferMessage({
              businessName,
              childrenNames: c.children ? c.children.split(", ") : [],
              packageName: row.name as string,
              lessons: Number(row.lesson_count),
              price: Number(row.amount_payable),
              reference: (row.reference_number as string) ?? "",
              link: payUrl,
            })
          )
        : null;

    return {
      id: offerId as string,
      parentName: c.parent_name,
      subtitle: c.children,
      meta: row
        ? `${row.name} · ${money(Number(row.amount_payable))}`
        : null,
      waNumber,
      rawPhone: c.parent_phone,
      openedStamp: null,
      link: waLink,
    };
  }

  async function openGenerateAll() {
    setGenBusy(true);
    setError(null);
    const { data, error: err } = await rpc.renewalCandidates();
    setGenBusy(false);
    if (err) {
      setError("Could not load renewal candidates.");
      return;
    }
    const rows: CandidateRow[] = await Promise.all(
      (data ?? []).map(async (r) => {
        const row = { student_id: r.student_id ?? null };
        const fits = (id: string | null | undefined) => {
          const p = activeProducts.find((x) => x.id === id);
          return id && p && productFitsRow(row, p) ? id : null;
        };
        const suggested =
          fits(r.suggested_product_id) ??
          fits(pickOfferProduct(
            r.original_product_id
              ? {
                  productId: r.original_product_id,
                  isActive: activeProducts.some(
                    (p) => p.id === r.original_product_id
                  ),
                }
              : null,
            null,
            null
          )) ??
          "";
        const start = suggested
          ? await rpc.fetchSuggestedStart(
              r.parent_id,
              suggested,
              offerStudentFor(row, activeProducts.find((p) => p.id === suggested))
            )
          : todayInSg();
        const preview = suggested
          ? await rpc.fetchPreviewPrice(r.parent_id, suggested)
          : null;
        return {
          parent_id: r.parent_id,
          parent_name: r.parent_name ?? "Unknown",
          parent_phone: r.parent_phone ?? null,
          children: r.children ?? null,
          package_name: r.package_name ?? null,
          lessons_left: r.lessons_left ?? null,
          expires_on: r.expires_on ?? null,
          expired_days_ago: r.expired_days_ago ?? null,
          original_product_id: r.original_product_id ?? null,
          suggested_product_id: suggested || null,
          has_open_offer: !!r.has_open_offer,
          student_id: row.student_id,
          chosenProduct: suggested,
          chosenStart: start,
          include: !!suggested && !r.has_open_offer,
          previewTotal: preview?.total ?? null,
          previewDiscount: preview?.discount ?? null,
          previewPayable: preview?.payable ?? null,
        };
      })
    );
    setCandidates(rows);
    setGenModal(true);
  }

  async function confirmGenerateAll() {
    setGenBusy(true);
    const created: QueueRow[] = [];
    const failed: string[] = [];
    const chosen = candidates.filter((c) => c.include && c.chosenProduct);
    for (let i = 0; i < chosen.length; i++) {
      setGenProgress(`Creating offer ${i + 1} of ${chosen.length}…`);
      try {
        created.push(await createOneOffer(chosen[i]));
      } catch (e) {
        failed.push(`${chosen[i].parent_name} (${e instanceof Error ? e.message : String(e)})`);
      }
    }
    setGenProgress(null);
    setGenBusy(false);
    setGenModal(false);
    setQueue(created);
    await reload();
    if (failed.length > 0) {
      setError(
        `${failed.length} of ${chosen.length} offers could not be created: ${failed.join(", ")}. Generate renewal offers again to retry.`
      );
    }
  }

  function toggleInclude(key: string, checked: boolean) {
    setCandidates((prev) =>
      prev.map((r) => (candidateKey(r) === key ? { ...r, include: checked } : r))
    );
  }

  function changeCandidateProduct(key: string, productId: string) {
    const c = candidates.find((r) => candidateKey(r) === key);
    if (!c) return;
    setCandidates((prev) =>
      prev.map((r) =>
        candidateKey(r) === key
          ? { ...r, chosenProduct: productId, previewPayable: null,
              previewDiscount: null, previewTotal: null }
          : r
      )
    );
    if (productId) {
      rpc.fetchPreviewPrice(c.parent_id, productId).then((pv) =>
        setCandidates((prev) =>
          prev.map((r) =>
            candidateKey(r) === key && r.chosenProduct === productId
              ? { ...r, previewTotal: pv?.total ?? null,
                  previewDiscount: pv?.discount ?? null,
                  previewPayable: pv?.payable ?? null }
              : r
          )
        )
      );
    }
  }

  function changeCandidateStart(key: string, value: string) {
    setCandidates((prev) =>
      prev.map((r) => (candidateKey(r) === key ? { ...r, chosenStart: value } : r))
    );
  }

  return {
    genModal,
    setGenModal,
    candidates,
    genBusy,
    genProgress,
    openGenerateAll,
    confirmGenerateAll,
    toggleInclude,
    changeCandidateProduct,
    changeCandidateStart,
  };
}

export type GenerateOffers = ReturnType<typeof useGenerateOffers>;
