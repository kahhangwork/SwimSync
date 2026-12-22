import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useEffect, useMemo, useState } from "react";
import { choiceError, classChoices } from "@/lib/classChoices";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { coverageByStudent, type StudentCoverage } from "@/lib/packageCoverage";
import { todayInSg, formatSgDate } from "@/lib/lessonDates";
import * as repo from "../dao/trials.repo";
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

  const [coverageError, setCoverageError] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [pickerFailed, setPickerFailed] = useState(false);
  const [pickerLoading, setPickerLoading] = useState(true);
  const [pricesFailed, setPricesFailed] = useState(false);
  const [pricesLoading, setPricesLoading] = useState(true);

  const retryPicker = useGuardedLoad(async isStale => {
    setPickerLoading(true);
    setPickerFailed(false);
    try {
      const [cls, kids] = await Promise.all([repo.loadActiveClasses(), repo.loadStudents()]);
      if (isStale()) return;
      if (cls.error || kids.error || !cls.data || !kids.data) throw new Error();
      setClasses(cls.data);
      setEligible(toEligible(kids.data));
    } catch {
      if (!isStale()) {
        setPickerFailed(true);
        setClasses([]);
        setEligible([]);
      }
    } finally {
      if (!isStale()) setPickerLoading(false);
    }
  });

  const retryPrices = useGuardedLoad(async isStale => {
    setPricesLoading(true);
    setPricesFailed(false);
    try {
      const [cats, rates] = await Promise.all([repo.loadCategories(), repo.loadTrialRates()]);
      if (isStale()) return;
      if (cats.error || rates.error || !cats.data || !rates.data) throw new Error();
      setCategories(toCategories(cats.data, rates.data, todayInSg()));
    } catch {
      if (!isStale()) {
        setPricesFailed(true);
        setCategories([]);
      }
    } finally {
      if (!isStale()) setPricesLoading(false);
    }
  });

  const retryCoverage = useGuardedLoad(async isStale => {
    setCoverageError(false);
    setCovMap(new Map());
    try {
      const result = await rpc.studentPackageCoverage();
      if (isStale()) return;
      if (result.error || !result.data) throw new Error();
      setCovMap(coverageByStudent(result.data));
    } catch {
      if (!isStale()) setCoverageError(true);
    }
  });

  const loadAll = useGuardedLoad(async isStale => {
    setLoading(true);
    setLoadFailed(false);
    setCancelError(null);
    try {
      const { data: auth, error } = await repo.getAuthUser();
      if (error || !auth.user) throw new Error();
      const profile = await repo.profileTenant(auth.user.id);
      if (profile.error || !profile.data?.tenant_id || isStale()) throw new Error();
      setTenantId(profile.data.tenant_id);
      void retryPicker();
      void retryCoverage();
      const books = await repo.loadBookings();
      if (isStale()) return;
      if (books.error || !books.data) throw new Error();
      const att = books.data.length ? await repo.loadAttendance(books.data) : { data: [], error: null };
      if (isStale()) return;
      if (att.error || !att.data) throw new Error();
      const today = todayInSg();
      const rows = toBookings(books.data, att.data);
      setUpcoming(rows.filter(row => row.session_date >= today));
      setPast(rows.filter(row => row.session_date < today && !row.marked));
    } catch {
      if (isStale()) return;
      setLoadFailed(true);
      setUpcoming([]);
      setPast([]);
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => { void loadAll(); }, [loadAll]);
  useEffect(() => { if (tenantId) void retryPrices(); }, [tenantId, retryPrices]);

  const classOptions = useMemo(() => classChoices(classes), [classes]);

  function datesFor(classId: string): string[] {
    return datesForClass(classes, classId, todayInSg());
  }

  async function handleBook() {
    setBookError(null);
    if (!bookClass || !bookDate) return;
    const classError = choiceError(classOptions, bookClass);
    if (classError) return setBookError(classError);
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

    const fallback = "Could not confirm the booking. Reload to check before trying again.";
    try {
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

      if (error) {
        setBookError(error.message.trim() || fallback);
        return;
      }
    } catch {
      setBookError(fallback);
      return;
    } finally {
      setBookBusy(false);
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
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const { error } = await rpc.cancelTrialBooking({ p_booking_id: id });
      if (error) setCancelError(error.message.trim() || "Could not cancel this trial. Reload to check the booking.");
      else await loadAll();
    } catch {
      setCancelError("Could not confirm cancellation. Reload to check the booking.");
    } finally {
      setCancelling(false);
    }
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
    let liveTrial;
    try {
      const { data, error } = await repo.loadFutureLiveTrial(kid, todaySg);
      if (error || !data) throw new Error();
      liveTrial = data;
    } catch {
      setConvertError("Could not check future trials. Please try again.");
      setConvertBusy(false);
      return;
    }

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

    const fallback = "Could not confirm enrolment. Reload to check before trying again.";
    try {
      const { error: enrolError } = await setEnrolmentStart(
        kid,
        classId,
        convertStart.startsOnParam(),
        "add",
      );
      if (enrolError) {
        setConvertError(enrolError.message.trim() || fallback);
        return;
      }
    } catch {
      setConvertError(fallback);
      return;
    } finally {
      setConvertBusy(false);
    }
    setConvertTarget(null);
    setConvertConfirmed(false);
    await loadAll();
  }

  async function handleSaveRate(categoryId: string) {
    const raw = rateDraft[categoryId];
    const value = Number(raw);
    if (!Number.isFinite(value) || !(value > 0)) {
      setRateError("A trial price must be more than zero.");
      return;
    }
    if (!tenantId) {
      setRateError(NO_TENANT_MESSAGE);
      return;
    }
    setRateBusy(categoryId);
    setRateError(null);
    try {
      const { data: auth, error: authError } = await repo.getAuthUser();
      if (authError || !auth.user) throw new Error();
      const { error } = await repo.insertTrialRate({
        tenant_id: tenantId, category_id: categoryId, rate: value,
        effective_from: todayInSg(), created_by: auth.user.id,
      });
      if (error) {
        setRateError(error.message.trim() || "Could not save the trial price. Reload to check the price.");
        return;
      }
      setRateDraft(p => ({ ...p, [categoryId]: "" }));
      await retryPrices();
    } catch {
      setRateError("Could not confirm the trial price. Reload to check before saving again.");
    } finally {
      setRateBusy(null);
    }
  }

  const unpriced = categories.filter((c) => c.rate === null);

  return {
    loading,
    loadFailed,
    upcoming,
    past,
    classOptions,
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
    pickerLoading, pickerFailed, retryPicker, pricesLoading, pricesFailed, retryPrices, retryCoverage,
    categories, coverageError, cancelling, cancelError, retry: loadAll,
  };
}

export type TrialsState = ReturnType<typeof useTrials>;
