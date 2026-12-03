// Server-side calls to Google Maps Platform. The key never reaches the browser.

export class UpstreamError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function googlePost<T>(url: string, fieldMask: string, body: unknown): Promise<T> {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!key) throw new UpstreamError("GOOGLE_MAPS_SERVER_KEY is not set", 500);

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    const message = detail?.error?.message ?? `Google API responded ${res.status}`;
    throw new UpstreamError(message, res.status === 429 ? 429 : 502);
  }
  return (await res.json()) as T;
}

export function errorResponse(e: unknown): Response {
  if (e instanceof UpstreamError) {
    return Response.json({ error: e.message }, { status: e.status });
  }
  console.error(e);
  return Response.json({ error: "internal error" }, { status: 500 });
}

export type Coord = { lat: number; lng: number };

export function parseCoord(v: unknown): Coord | null {
  if (!v || typeof v !== "object") return null;
  const { lat, lng } = v as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export const toLatLng = (c: Coord) => ({ latitude: c.lat, longitude: c.lng });
