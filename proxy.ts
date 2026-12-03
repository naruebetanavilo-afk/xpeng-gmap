import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { PIN_COOKIE, pinToken } from "@/lib/pin";

// Keeps strangers from spending the owner's Google Maps quota. When APP_PIN is
// not set the app is open, which is only sensible for local development.
export async function proxy(request: NextRequest) {
  const pin = process.env.APP_PIN;
  if (!pin) return NextResponse.next();

  const ok = request.cookies.get(PIN_COOKIE)?.value === (await pinToken(pin));
  if (ok) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/", "/api/chargers", "/api/search", "/api/route"],
};
