import { NextResponse, type NextRequest } from "next/server";
import { newAddressFor } from "@/lib/movedAddress";

export const config = { matcher: ["/((?!api/|_next/|.*\\.[a-z0-9]+$).*)"] };

export function middleware(request: NextRequest) {
  const to = newAddressFor(request.headers.get("host"), request.nextUrl.pathname);
  return to ? new NextResponse(null, { status: 307, headers: { Location: to } }) : NextResponse.next();
}
