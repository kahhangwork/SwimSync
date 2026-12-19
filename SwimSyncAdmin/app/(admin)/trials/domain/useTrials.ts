import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useEffect, useState } from "react";
import { useTableSort } from "@/components/Table";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import { todayInSg, formatSgDate } from "@/lib/lessonDates";
import * as repo from "../dao/trials.repo";
import type { AttendanceSelectRow } from "../dao/trials.repo";
import * as rpc from "../dao/trials.rpc";
import { datesForClass, toBookings, toCategories, toEligible } from "./trialRows";
import { needsConvertConfirmation } from "./trialConvert";
import { setEnrolmentStart } from "@/lib/enrolmentStart.rpc";
import { useStartsOn } from "@/components/StartsOnField";
import type { Booking, Category, ClassRow } from "../types";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import type { Gender } from "@/lib/gender";

export function useTrials() {
  const [upcoming, setUpcoming] = useState<Booking[]>([]);
  const [past, setPast] = useState<Booking[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tenantId, setTenantId] = useState<string | null>(null);

  const [bookOpen, setBookOpen] = useState(false);
  const [bookName, setBookName] = useState("");
  const [bookExisting, setBookExisting] = useState("");
  const [bookClass, setBookClass] = useState("");
  const [bookDate, setBookDate] = useState("");
  const [bookPhone, setBookPhone] = useState("");
  const [bookEmail, setBookEmail] = useState("");
  const [bookGender, setBookGender] = useState<Gender | "">("");
  const [bookBusy, setBookBusy] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [eligible, setEligible] = useState<{ id: string; full_name: string }[]>([]);

  const [rateDraft, setRateDraft] = useState<Record<string, string>>({});
  const [rateBusy, setRateBusy] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [covMap, setCovMap] = useState<Map<string, StudentCoverage>>(
    new Map()
  );

  useEffect(() => {
    rpc
      .studentPackageCoverage()
      .then(({ data: cov }) => setCovMap(coverageByStudent(cov ?? [])));
  }, []);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    const { data: auth } = await repo.getAuthUser();
    const { data: profile } = await repo.profileTenant(auth.user?.id ?? "");
    const tid = (profile?.tenant_id as string | null) ?? null;
    setTenantId(tid);

    const [{ data: cls }, { data: cats }, { data: rates }, { data: books, error: booksError }] =
      await Promise.all([
        repo.loadActiveClasses(),
        repo.loadCategories(),
        repo.loadTrialRates(),
        repo.loadBookings(),
      ]);

    setLoadFailed(!!booksError);
    setClasses((cls ?? []) as ClassRow[]);

    const today = todayInSg();
    setCategories(toCategories(cats, rates, today));

    const ids = (books ?? []).map((b) => b.student_id);
    const { data: att } = ids.length
      ? await repo.loadAttendance(ids)
      : { data: [] as AttendanceSelectRow[] };
    const rows: Booking[] = toBookings(books, att);

    setUpcoming(rows.filter((r) => r.session_date >= today));
    setPast(rows.filter((r) => r.session_date < today && !r.marked));

    const { data: kids } = await repo.loadStudents();
    setEligible(toEligible(kids));

    setLoading(false);
  }

  function datesFor(classId: string): string[] {
    return datesForClass(classes, classId, todayInSg());
  }

  async function handleBook() {
    setBookError(null);
    if (!bookClass || !bookDate) return;
    if (!bookExisting && !bookPhone.trim()) {
      setBookError("A contact number is needed so this child can be matched to their parent's account later.");
      return;
    }
    if (!bookExisting && !bookName.trim()) {
      setBookError("Enter a name, or choose a child already in SwimSync.");
      return;
    }
    if (!bookExisting && !bookGender) {
      setBookError("Choose the child's gender.");
      return;
    }
    if (!bookExisting && bookPhone.trim() && !contactNumber(bookPhone)) return setBookError(phoneError);
    setBookBusy(true);

    const { error } = bookExisting
      ? await rpc.bookTrial({
          p_class_id: bookClass,
          p_session_date: bookDate,
          p_student_id: bookExisting,
        })
      : await rpc.addUnclaimedStudent({
          p_class_id: bookClass,
          p_full_name: bookName.trim(),
          p_kind: "trial",
          p_session_date: bookDate,
          p_contact_phone: contactNumber(bookPhone)?.trim() || null,
          p_contact_email: bookEmail.trim() || null,
          p_gender: bookGender as Gender,
        });

    setBookBusy(false);
    if (error) {
      setBookError(error.message);
      return;
    }
    setBookOpen(false);
    setBookName("");
    setBookExisting("");
    setBookPhone("");
    setBookEmail("");
    setBookGender("");
    await loadAll();
  }

  async function handleCancel(id: string) {
    const { error } = await rpc.cancelTrialBooking({
      p_booking_id: id,
    });
    if (!error) await loadAll();
  }

  const [convertTarget, setConvertTarget] = useState<Booking | null>(null);
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertConfirmed, setConvertConfirmed] = useState(false);
  const convertStart = useStartsOn(convertTarget?.class_id ?? null);

  function openConvert(b: Booking) {
    setConvertTarget(b);
    setConvertError(null);
    setConvertConfirmed(false);
    convertStart.reset();
  }

  async function handleConvert() {
    if (!convertTarget) return;
    const kid = convertTarget.student_id;
    const classId = convertTarget.class_id;
    if (!classId) {
      setConvertError(
        "This trial has no class on record, so there is nothing to enrol into. " +
          "Enrol the child from Unassigned Children instead.",
      );
      return;
    }
    if (convertStart.holdForConfirmation()) return;
    setConvertBusy(true);
    setConvertError(null);

    const todaySg = todayInSg();
    const { data: liveTrial } = await repo.loadFutureLiveTrial(kid, todaySg);

    if (
      needsConvertConfirmation({
        hasFutureTrial: (liveTrial ?? []).length > 0,
        alreadyConfirmed: convertConfirmed,
      })
    ) {
      setConvertError(
        `${convertTarget.student_name} still has a trial booked for ` +
          `${formatSgDate(liveTrial![0].session_date)}. Enrolling makes them ` +
          `expected EVERY week, and that unmarked trial will block invoicing. ` +
          `Press Convert again if you really mean to enrol them now.`,
      );
      setConvertConfirmed(true);
      setConvertBusy(false);
      return;
    }

    const { error: enrolError } = await setEnrolmentStart(
      kid,
      classId,
      convertStart.startsOnParam(),
      "add",
    );
    setConvertBusy(false);
    if (enrolError) {
      setConvertError(enrolError.message);
      return;
    }

    setConvertTarget(null);
    setConvertConfirmed(false);
    await loadAll();
  }

  async function handleSaveRate(categoryId: string) {
    const raw = rateDraft[categoryId];
    const value = Number(raw);
    if (!(value > 0)) {
      setRateError("A trial price must be more than zero.");
      return;
    }
    if (!tenantId) {
      setRateError(NO_TENANT_MESSAGE);
      return;
    }
    setRateBusy(categoryId);
    setRateError(null);
    const { data: auth } = await repo.getAuthUser();
    const { error } = await repo.insertTrialRate({
      tenant_id: tenantId,
      category_id: categoryId,
      rate: value,
      effective_from: todayInSg(),
      created_by: auth.user?.id,
    });
    setRateBusy(null);
    if (error) {
      setRateError(error.message);
      return;
    }
    setRateDraft((p) => ({ ...p, [categoryId]: "" }));
    await loadAll();
  }

  const unpriced = categories.filter((c) => c.rate === null);

  const trialSort = useTableSort<Booking>({
    key: "session_date",
    accessors: {
      marked: (b) => (b.marked ? "Marked" : "Awaiting the lesson"),
    },
  });
  const visibleTrials = trialSort.apply(upcoming);

  const categorySort = useTableSort<Category>({ key: "name" });
  const visibleCategories = categorySort.apply(categories);

  return {
    loading,
    loadFailed,
    upcoming,
    past,
    classes,
    covMap,
    bookOpen,
    setBookOpen,
    bookName,
    setBookName,
    bookExisting,
    setBookExisting,
    bookClass,
    setBookClass,
    bookDate,
    setBookDate,
    bookPhone,
    setBookPhone,
    bookEmail,
    setBookEmail,
    bookGender,
    setBookGender,
    bookBusy,
    bookError,
    eligible,
    rateDraft,
    setRateDraft,
    rateBusy,
    rateError,
    datesFor,
    handleBook,
    handleCancel,
    convertTarget,
    setConvertTarget,
    convertBusy,
    convertError,
    convertConfirmed,
    convertStart,
    openConvert,
    handleConvert,
    handleSaveRate,
    unpriced,
    trialSort,
    visibleTrials,
    categorySort,
    visibleCategories,
  };
}

export type TrialsState = ReturnType<typeof useTrials>;
