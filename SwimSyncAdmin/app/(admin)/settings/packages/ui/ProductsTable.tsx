
import { InfoTip } from "@/components/ui/InfoTip";
import { useState } from "react";
import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { money } from "@/app/(admin)/packages/constants";
import { validityText } from "@/app/(admin)/packages/domain/validity";
import { ListCount } from "@/components/ListCount";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useProductsTable } from "../domain/useProductsTable";
import type { Product, ProductColumn } from "@/app/(admin)/packages/types";

const columns = [
  { key: "name", label: "Package" }, { key: "category_name", label: "Valid for" },
  { key: "kind", label: "Who can use it" }, { key: "lesson_count", label: "Lessons" },
  { key: "rate_per_lesson", label: "Rate" }, { key: "price", label: "Price" },
  { key: "validity_weeks", label: "Validity" }, { key: "holder_count", label: "Held by" },
] satisfies { key: ProductColumn; label: string }[];

export function ProductsTable({
  products,
  canEdit,
  refreshVersion = 0,
  catalogueFailed,
  reloadAll,
  loading,
  busy,
  setProductActive,
  setProductSingleChild,
  openProductModal,
}: {
  products: Product[];
  canEdit: boolean;
  refreshVersion?: number;
  catalogueFailed?: boolean;
  reloadAll?: () => Promise<void>;
  loading: boolean;
  busy: boolean;
  setProductActive: (p: Product, active: boolean) => void;
  setProductSingleChild?: (p: Product, singleChild: boolean) => void;
  openProductModal?: () => void;
}) {
  const [retiring, setRetiring] = useState<Product | null>(null);
  const [flipping, setFlipping] = useState<Product | null>(null);
  const list = useProductsTable(products, refreshVersion);
  const { query, page, sort: productSort } = list;
  const narrowed = !!query.search || Object.keys(query.filters).length > 0;

  return (
    <div className="mb-8">
      <div className="mb-3 flex flex-wrap items-center">
        <h2 className="text-headline font-semibold text-ink">What you sell</h2>
        <InfoTip about="package terms" text="Lesson count, rate and validity are fixed. To change the price, retire this package and create another. Existing purchases keep their terms. Renewals use the new terms." />
        {canEdit && <Button className="ml-auto" disabled={!openProductModal} onClick={openProductModal}>Add package</Button>}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search packages"
          placeholder="Search packages…"
          value={query.search}
          onChange={event => list.change({ search: event.target.value })}
          className="h-9 w-56 rounded-control border border-border-strong bg-surface px-3 text-body placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <label className="inline-flex h-9 items-center gap-2 px-1 text-body text-ink-secondary">
          <input type="checkbox" checked={list.showRetired} onChange={list.toggleRetired} />
          Show retired
        </label>
        <TableFilters columns={columns} filters={query.filters} loadChoices={list.loadChoices}
          narrowed={narrowed || list.showRetired} onChange={list.setFilters} onClear={list.clearAll} />
      </div>
      {!loading && catalogueFailed && !list.error && (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load packages for forms. <Button variant="ghost" onClick={reloadAll}>Retry</Button>
        </div>
      )}
      <div className="mb-2 min-h-5">
        <ListCount noun="packages" total={loading || list.pending ? undefined : page?.scopeTotal}
          shown={page?.total} narrowed={narrowed || !list.showRetired} />
      </div>
      {loading || (list.pending && !list.total) ? (
        <p className="text-body text-ink-muted">Loading…</p>
      ) : list.error ? (
        <div role="alert" className="text-body text-status-danger-text">
          Could not load the package catalogue. <Button variant="ghost" onClick={reloadAll ?? list.reload}>Retry</Button>
        </div>
      ) : page?.scopeTotal === 0 ? (
        <div className="rounded-control border border-border bg-surface p-8 text-center">
          <p className="font-medium text-ink">No packages defined</p>
          <p className="mt-1 text-body text-ink-muted">
            A package is N lessons at a locked rate — e.g. 10 lessons at
            S$40, valid 12 weeks. Parents request one from the app and pay
            by PayNow; families without one simply stay on monthly invoices.
          </p>
        </div>
      ) : page?.total === 0 ? (
        <p className="text-body text-ink-muted">
          {narrowed ? "No packages match these filters." : "No active packages."}
          {!list.showRetired && " Select Show retired to include previous packages."}
        </p>
      ) : (
        <Table>
          <Thead>
            <Th sort={productSort} sortKey="name">Package</Th>
            <Th sort={productSort} sortKey="category_name">Valid for</Th>
            <Th sort={productSort} sortKey="kind">Who can use it</Th>
            <Th sort={productSort} sortKey="lesson_count" firstDir="desc">Lessons</Th>
            <Th sort={productSort} sortKey="rate_per_lesson" firstDir="desc" className="text-right">Rate</Th>
            <Th sort={productSort} sortKey="price" firstDir="desc" className="text-right">Price</Th>
            <Th sort={productSort} sortKey="validity_weeks" firstDir="desc">Validity</Th>
            <Th sort={productSort} sortKey="holder_count" firstDir="desc">Held by</Th>
            {canEdit && <Th>&nbsp;</Th>}
          </Thead>
          <Tbody>
            {list.pending ? <Tr><Td colSpan={canEdit ? 9 : 8}>Loading…</Td></Tr> : page?.rows.map((p) => (
              <Tr key={p.id} className={p.is_active ? "" : "opacity-50"}>
                <Td className="font-medium text-ink">
                  {p.name}
                  {!p.is_active && (
                    <span className="ml-2 font-normal text-ink-muted">
                      retired
                    </span>
                  )}
                </Td>
                <Td>
                  {p.category_name ?? "All classes"}
                </Td>
                <Td>
                  {p.single_child ? "One child only" : "Shared across siblings"}
                  {canEdit && setProductSingleChild && (
                    <button
                      onClick={() => setFlipping(p)}
                      disabled={busy}
                      className="ml-2 font-medium text-primary underline disabled:opacity-50"
                    >
                      Change
                    </button>
                  )}
                </Td>
                <Td>{p.lesson_count}</Td>
                <Td className="text-right tabular-nums">{money(p.rate_per_lesson)}</Td>
                <Td className="text-right tabular-nums text-ink">
                  {money(p.lesson_count * p.rate_per_lesson)}
                </Td>
                <Td>
                  {validityText(p)}
                </Td>
                <Td>{p.holder_count}</Td>
                {canEdit && (
                  <Td>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => p.is_active ? setRetiring(p) : setProductActive(p, true)}
                      disabled={busy}
                    >
                      {p.is_active ? "Retire" : "Reoffer"}
                    </Button>
                  </Td>
                )}
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}
      {!loading && !list.error && (
        <TablePager offset={query.offset} limit={query.limit} total={list.total}
          pending={list.pending} disabled={list.pending} onOffset={list.setOffset} />
      )}
      <Modal open={canEdit && !!retiring} onClose={() => setRetiring(null)} title="Retire this package?">
        {canEdit && retiring && (
          <div className="space-y-4">
            <p className="break-words text-body text-ink-secondary">
              <strong>{retiring.name}</strong> · {retiring.category_name ?? "All classes"} · {retiring.lesson_count} lesson{retiring.lesson_count === 1 ? "" : "s"}
              {" · "}{money(retiring.lesson_count * retiring.rate_per_lesson)} · {validityText(retiring)}
            </p>
            <p className="text-body text-ink-secondary">
              This package will no longer be available for new sales. Existing purchases keep their terms.
              Select Show retired to offer it again.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRetiring(null)}>Keep it</Button>
              <Button variant="danger" disabled={busy} onClick={() => {
                setProductActive(retiring, false);
                setRetiring(null);
              }}>Retire package</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal
        open={canEdit && !!setProductSingleChild && flipping !== null}
        onClose={() => setFlipping(null)}
        title={flipping?.single_child ? "Make it shared across siblings?" : "Make it one child only?"}
      >
        {canEdit && setProductSingleChild && flipping && (
          <div className="space-y-4">
            <p className="text-body text-ink-secondary">
              {flipping.name} becomes{" "}
              <strong>{flipping.single_child ? "shared across siblings" : "one child only"}</strong>.
            </p>
            <p className="text-body text-ink-secondary">
              Applies to new sales only — packages already sold keep their terms.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFlipping(null)} disabled={busy}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setProductSingleChild(flipping, !flipping.single_child);
                  setFlipping(null);
                }}
                disabled={busy}
              >
                Change
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
