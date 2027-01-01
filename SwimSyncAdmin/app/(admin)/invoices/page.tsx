"use client";

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TablePager } from "@/components/TablePager";
import { NotReceivedModal, NotReceivedSaved } from "@/components/NotReceived";
import { PageHeader } from "@/components/PageHeader";
import { useInvoiceList } from "./domain/useInvoiceList";
import { useTenantBilling } from "./domain/useTenantBilling";
import { useUnclaimed } from "./domain/useUnclaimed";
import { useUnpriced } from "./domain/useUnpriced";
import { useOrphans } from "./domain/useOrphans";
import { usePendingDebits } from "./domain/usePendingDebits";
import { useGenerate } from "./domain/useGenerate";
import { useBillingMonths } from "./domain/useBillingMonths";
import { useCloseMonth } from "./domain/useCloseMonth";
import { generateBlockedReason } from "./domain/generateBlockedReason";
import { OutstandingCards } from "./ui/OutstandingCards";
import { InvoiceToolbar } from "./ui/InvoiceToolbar";
import { InvoiceTable } from "./ui/InvoiceTable";
import { UnclaimedModal } from "./ui/UnclaimedModal";
import { useLessonReview } from "@/components/LessonReview";
import { FamilyReviews } from "./ui/FamilyReviews";
import { OrphanReport } from "./ui/OrphanReport";
import { PendingDebits } from "./ui/PendingDebits";
import { CloseMonthCard } from "./ui/CloseMonthCard";
import { BillingMonthsCard } from "./ui/BillingMonthsCard";
import { ConfirmGenerateModal } from "./ui/ConfirmGenerateModal";
import { BlockedLessonsModal } from "./ui/BlockedLessonsModal";
import { UnpricedClassesModal } from "./ui/UnpricedClassesModal";
import { ReminderQueue } from "./ui/ReminderQueue";
import { ChangeDueDateModal } from "./ui/ChangeDueDateModal";
import { useInvoiceAccess } from "./domain/useInvoiceAccess";
import { STATUS_FILTERS, UNPAID } from "./constants";

export default function InvoicesPage() {
  return (
    <Suspense fallback={<div className="text-body text-ink-muted">Loading…</div>}>
      <InvoicesInner />
    </Suspense>
  );
}

function InvoicesInner() {
  const asked = useSearchParams().get("status")?.toLowerCase();
  const { enabled } = useLessonReview();
  const list = useInvoiceList();
  const tenant = useTenantBilling();
  const { tenantId, isPlatformAdmin, businessName } = tenant;
  const { canReviewFamilies, canChangeDue, canMarkNotReceived, canSetPrice } = useInvoiceAccess(isPlatformAdmin);
  const tenantNow = useRef(tenantId);
  useLayoutEffect(() => { tenantNow.current = tenantId; }, [tenantId]);
  const unclaimed = useUnclaimed(tenantId);
  const orphans = useOrphans(tenantId);
  const debits = usePendingDebits(tenantId);
  const months = useBillingMonths();
  const [lookingUp, setLookingUp] = useState(false);
  const unpriced = useUnpriced();
  const generate = useGenerate({
    tenantId,
    setUnclaimed: unclaimed.setUnclaimed,
    setUnpriced: unpriced.setUnpriced,
    afterGenerate: async () => {
      list.load();
      if (tenantId) await debits.loadPendingDebits(tenantId);
    },
    afterAnyRun: () => {
      const school = tenantNow.current;
      if (!school) return;
      void months.load(school);
      void orphans.loadOrphans(school);
    },
  });

  useEffect(() => {
    const status = STATUS_FILTERS.find((name) => name.toLowerCase() === asked);
    if (status) list.setStatusFilter(status);
    tenant.loadTenant().then((tid) => {
      if (tid) {
        orphans.loadOrphans(tid);
        debits.loadPendingDebits(tid);
        months.load(tid);
      }
    });
  }, []);

  const close = useCloseMonth({
    rows: months.rows,
    rowsLoaded: months.loaded,
    rowsFailed: Boolean(months.loadError),
    genMonth: generate.genMonth,
    setGenMonth: generate.setGenMonth,
    latestBillableMonth: generate.latestBillableMonth,
    generating: generate.generating,
    dialogOpen: lookingUp || generate.showConfirm || unclaimed.unclaimed.length > 0 || generate.blockedLessons.length > 0 || unpriced.unpriced.length > 0,
    tenantId,
  });
  const blocked = generateBlockedReason(months.rows, close.month);
  const blockedReason = blocked && {
    monthLabel: blocked.monthLabel,
    count: blocked.blocking.length,
    onReview: () => generate.setBlockedLessons(blocked.blocking),
  };

  return (
    <div>
      <PageHeader title="Monthly invoices" />

      {isPlatformAdmin && !tenantId && (
        <div className="mb-5 rounded-card border border-status-warning-border bg-status-warning-bg p-4 text-body text-status-warning-text">
          <strong>Platform admin.</strong> Invoice generation runs for one
          business at a time, and your account is not attached to one. Sign in
          as that business&rsquo;s admin to generate their invoices.
        </div>
      )}

      <CloseMonthCard
        close={close}
        latestBillableMonth={generate.latestBillableMonth}
        generating={generate.generating}
        onGenerate={generate.openConfirm}
        genResult={generate.genResult}
        blockedReason={blockedReason}
      >
        <BillingMonthsCard
          rows={months.rows}
          loaded={months.loaded}
          loadError={months.loadError}
          showAll={months.showAll}
          setShowAll={months.setShowAll}
          expanded={months.expanded}
          setExpanded={months.setExpanded}
          staleNote={months.staleNote}
          onSelectMonth={close.pick}
          onOpenUnclaimed={async (row) => {
            if (close.locked) return;
            setLookingUp(true);
            try {
              await months.openUnclaimed(row, close.pick, unclaimed.setUnclaimed);
            } finally {
              setLookingUp(false);
            }
          }}
          onOpenBlocked={(row) => {
            if (close.locked) return;
            close.pick(row.month);
            generate.setBlockedLessons(row.recentRuns[0]?.blocking ?? []);
          }}
          recordedLater={orphans.orphans}
          undelivered={months.undelivered}
          undeliveredError={months.undeliveredError}
          resendingInvoice={months.resendingInvoice}
          resendInvoiceError={months.resendInvoiceError}
          onResendInvoice={months.resendInvoice}
        />
      </CloseMonthCard>

      <PendingDebits
        pendingDebits={debits.pendingDebits}
        writingOff={debits.writingOff}
        pendingDebitError={debits.pendingDebitError}
        onWriteOff={debits.handleWriteOff}
      />

      {enabled && canChangeDue && !canReviewFamilies && (
        <p className="mb-3 text-body">Family reviews require Billing and Packages edit access. Ask an administrator with both permissions to check any unresolved lessons.</p>
      )}
      {canReviewFamilies && tenantId && (
        <FamilyReviews key={tenantId} school={tenantId} onChanged={async () => {
          await Promise.all([months.load(tenantId), orphans.loadOrphans(tenantId)]);
        }} />
      )}

      <OrphanReport
        orphans={orphans.orphans}
        read={orphans.orphansRead}
        loading={orphans.orphansLoading || (generate.generating && tenantId !== null)}
        loadError={orphans.orphansLoadError}
        onRetry={() => { if (tenantId) void orphans.loadOrphans(tenantId); }}
        orphanAmount={orphans.orphanAmount}
        setOrphanAmount={orphans.setOrphanAmount}
        orphanSettling={orphans.orphanSettling}
        orphanError={orphans.orphanError}
        onSettle={orphans.handleSettleOrphan}
      />

      <UnclaimedModal
        unclaimed={unclaimed.unclaimed}
        genMonth={generate.genMonth}
        settling={unclaimed.settling}
        settleAmount={unclaimed.settleAmount}
        setSettleAmount={unclaimed.setSettleAmount}
        settleError={unclaimed.settleError}
        onSettle={async (u, kind, amount) => {
          await unclaimed.handleSettle(u, kind, amount, generate.genMonth, generate.setGenResult);
          if (tenantId) months.load(tenantId);
        }}
        onClose={unclaimed.close}
      />

      <BlockedLessonsModal
        blockedLessons={generate.blockedLessons}
        onClose={() => generate.setBlockedLessons([])}
      />

      <UnpricedClassesModal
        fix={unpriced}
        canSetPrice={canSetPrice}
        onSave={(c) => unpriced.savePrice(c, generate.setGenResult)}
      />

      <ConfirmGenerateModal
        open={generate.showConfirm}
        genMonth={generate.genMonth}
        checkingCoverage={generate.checkingCoverage}
        coverageError={generate.coverageError}
        coverage={generate.coverage}
        hasGaps={generate.hasGaps}
        onClose={() => generate.setShowConfirm(false)}
        onConfirm={() => {
          generate.setShowConfirm(false);
          generate.handleGenerate();
        }}
      />

      <OutstandingCards
        summary={list.summary}
        known={list.summaryKnown}
        search={list.search}
        picked={Object.keys(list.query.filters).length === 1 ? list.statusFilter : ""}
        onPick={(status) => list.setFilters(status === "All" ? {} : { status: status === "Outstanding" ? UNPAID : [status] })}
      />

      <InvoiceToolbar
        searchField={list.searchField}
        setSearchField={list.setSearchField}
        search={list.search}
        setSearch={list.setSearch}
        statusFilter={list.statusFilter}
        setStatusFilter={list.setStatusFilter}
        filters={list.query.filters}
        setFilters={list.setFilters}
        loadChoices={list.loadChoices}
        clearAll={list.clearAll}
        exportDisabled={list.pending || list.exporting || !list.visible.length}
        remindersDisabled={!list.summaryKnown || !list.summary.total.invoices || list.queueLoading}
        onExportCsv={list.handleExportCsv}
        onOpenQueue={list.openQueue}
        exportNotice={list.exportNotice}
        total={list.page?.scopeTotal}
        shown={list.page?.total}
      />

      {list.queueLoading && <p role="status">Loading all unpaid invoices…</p>}
      {list.queueError && <p role="alert">{list.queueError}</p>}
      <ReminderQueue
        open={list.queueOpen}
        onClose={list.closeQueue}
        rows={list.queueRows}
        onOpenChat={(id) => {
          const inv = list.queueRows.find((i) => i.id === id);
          if (inv) list.handleWhatsApp(inv, businessName);
        }}
      />

      <NotReceivedSaved form={list.notReceived} />
      {list.rewardEmailFailed && (
        <p role="alert">The payment is saved, but we couldn&apos;t email the family who referred them. If they earned a reward, they can still see it in the app.</p>
      )}
      <InvoiceTable
        loading={list.pending}
        loadError={list.loadError}
        visible={list.visible}
        sort={list.sort}
        markingPaid={list.markingPaid}
        payErrors={list.payErrors}
        copiedLink={list.copiedLink}
        canChangeDue={canChangeDue}
        onNotReceived={canMarkNotReceived ? list.openNotReceived : undefined}
        onMarkPaid={list.handleMarkPaid}
        onWhatsApp={(inv) => list.handleWhatsApp(inv, businessName)}
        onCopyLink={list.copyLink}
        onChangeDue={list.openChangeDue}
      />

      {(list.error || list.exportNotice || list.queueError) && <button type="button" onClick={list.reload} className="text-primary">Refresh invoices</button>}
      {list.page && <TablePager offset={list.query.offset} limit={list.query.limit} total={list.total}
        disabled={list.pending || list.exporting} onOffset={list.setOffset} />}

      <NotReceivedModal form={list.notReceived} after="The invoice goes back to unpaid." />

      <ChangeDueDateModal
        invoice={list.dueTarget}
        saving={list.savingDue}
        error={list.dueError}
        onClose={list.closeChangeDue}
        onSave={list.handleChangeDue}
      />
    </div>
  );
}
