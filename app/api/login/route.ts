import { cookies } from "next/headers";
import { PIN_COOKIE, pinToken } from "@/lib/pin";

export async function POST(request: Request) {
  const expected = process.env.APP_PIN;
  if (!expected) return Response.json({ ok: true });

  const body = await request.json().catch(() => null);
  const pin = typeof body?.pin === "string" ? body.pin : "";
  if (pin !== expected) {
    // Slow down guessing a short PIN.
    await new Promise((r) => setTimeout(r, 1000));
    return Response.json({ error: "wrong pin" }, { status: 401 });
  }

  (await cookies()).set(PIN_COOKIE, await pinToken(expected), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return Response.json({ ok: true });
}
