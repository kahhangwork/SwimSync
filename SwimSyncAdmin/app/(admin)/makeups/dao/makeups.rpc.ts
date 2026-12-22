import { readTableRows } from "@/lib/readTableRows";
import { calendarDate, checkedId, readMakeupList } from "./makeups.repo";
import { supabase } from "@/lib/supabase";
import type { Assert, DataOf, Extends, Rpc } from "@/lib/database.overrides";

export function packageLiveBalances() {
  return readMakeupList(() => readTableRows((from, to) =>
    supabase.rpc("package_live_balances", {}, { count: "exact" })
      .order("parent_package_id").range(from, to), row => {
    checkedId(row.parent_id);
    checkedId(row.tenant_id);
    if (row.category_id !== null) checkedId(row.category_id);
    if (!Number.isSafeInteger(row.live_lessons_remaining) ||
      (row.expires_on !== null && !calendarDate(row.expires_on))) {
      throw new Error("Incomplete package balances.");
    }
    return checkedId(row.parent_package_id);
  }));
}
export type LiveBalanceRow = Omit<DataOf<typeof packageLiveBalances>[number], "expires_on"> & {
  expires_on: string | null;
};

export type BookMakeupArgs = {
  p_class_id: string;
  p_session_date: string;
  p_student_id: string;
  p_home_class_id: string | null;
};
type _CheckBookMakeup = Assert<Extends<BookMakeupArgs, Rpc<"book_makeup">["Args"]>>;
export function bookMakeup(args: BookMakeupArgs) {
  return supabase.rpc("book_makeup", args);
}

export type CancelMakeupBookingArgs = { p_booking_id: string };
type _CheckCancelMakeup = Assert<Extends<CancelMakeupBookingArgs, Rpc<"cancel_makeup_booking">["Args"]>>;
export function cancelMakeupBooking(args: CancelMakeupBookingArgs) {
  return supabase.rpc("cancel_makeup_booking", args);
}
