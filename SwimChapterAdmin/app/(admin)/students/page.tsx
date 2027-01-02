"use client";

import { usePermissions } from "@/components/PermissionsProvider";

import { ColumnPicker } from "./ui/ColumnPicker";
import { useColumns, paymentColumns } from "./domain/useColumns";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useStudentList } from "./domain/useStudentList";
import { TableFilters } from "@/components/TableFilters";
import { TablePager } from "@/components/TablePager";
import { useClassColours } from "./domain/useClassColours";
import { useLessonsBought } from "./domain/useLessonsBought";
import { noStudentsYet } from "./domain/studentScope";
import { useMergeCandidates } from "./domain/useMergeCandidates";
import type { StudentColumn } from "./domain/studentTableContract";
import { StudentToolbar } from "./ui/StudentToolbar";
import { ListNotices } from "./ui/ListNotices";
import { useRename } from "./domain/useRename";
import { useGender } from "./domain/useGender";
import { useDob } from "./domain/useDob";
import { useAddClass } from "./domain/useAddClass";
import { useStudentStatus } from "./domain/useStudentStatus";
import { RenameModal } from "./ui/RenameModal";
import { GenderModal } from "./ui/GenderModal";
import { DobModal } from "./ui/DobModal";
import { AddClassModal } from "./ui/AddClassModal";
import { StatusChangeModal } from "./ui/StatusChangeModal";
import { useMerge } from "./domain/useMerge";
import { DuplicateBanner } from "./ui/DuplicateBanner";
import { MergeModal } from "./ui/MergeModal";
import { useAddStudent } from "./domain/useAddStudent";
import { AddStudentModal } from "./ui/AddStudentModal";
import { useContact } from "./domain/useContact";
import { useInvite } from "./domain/useInvite";
import { ContactModal } from "./ui/ContactModal";
import { InviteModal } from "./ui/InviteModal";
import { useGrading } from "./domain/useGrading";
import { GradingModal } from "./ui/GradingModal";
import { useActionsDrawer } from "./domain/useActionsDrawer";
import { usePackageSettings } from "./domain/usePackageSettings";
import { ActionsDrawer } from "./ui/ActionsDrawer";
import { StudentTable } from "./ui/StudentTable";
import { StudentCount } from "./ui/StudentCount";

const filterColumns = [
  { key: "full_name", label: "Student" }, { key: "age", label: "Age" },
  { key: "gender", label: "Gender" }, { key: "date_of_birth", label: "DOB" },
  { key: "level_label", label: "Level" }, { key: "parent_name", label: "Parent" },
  { key: "postal", label: "Postal code" }, { key: "payment_tag", label: "Payment tag" },
  { key: "package", label: "Package" },
  { key: "left", label: "Left" }, { key: "expires", label: "Expires" },
  { key: "status", label: "Status" }, { key: "class_sort_key", label: "Class" },
  { key: "coach_name", label: "Coach" },
] satisfies { key: StudentColumn; label: string }[];
const operationsColumns = filterColumns.filter(c => !paymentColumns.includes(c.key));

export default function StudentsPage() {
  const { tenantId, perms } = usePermissions();
  const edit = perms.levels.operations === "edit";
  const packages = ["edit", "view"].includes(perms.levels.packages);
  if (!tenantId || perms.levels.operations === "none") return null;
  return <Suspense fallback={<p className="text-body text-ink-muted">Loading…</p>}><Roster key={[tenantId, edit, packages].join("/")} tenant={tenantId} edit={edit} money={packages}
    showTag={packages || perms.levels.billing !== "none"} editTag={perms.levels.billing === "edit"} /></Suspense>;
}

type RosterProps = {
  tenant: string | null;
  edit: boolean;
  money: boolean;
  showTag: boolean;
  editTag: boolean;
};

function Roster({ tenant, edit, money, showTag, editTag }: RosterProps) {
  const {
    students,
    loading, pending,
    loadError,
    query, total, unclaimedCount, setFilters, setSort, setOffset, clearAll,
    search,
    setSearch,
    totals,
    searchField,
    setSearchField,
    statusFilter,
    setStatusFilter,
    lowOnly,
    setLowOnly,
    unclaimedOnly,
    setUnclaimedOnly,
    missedCount, missedOnly, setMissedOnly,
    load, loadChoices, revision, covMap, codes,
  } = useStudentList(useSearchParams().get("missed") !== null);
  const classColour = useClassColours();
  const lessonsBought = useLessonsBought(money, covMap);
  const rename = useRename(load);
  const gender = useGender(load);
  const dob = useDob(load);
  const addClass = useAddClass(load);
  const status = useStudentStatus(load);
  const candidates = useMergeCandidates(edit, query, students, total, !pending && !loadError, revision);
  const merge = useMerge(candidates.rows, load);

  const columns = useColumns(tenant, money);
  const drawer = useActionsDrawer(money);
  const packages = usePackageSettings();
  const { tenantId } = packages;
  const grading = useGrading(load);
  const contact = useContact(load);
  const invite = useInvite(load);
  const addStudent = useAddStudent(tenantId, load, addClass.classOptions);
  useEffect(() => {
    grading.loadLevels();
    packages.loadPackages(false);
    addClass.loadClasses();
  }, []);

  const columnFilters = Object.keys(query.filters).length > 0;
  const listFilters = { statusFilter, search, lowOnly, unclaimedOnly, missedOnly };
  const nothingYet = noStudentsYet(totals, columnFilters, listFilters);
  const addButton = edit && <Button onClick={() => { addStudent.open(); void addClass.loadClasses(); }}>Add student</Button>;

  return (
    <div>
      {grading.levelError && (
        <div className="mb-4 rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-body text-status-danger-text">
          {grading.levelError}
        </div>
      )}
      <PageHeader title="Students" />

      <StudentToolbar
        showPackages={money}
        search={search}
        onSearch={setSearch}
        searchField={searchField}
        onSearchField={setSearchField}
        statusFilter={statusFilter}
        onStatusFilter={setStatusFilter}
        unclaimedCount={unclaimedCount}
        unclaimedOnly={unclaimedOnly}
        onToggleUnclaimed={() => setUnclaimedOnly(!unclaimedOnly)}
        missedCount={missedCount}
        missedOnly={missedOnly}
        onToggleMissed={() => setMissedOnly(!missedOnly)}
        lowOnly={lowOnly}
        onToggleLow={() => setLowOnly(!lowOnly)}
        threshold={packages.threshold}
        expiryDays={packages.expiryDays}
        filters={
          <TableFilters
            columns={money ? filterColumns : operationsColumns}
            filters={query.filters}
            loadChoices={loadChoices}
            onChange={setFilters}
            onClear={clearAll}
            narrowed={!!search.trim() || statusFilter !== "All" || lowOnly || unclaimedOnly || missedOnly}
          />
        }
        action={!nothingYet && addButton}
        count={
          <StudentCount
            totals={totals}
            shown={total}
            columnFilters={columnFilters}
            failed={loadError !== null}
            filters={listFilters}
          />
        }
        columns={<ColumnPicker columns={columns} />}
      />

      {candidates.failed && <p role="alert">Could not check for duplicate students. Reload to try again.</p>}
      {edit && <DuplicateBanner pairs={merge.dupPairs} onReview={merge.review} />}

      {loadError && <Button variant="outline" onClick={load}>Retry loading students</Button>}
      <ListNotices
        loadError={loadError}
        flash={status.flash}
        onDismissFlash={status.dismissFlash}
      />

      <StudentTable
        readOnly={!edit}
        hidden={money ? columns.hidden : Array.from(new Set([...columns.hidden, ...paymentColumns]))}
        serverSort={query.sort}
        onSort={setSort}
        codes={codes}
        packageLoading={loading}
        packageError={!!loadError}
        students={students}
        loading={loading}
        levels={grading.levels}
        savingLevelFor={grading.savingLevelFor}
        onSetLevel={grading.setLevel}
        covMap={covMap}
        lessonsBought={lessonsBought}
        classColour={classColour}
        nothingYet={nothingYet}
        firstAction={addButton}
        busyId={status.busyId}
        onActions={drawer.open}
        statusFilter={statusFilter}
      />

      <TablePager offset={query.offset} limit={query.limit} total={total} onOffset={setOffset} disabled={pending} />

      <ActionsDrawer
        key={drawer.drawerFor?.id ?? "closed"}
        tenant={tenant}
        readOnly={!edit}
        showPackages={money}
        packageLoading={loading}
        packageError={!!loadError}
        coverage={covMap.get(drawer.drawerFor?.id ?? "")}
        classColour={classColour}
        showTag={showTag}
        editTag={editTag}
        onTagSaved={load}
        drawer={drawer}
        onInvite={invite.open}
        onContact={contact.openContact}
        onRename={rename.openRename}
        onGender={gender.openGender}
        onDob={dob.openDob}
        onGrade={(s) => void grading.openGrading(s)}
        onInactive={status.openInactive}
        onActive={(s) => void status.setActive(s)}
        onRemove={status.openRemove}
        onAddClass={addClass.openAddClass}
      />

      <GradingModal grading={grading} tenantId={tenantId} />

      <AddStudentModal add={addStudent} classOptions={addClass.classOptions} classLoadError={addClass.classLoadError} classesLoading={addClass.classesLoading} />

      <ContactModal contact={contact} />

      <RenameModal rename={rename} />

      <GenderModal g={gender} />

      <DobModal d={dob} />

      <InviteModal invite={invite} />

      <StatusChangeModal status={status} />

      <AddClassModal addClass={addClass} />

      <MergeModal merge={merge} />
    </div>
  );
}
