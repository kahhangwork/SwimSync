import { supabase } from "@/lib/supabase";
import type { Assert, DataOf, Extends, Rpc } from "@/lib/database.overrides";

export function packageLiveBalances() {
  return supabase.rpc("package_live_balances");
}
export type LiveBalanceRow = DataOf<typeof packageLiveBalances>[number];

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
