
import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/Button";
import type { Category, Product } from "../types";

export function CategoriesSection({
  defaultsFailed,
  categoriesFailed,
  catalogueFailed,
  readOnly,
  fallbackReadOnly = readOnly,
  categories,
  activeProducts,
  tenantDefaultProduct,
  busy,
  newCategory,
  setNewCategory,
  addCategory,
  removeCategory,
  setCategoryDefault,
  setCategoryCapacity,
  setAllClassesDefault,
}: {
  defaultsFailed?: boolean;
  categoriesFailed?: boolean;
  catalogueFailed?: boolean;
  readOnly?: boolean;
  fallbackReadOnly?: boolean;
  categories: Category[];
  activeProducts: Product[];
  tenantDefaultProduct: string | null;
  busy: boolean;
  newCategory: string;
  setNewCategory: (v: string) => void;
  addCategory: () => void;
  removeCategory: (c: Category) => void;
  setCategoryDefault: (categoryId: string, productId: string) => void;
  setCategoryCapacity: (categoryId: string, raw: string) => void;
  setAllClassesDefault: (productId: string) => void;
}) {
  return (
    <div className="mb-8">
      <div className="flex items-center mb-3">
        <h2 className="text-headline font-semibold text-ink">Class categories</h2>
        <InfoTip about="default capacity" text="Each class can set a different maximum." />
      </div>
      {!categoriesFailed && !readOnly && <div className="mb-3 flex gap-2">
        <input
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") addCategory();
          }}
          placeholder="Group"
          className="w-64 rounded-control border border-border-strong px-3 py-1.5 text-body"
        />
        <Button onClick={addCategory} disabled={busy || !newCategory.trim()}>
          Add category
        </Button>
      </div>}
      {!categoriesFailed && categories.length > 0 && (
        <ul className="space-y-1">
          {categories.map((c) => {
            const eligible = activeProducts.filter(
              (p) => p.category_id === c.id || p.category_id === null
            );
            return (
              <li
                key={c.id}
                className="flex w-full max-w-[36rem] flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface px-3 py-2 text-body"
              >
                <span className="font-medium text-ink">{c.name}</span>
                <div className="flex items-center gap-2">
                  {!catalogueFailed && <>
                  <label className="text-label text-ink-muted">Default:</label>
                  <select
                    value={c.default_product_id ?? ""}
                    onChange={(e) => setCategoryDefault(c.id, e.target.value)}
                    disabled={readOnly || busy}
                    className="rounded-control border border-border-strong px-2 py-1 text-label"
                  >
                    <option value="">None</option>
                    {eligible.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  </>}
                  <label className="text-label text-ink-muted" htmlFor={`cap-${c.id}`}>
                    Max (blank for no limit):
                  </label>
                  <input
                    key={`${c.id}-${c.default_capacity ?? ""}`}
                    id={`cap-${c.id}`}
                    type="number"
                    min={1}
                    step={1}
                    placeholder="∞"
                    defaultValue={c.default_capacity ?? ""}
                    disabled={readOnly || busy}
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      const cur = c.default_capacity == null ? "" : String(c.default_capacity);
                      if (next !== cur) setCategoryCapacity(c.id, next);
                    }}
                    aria-label={`Max students for ${c.name}`}
                    className="w-14 rounded-control border border-border-strong px-2 py-1 text-label"
                  />
                  <span className="text-label text-ink-muted">
                    {c.class_count} class{c.class_count === 1 ? "" : "es"}
                  </span>
                  {!readOnly && <button
                    onClick={() => removeCategory(c)}
                    disabled={readOnly || busy}
                    className="text-ink-muted hover:text-status-danger-text"
                    aria-label={`Remove ${c.name}`}
                  >
                    &times;
                  </button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!catalogueFailed && !defaultsFailed && <div className="mt-3 flex w-full max-w-[36rem] flex-wrap items-center gap-2 text-body">
        <label className="text-label text-ink-muted">
          All-classes default (fallback):
        </label>
        <select
          value={tenantDefaultProduct ?? ""}
          onChange={(e) => setAllClassesDefault(e.target.value)}
          disabled={fallbackReadOnly || busy}
          className="rounded-control border border-border-strong px-2 py-1 text-label"
        >
          <option value="">None</option>
          {activeProducts
            .filter((p) => p.category_id === null)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      </div>}
    </div>
  );
}
