// Pure navigation maths. No imports, so it runs in the browser and in `node --test`.

export type LatLng = { lat: number; lng: number };

export type Step = {
  instruction: string;
  distanceMeters: number;
  end: LatLng;
  path: LatLng[];
};

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Decodes a Google encoded polyline (precision 5). */
export function decodePolyline(encoded: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < encoded.length) {
    for (const axis of [0, 1]) {
      let shift = 0;
      let result = 0;
      let b: number;
      do {
        b = encoded.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

/** Distance in metres from p to segment a-b, using a local flat projection. */
export function distanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const kx = Math.cos(rad(p.lat)) * 111320;
  const ky = 110540;
  const ax = (a.lng - p.lng) * kx;
  const ay = (a.lat - p.lat) * ky;
  const bx = (b.lng - p.lng) * kx;
  const by = (b.lat - p.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : -(ax * dx + ay * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export function distanceToPath(p: LatLng, path: LatLng[]): number {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return haversine(p, path[0]);
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = distanceToSegment(p, path[i], path[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

export const OFF_ROUTE_METERS = 60;
const LOOKAHEAD = 3;

export type Progress = {
  stepIndex: number;
  /** Metres to the end of the current step, where the next manoeuvre happens. */
  toManeuver: number;
  /** Metres from the vehicle to the nearest point of the steps considered. */
  deviation: number;
  remainingMeters: number;
  arrived: boolean;
};

/**
 * Finds where the vehicle is on the route. Only looks at the current step and
 * a few after it, so the position can never jump backwards along the route.
 */
export function trackProgress(pos: LatLng, steps: Step[], fromIndex: number): Progress {
  let stepIndex = Math.min(fromIndex, steps.length - 1);
  let deviation = Infinity;
  const last = Math.min(steps.length - 1, fromIndex + LOOKAHEAD);
  for (let i = fromIndex; i <= last; i++) {
    const d = distanceToPath(pos, steps[i].path);
    // Prefer the earlier step on a near tie so we do not skip ahead at junctions.
    if (d < deviation - 5) {
      deviation = d;
      stepIndex = i;
    }
  }
  const toManeuver = haversine(pos, steps[stepIndex].end);
  let remainingMeters = toManeuver;
  for (let i = stepIndex + 1; i < steps.length; i++) remainingMeters += steps[i].distanceMeters;
  const arrived = stepIndex === steps.length - 1 && toManeuver < 40;
  return { stepIndex, toManeuver, deviation, remainingMeters, arrived };
}

/** Distances (metres) before a manoeuvre at which it is announced. */
export const ANNOUNCE_AT = [1000, 300, 60];

/**
 * Returns the closest announcement threshold the vehicle is now inside, unless
 * it was already spoken for this step. Picking the closest one means joining a
 * step 270 m before the turn says "in 300 m", not "in 1 km". A step shorter
 * than a threshold skips it.
 */
export function dueAnnouncement(
  toManeuver: number,
  stepLength: number,
  spoken: number[],
): number | null {
  let due: number | null = null;
  for (const at of ANNOUNCE_AT) {
    if (stepLength < at * 0.8) continue;
    if (toManeuver <= at) due = at;
  }
  return due !== null && !spoken.includes(due) ? due : null;
}

export function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} กม.`;
  return `${Math.max(10, Math.round(m / 10) * 10)} ม.`;
}

export function spokenDistance(m: number): string {
  if (m >= 1000) {
    const km = m / 1000;
    return `${Number.isInteger(km) ? km : km.toFixed(1)} กิโลเมตร`;
  }
  return `${Math.round(m / 10) * 10} เมตร`;
}

export function phrase(at: number, instruction: string): string {
  if (at <= 60) return instruction;
  return `อีก ${spokenDistance(at)} ${instruction}`;
}

export function formatDuration(seconds: number): string {
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} นาที`;
  return `${Math.floor(min / 60)} ชม. ${min % 60} นาที`;
}
