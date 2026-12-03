import { errorResponse, googlePost, parseCoord, toLatLng } from "@/lib/google";
import { decodePolyline } from "@/lib/nav";
import type { RouteResult } from "@/lib/types";

type RoutesResponse = {
  routes?: {
    distanceMeters?: number;
    duration?: string;
    polyline?: { encodedPolyline?: string };
    legs?: {
      steps?: {
        distanceMeters?: number;
        navigationInstruction?: { instructions?: string };
        endLocation?: { latLng?: { latitude: number; longitude: number } };
        polyline?: { encodedPolyline?: string };
      }[];
    }[];
  }[];
};

const FIELDS = [
  "routes.distanceMeters",
  "routes.duration",
  "routes.polyline.encodedPolyline",
  "routes.legs.steps.distanceMeters",
  "routes.legs.steps.navigationInstruction.instructions",
  "routes.legs.steps.endLocation",
  "routes.legs.steps.polyline.encodedPolyline",
].join(",");

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const origin = parseCoord(body?.origin);
  const destination = parseCoord(body?.destination);
  if (!origin || !destination) {
    return Response.json({ error: "origin and destination are required" }, { status: 400 });
  }
  const heading = typeof body?.heading === "number" ? Math.round(body.heading) : null;

  try {
    const data = await googlePost<RoutesResponse>(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      FIELDS,
      {
        origin: {
          location: {
            latLng: toLatLng(origin),
            // Tells Google which way the car is pointing, so a reroute does
            // not start with a U-turn.
            ...(heading !== null && heading >= 0 && heading < 360 && { heading }),
          },
        },
        destination: { location: { latLng: toLatLng(destination) } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        languageCode: "th",
        units: "METRIC",
      },
    );

    const route = data.routes?.[0];
    if (!route?.polyline?.encodedPolyline) {
      return Response.json({ error: "ไม่พบเส้นทาง" }, { status: 404 });
    }

    const steps = (route.legs ?? [])
      .flatMap((leg) => leg.steps ?? [])
      .map((s) => {
        const path = decodePolyline(s.polyline?.encodedPolyline ?? "");
        const end = s.endLocation?.latLng;
        return {
          instruction: s.navigationInstruction?.instructions ?? "ตรงไป",
          distanceMeters: s.distanceMeters ?? 0,
          end: end ? { lat: end.latitude, lng: end.longitude } : path[path.length - 1],
          path,
        };
      })
      .filter((s) => s.path.length > 0 && s.end);

    const result: RouteResult = {
      distanceMeters: route.distanceMeters ?? 0,
      durationSeconds: parseInt(route.duration ?? "0", 10),
      polyline: route.polyline.encodedPolyline,
      steps,
    };
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
