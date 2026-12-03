import { errorResponse, googlePost, parseCoord, toLatLng } from "@/lib/google";
import type { Charger, Connector } from "@/lib/types";

type PlacesResponse = {
  places?: {
    id: string;
    displayName?: { text: string };
    formattedAddress?: string;
    location: { latitude: number; longitude: number };
    evChargeOptions?: {
      connectorAggregation?: {
        type?: string;
        maxChargeRateKw?: number;
        count?: number;
        availableCount?: number;
      }[];
    };
  }[];
};

const CONNECTOR_NAMES: Record<string, string> = {
  EV_CONNECTOR_TYPE_CCS_COMBO_2: "CCS2",
  EV_CONNECTOR_TYPE_CCS_COMBO_1: "CCS1",
  EV_CONNECTOR_TYPE_CHADEMO: "CHAdeMO",
  EV_CONNECTOR_TYPE_TYPE_2: "Type 2",
  EV_CONNECTOR_TYPE_J1772: "Type 1",
  EV_CONNECTOR_TYPE_TESLA: "Tesla",
  EV_CONNECTOR_TYPE_NACS: "NACS",
  EV_CONNECTOR_TYPE_GBT: "GB/T",
};

// Best-effort cache: the same area asked again within 10 minutes costs nothing.
// It lives per server instance, so it only reduces calls, never guarantees it.
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; chargers: Charger[] }>();

export async function POST(request: Request) {
  const center = parseCoord(await request.json().catch(() => null));
  if (!center) return Response.json({ error: "lat and lng are required" }, { status: 400 });

  const cacheKey = `${center.lat.toFixed(2)},${center.lng.toFixed(2)}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return Response.json({ chargers: hit.chargers });

  try {
    const data = await googlePost<PlacesResponse>(
      "https://places.googleapis.com/v1/places:searchNearby",
      "places.id,places.displayName,places.formattedAddress,places.location,places.evChargeOptions",
      {
        includedTypes: ["electric_vehicle_charging_station"],
        maxResultCount: 20,
        rankPreference: "DISTANCE",
        languageCode: "th",
        locationRestriction: { circle: { center: toLatLng(center), radius: 30000 } },
      },
    );

    const chargers: Charger[] = (data.places ?? []).map((p) => {
      const connectors: Connector[] = (p.evChargeOptions?.connectorAggregation ?? []).map((c) => ({
        type: CONNECTOR_NAMES[c.type ?? ""] ?? "อื่นๆ",
        maxKw: c.maxChargeRateKw ?? null,
        count: c.count ?? 0,
        available: c.availableCount ?? null,
      }));
      return {
        id: p.id,
        name: p.displayName?.text ?? "สถานีชาร์จ",
        address: p.formattedAddress ?? "",
        lat: p.location.latitude,
        lng: p.location.longitude,
        connectors,
        maxKw: connectors.reduce((m, c) => Math.max(m, c.maxKw ?? 0), 0),
      };
    });

    cache.set(cacheKey, { at: Date.now(), chargers });
    return Response.json({ chargers });
  } catch (e) {
    return errorResponse(e);
  }
}
