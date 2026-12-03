import { errorResponse, googlePost, parseCoord, toLatLng } from "@/lib/google";
import type { Place } from "@/lib/types";

type TextSearchResponse = {
  places?: {
    id: string;
    displayName?: { text: string };
    formattedAddress?: string;
    location: { latitude: number; longitude: number };
  }[];
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const query = typeof body?.query === "string" ? body.query.trim().slice(0, 200) : "";
  if (!query) return Response.json({ error: "query is required" }, { status: 400 });
  const near = parseCoord(body?.near);

  try {
    const data = await googlePost<TextSearchResponse>(
      "https://places.googleapis.com/v1/places:searchText",
      "places.id,places.displayName,places.formattedAddress,places.location",
      {
        textQuery: query,
        languageCode: "th",
        regionCode: "TH",
        maxResultCount: 8,
        ...(near && {
          locationBias: { circle: { center: toLatLng(near), radius: 50000 } },
        }),
      },
    );
    const places: Place[] = (data.places ?? []).map((p) => ({
      id: p.id,
      name: p.displayName?.text ?? query,
      address: p.formattedAddress ?? "",
      lat: p.location.latitude,
      lng: p.location.longitude,
    }));
    return Response.json({ places });
  } catch (e) {
    return errorResponse(e);
  }
}
