"use client";

import { usePermissions } from "@/components/PermissionsProvider";

import { ColumnPicker } from "./ui/ColumnPicker";
import { useColumns, paymentColumns } from "./domain/useColumns";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { useEffect } from "react";
import { useStudentList } from "./domain/useStudentList";
import { isUnclaimed, matchesFilters } from "./domain/studentRows";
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

export default function StudentsPage() {
  const { tenantId, perms } = usePermissions();
  const edit = perms.levels.operations === "edit";
  const packages = ["edit", "view"].includes(perms.levels.packages);
  if (!tenantId || perms.levels.operations === "none") return null;
  return <Roster key={[tenantId, edit, packages].join("/")} tenant={tenantId} edit={edit} money={packages} />;
}

function Roster({ tenant, edit, money }: { tenant: string | null; edit: boolean; money: boolean }) {
  const {
    students,
    loading,
    loadError,
    capped,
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
    load,
  } = useStudentList();
  const rename = useRename(load);
  const gender = useGender(load);
  const dob = useDob(load);
  const addClass = useAddClass(load);
  const status = useStudentStatus(load);
  const merge = useMerge(students, load);

  const columns = useColumns(tenant, students, money);
  const drawer = useActionsDrawer(money);
  const packages = usePackageSettings();
  const { tenantId } = packages;
  const grading = useGrading(load);
  const contact = useContact(load);
  const invite = useInvite(load);
  const addStudent = useAddStudent(tenantId, load);
  useEffect(() => {
    grading.loadLevels();
    packages.loadPackages(money);
    addClass.loadClasses();
  }, []);

  const filtered = students.filter((s) =>
    matchesFilters(s, { statusFilter, lowOnly, unclaimedOnly }, packages.runningLow),
  );

  const unclaimedCount = students.filter((s) => s.is_active && isUnclaimed(s)).length;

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
        lowOnly={lowOnly}
        onToggleLow={() => setLowOnly(!lowOnly)}
        threshold={packages.threshold}
        expiryDays={packages.expiryDays}
        action={edit && <Button onClick={addStudent.open}>Add student</Button>}
      />

      {edit && <DuplicateBanner pairs={merge.dupPairs} onReview={merge.review} />}

      <ListNotices
        loading={loading}
        loadError={loadError}
        capped={capped}
        searching={search.trim() !== ""}
        flash={status.flash}
        onDismissFlash={status.dismissFlash}
      />

      <div className="mb-2 flex items-center justify-between gap-3">
        <StudentCount
          totals={totals}
          shown={filtered.length}
          failed={loadError !== null}
          filters={{ statusFilter, search, lowOnly, unclaimedOnly }}
        />

        <ColumnPicker columns={columns} />
      </div>
      <StudentTable
        readOnly={!edit}
        hidden={money ? columns.hidden : Array.from(new Set([...columns.hidden, ...paymentColumns]))}
        codes={columns.codes}
        postalError={columns.postalError}
        packageLoading={packages.packageLoading}
        packageError={packages.packageError}
        students={filtered}
        loading={loading}
        levels={grading.levels}
        savingLevelFor={grading.savingLevelFor}
        onSetLevel={grading.setLevel}
        covMap={packages.covMap}
        busyId={status.busyId}
        onActions={drawer.open}
        statusFilter={statusFilter}
      />

      <ActionsDrawer
        key={drawer.drawerFor?.id ?? "closed"}
        tenant={tenant}
        readOnly={!edit}
        showPackages={money}
        packageLoading={packages.packageLoading}
        packageError={packages.packageError}
        coverage={packages.covMap.get(drawer.drawerFor?.id ?? "")}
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

      <AddStudentModal add={addStudent} classOptions={addClass.classOptions} />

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
