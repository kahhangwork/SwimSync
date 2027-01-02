
import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/Modal";
import { useLessonReview } from "@/components/LessonReview";
import { Button } from "@/components/Button";
import { money } from "../constants";
import { todayInSg } from "@/lib/lessonDates";
import { validityText } from "../domain/validity";
import type { ParentOption, Product, Purchase } from "../types";
import type { SaleForm } from "../domain/useSale";

export function SaleModal({
  form,
  parents,
  activeProducts,
  busy,
  unavailable = false,
  pending = [],
}: {
  form: SaleForm;
  parents: ParentOption[];
  activeProducts: Product[];
  busy: boolean;
  unavailable?: boolean;
  pending?: Purchase[];
}) {
  const { enabled } = useLessonReview();
  const {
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
    selectedProduct,
    recordCarried,
  } = form;

  const audience = needsChild ? saleChild || null : null;
  const openOffer = pending.find(
    (p) =>
      p.parent_id === saleParent &&
      p.offered_by &&
      !p.paid_claimed_at &&
      !p.superseded_by &&
      (p.student_id ?? null) === audience
  );

  return (
    <Modal
      open={saleModal}
      dismissDisabled={enabled && busy}
      onClose={() => setSaleModal(false)}
      title="Record a sale"
    >
      <p className="mb-4 text-body text-ink-secondary">
        {carried
          ? "For a package the family bought before you started using SwimChapter. Nothing is charged and it adds nothing to Revenue — the family already paid."
          : "For a purchase arranged outside the app. The package becomes active immediately — record it only once the money has arrived."}
      </p>
      {enabled && (
        <p className="mb-4 text-body text-ink-secondary">
          The child keeps their place when the package ends. Lessons can then be charged individually.
          If the child stops, close the enrolment in Students.
        </p>
      )}
      <fieldset className="min-w-0 space-y-4" disabled={enabled && busy}>
        <label className="flex items-start gap-2 text-body text-ink-secondary">
          <input
            type="checkbox"
            checked={carried}
            onChange={(e) => setCarried(e.target.checked)}
            className="mt-1"
            data-testid="sale-carried-toggle"
          />
          <span>
            <span className="font-medium">Existing package (bought before SwimChapter)</span>
            <span className="block text-label text-ink-muted">
              Bring in a package a family is part-way through, with the lessons they have left.
            </span>
          </span>
        </label>
        <div>
          <label className="mb-1 block text-body font-medium text-ink-secondary">
            Parent
          </label>
          <select
            value={saleParent}
            onChange={(e) => setSaleParent(e.target.value)}
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          >
            <option value="">Choose…</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          {carried && (
            <p className="mb-2 text-label text-ink-secondary">
              If you created a package just for this import, retire it afterwards so families cannot buy it.
            </p>
          )}
          <label htmlFor="sale-package" className="inline-block text-body font-medium text-ink-secondary mb-1">Package</label>
          <select id="sale-package"
            value={saleProduct}
            onChange={(e) => setSaleProduct(e.target.value)}
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          >
            <option value="">Choose…</option>
            {activeProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {money(p.lesson_count * p.rate_per_lesson)}
                {p.single_child ? " (one child)" : ""}
              </option>
            ))}
          </select>
        </div>
        {needsChild && saleParent && (
          <div>
            {saleChildren.length === 0 ? (
              <p className="text-body text-status-warning-text">
                This family has no active child at your business yet.
              </p>
            ) : saleChildren.length === 1 ? (
              <p className="text-body text-ink-secondary" data-testid="sale-child-auto">
                For <strong>{saleChildren[0].name}</strong>
              </p>
            ) : (
              <>
                <label className="mb-1 block text-body font-medium text-ink-secondary">
                  Which child is this for?
                </label>
                <select
                  value={saleChild}
                  onChange={(e) => setSaleChild(e.target.value)}
                  className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
                >
                  <option value="">Choose…</option>
                  {saleChildren.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
        {carried ? (
          <>
            <div>
              <label htmlFor="carried-start" className="mb-1 block text-body font-medium text-ink-secondary">
                Original start date
              </label>
              <input
                id="carried-start"
                type="date"
                value={carriedStart}
                max={todayInSg()}
                onChange={(e) => setCarriedStart(e.target.value)}
                className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
              />
              <p className="mt-1 text-label text-ink-muted">
                When the family&rsquo;s package began.{" "}
                {selectedProduct?.no_expiry ? "It has no end date." : <>
                  It expires{" "}
                  {selectedProduct ? validityText(selectedProduct) : "the package's validity"} after
                  this date — use Extend afterwards for any extension you already gave.
                </>}
              </p>
            </div>
            <div>
              <label htmlFor="carried-lessons" className="mb-1 block text-body font-medium text-ink-secondary">
                Lessons remaining{selectedProduct ? ` (of ${selectedProduct.lesson_count})` : ""}
              </label>
              <input
                id="carried-lessons"
                type="number"
                inputMode="numeric"
                min={1}
                max={selectedProduct?.lesson_count}
                value={carriedLessons}
                onChange={(e) => setCarriedLessons(e.target.value)}
                className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
              />
              <p className="mt-1 text-label text-ink-muted" data-testid="carried-help">
                Count what is left as of today, after every lesson before today — including any
                already marked in SwimChapter. Lessons before today never come off this package.
              </p>
            </div>
            {openOffer && (
              <p className="text-body text-status-warning-text" data-testid="carried-offer-warning">
                This family has an open offer{openOffer.reference_number ? ` (${openOffer.reference_number})` : ""}.
                Bringing this package in cancels it.
              </p>
            )}
          </>
        ) : (
        <>
        <div>
          <label htmlFor="sale-start" className="inline-block text-body font-medium text-ink-secondary mb-1">Start date</label>
          <InfoTip about="Start date" text="The suggested date uses the end of the family’s current coverage. You can change it." />
          <input id="sale-start"
            type="date"
            value={saleStart}
            onChange={(e) => setSaleStart(e.target.value)}
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </div>
        {salePreview && (
          <div className="rounded-control bg-ground px-3 py-2 text-body">
            {salePreview.discount > 0 ? (
              <span className="text-ink-secondary">
                Pays <strong>{money(salePreview.payable)}</strong>{" "}
                <span className="text-status-success-text">
                  (−{money(salePreview.discount)} referral discount off{" "}
                  {money(salePreview.total)})
                </span>
              </span>
            ) : (
              <span className="text-ink-secondary">
                Pays <strong>{money(salePreview.payable)}</strong>
              </span>
            )}
          </div>
        )}
        </>
        )}
        {unavailable && (
          <p className="text-body text-status-danger-text" role="alert">
            Sale details are unavailable. Close this form and retry after the package list loads.
          </p>
        )}
        {saleError && (
          <p className="text-body text-status-danger-text" role="alert">
            {saleError}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => setSaleModal(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          {carried ? (
            <Button
              onClick={recordCarried}
              disabled={busy || unavailable || !saleParent || !saleProduct || (needsChild && !saleChild) || !carriedStart || !carriedLessons}
            >
              {enabled ? (busy ? "Reviewing…" : "Review carried-over package") : busy ? "Saving…" : "Bring in package"}
            </Button>
          ) : (
            <Button
              onClick={recordSale}
              disabled={busy || unavailable || !saleParent || !saleProduct || !saleStart || (needsChild && !saleChild)}
            >
              {enabled ? (busy ? "Reviewing…" : "Review sale") : busy ? "Saving…" : "Record sale"}
            </Button>
          )}
        </div>
      </fieldset>
    </Modal>
  );
}
