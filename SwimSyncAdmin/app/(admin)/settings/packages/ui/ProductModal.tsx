
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { discountLabel } from "@/lib/referralDiscount";
import { money } from "@/app/(admin)/packages/constants";
import type { Category } from "@/app/(admin)/packages/types";
import type { ProductForm } from "../domain/useProductForm";
import type { TenantReferral } from "../types";

export function ProductModal({
  form,
  categories,
  tenantReferral,
  charging,
  busy,
}: {
  form: ProductForm;
  categories: Category[];
  tenantReferral: TenantReferral;
  charging: boolean;
  busy: boolean;
}) {
  const {
    productModal,
    setProductModal,
    pName,
    setPName,
    pCategory,
    setPCategory,
    pLessons,
    setPLessons,
    pRate,
    setPRate,
    pWeeks,
    setPWeeks,
    pNoEnd,
    setPNoEnd,
    pSingleChild,
    setPSingleChild,
    pRefOverride,
    setPRefOverride,
    pRefType,
    setPRefType,
    pRefValue,
    setPRefValue,
    formError,
    saveProduct,
  } = form;

  return (
    <Modal
      open={productModal}
      onClose={() => setProductModal(false)}
      title="Add package"
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-body font-medium text-ink-secondary">
            Name
          </label>
          <input
            value={pName}
            onChange={(e) => setPName(e.target.value)}
            placeholder="10 Group Lessons"
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </div>
        <div>
          <label className="mb-1 block text-body font-medium text-ink-secondary">
            Valid for
          </label>
          <select
            value={pCategory}
            onChange={(e) => setPCategory(e.target.value)}
            className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
          >
            <option value="">All classes</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} classes only
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-body font-medium text-ink-secondary">
              Lessons
            </label>
            <input
              value={pLessons}
              onChange={(e) => setPLessons(e.target.value)}
              inputMode="numeric"
              placeholder="10"
              className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
            />
          </div>
          <div>
            <label className="mb-1 block text-body font-medium text-ink-secondary">
              Rate (S$)
            </label>
            <input
              value={pRate}
              onChange={(e) => setPRate(e.target.value)}
              inputMode="decimal"
              placeholder="40"
              className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
            />
          </div>
        </div>
        {pLessons && pRate && Number(pLessons) > 0 && Number(pRate) > 0 && (
          <p className="text-body text-ink-secondary">
            Sells for{" "}
            <strong>{money(Number(pLessons) * Number(pRate))}</strong> —{" "}
            {pLessons} lessons at {money(Number(pRate))} each.
          </p>
        )}

        {charging ? (
          <fieldset>
            <legend className="mb-1 block text-body font-medium text-ink-secondary">End date</legend>
            <div className="flex flex-col gap-1 text-body text-ink-secondary">
              <label className="flex items-center gap-2">
                <input type="radio" name="end-date" checked={!pNoEnd} onChange={() => setPNoEnd(false)} />
                Ends after a number of weeks
              </label>
              {!pNoEnd && (
                <label className="ml-6 flex items-center gap-2">
                  <input
                    value={pWeeks}
                    onChange={(e) => setPWeeks(e.target.value)}
                    inputMode="numeric"
                    aria-label="Weeks valid"
                    className="w-20 rounded-control border border-border-strong px-3 py-2 text-body"
                  />
                  weeks
                </label>
              )}
              <label className="flex items-center gap-2">
                <input type="radio" name="end-date" checked={pNoEnd} onChange={() => setPNoEnd(true)} />
                No end date
              </label>
            </div>
            <p className="mt-1 text-label text-ink-muted">
              {pNoEnd
                ? "Each lesson missed without notice uses 1 lesson. Families who buy it keep it without an end date."
                : "A missed lesson never uses a lesson from this package."}
            </p>
          </fieldset>
        ) : (
          <div>
            <label htmlFor="weeks-valid" className="mb-1 block text-body font-medium text-ink-secondary">
              Weeks valid
            </label>
            <input
              id="weeks-valid"
              value={pWeeks}
              onChange={(e) => setPWeeks(e.target.value)}
              inputMode="numeric"
              className="w-full rounded-control border border-border-strong px-3 py-2 text-body"
            />
          </div>
        )}

        <fieldset>
          <legend className="mb-1 block text-body font-medium text-ink-secondary">
            Who can use it
          </legend>
          <div className="flex flex-col gap-1 text-body text-ink-secondary">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="who-can-use"
                checked={!pSingleChild}
                onChange={() => setPSingleChild(false)}
              />
              Shared across siblings
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="who-can-use"
                checked={pSingleChild}
                onChange={() => setPSingleChild(true)}
              />
              One child only
            </label>
          </div>
          <p className="mt-1 text-label text-ink-muted">
            {pSingleChild
              ? "Bought for one named child — a sibling's lessons are billed ad-hoc."
              : "Any of the family's children can use its lessons."}
          </p>
        </fieldset>

        <div className="rounded-card border border-border p-3">
          <label className="flex items-center gap-2 text-body font-medium text-ink-secondary">
            <input
              type="checkbox"
              checked={pRefOverride}
              onChange={(e) => setPRefOverride(e.target.checked)}
            />
            Override referral discount
          </label>
          {!pRefOverride ? (
            <p className="mt-1 text-label text-ink-muted">
              {tenantReferral.enabled && tenantReferral.type
                ? `Uses your usual referral discount (${discountLabel(tenantReferral.type, tenantReferral.value ?? 0)}).`
                : "Referrals are off, or no usual discount is set. No discount applies."}
            </p>
          ) : (
            <div className="mt-2 flex items-end gap-2">
              <select
                value={pRefType}
                onChange={(e) => setPRefType(e.target.value as "percent" | "amount")}
                className="rounded-control border border-border-strong px-2 py-1 text-body"
              >
                <option value="percent">Percent (%)</option>
                <option value="amount">Fixed (S$)</option>
              </select>
              <input
                value={pRefValue}
                onChange={(e) => setPRefValue(e.target.value)}
                inputMode="numeric"
                placeholder="0"
                className="w-24 rounded-control border border-border-strong px-2 py-1 text-body"
              />
              <span className="text-label text-ink-muted">
                0 = no referral discount on this product.
              </span>
            </div>
          )}
        </div>

        <p className="text-label text-ink-secondary">
          Once created, the lesson count, rate and validity are fixed. To change them, retire the package and create another.
        </p>
        {formError && <p className="text-body text-status-danger-text">{formError}</p>}
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => setProductModal(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button onClick={saveProduct} disabled={busy}>
            {busy ? "Saving…" : "Create package"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
