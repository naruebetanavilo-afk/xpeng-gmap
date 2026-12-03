"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  OFF_ROUTE_METERS,
  decodePolyline,
  dueAnnouncement,
  formatDistance,
  formatDuration,
  haversine,
  phrase,
  trackProgress,
  type LatLng,
} from "@/lib/nav";
import { speak, stopSpeaking } from "@/lib/speech";
import { DC_MIN_KW, type Charger, type Place, type RouteResult } from "@/lib/types";

const BROWSER_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
const BANGKOK: LatLng = { lat: 13.7563, lng: 100.5018 };
const REROUTE_AFTER_FIXES = 3;
const REROUTE_MIN_GAP_MS = 15000;
const MIN_FIX_GAP_MS = 900;

type Fix = LatLng & { heading: number | null; speedKmh: number | null };
type Item = Place | Charger;
type NavView = { instruction: string; toManeuver: number; remaining: number; etaSeconds: number };
type NavState = {
  route: RouteResult;
  destination: Item;
  stepIndex: number;
  spoken: number[];
  offCount: number;
  lastRerouteAt: number;
};

const isCharger = (i: Item): i is Charger => "connectors" in i;

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    window.location.replace("/login");
    throw new Error("ต้องใส่รหัส PIN ใหม่");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `เกิดข้อผิดพลาด (${res.status})`);
  return data as T;
}

function loadMaps(key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.maps?.Map) return resolve();
    const w = window as unknown as { __xgInit?: () => void };
    w.__xgInit = () => resolve();
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      key,
    )}&v=weekly&libraries=geometry&loading=async&language=th&region=TH&callback=__xgInit`;
    s.async = true;
    s.onerror = () => reject(new Error("โหลด Google Maps ไม่สำเร็จ"));
    document.head.appendChild(s);
  });
}

export default function MapApp() {
  const mapDiv = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const carMarker = useRef<google.maps.Marker | null>(null);
  const markers = useRef<google.maps.Marker[]>([]);
  const routeLine = useRef<google.maps.Polyline | null>(null);
  const fixRef = useRef<Fix | null>(null);
  const navRef = useRef<NavState | null>(null);
  const followRef = useRef(true);
  const mutedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [gpsError, setGpsError] = useState("");
  const [follow, setFollow] = useState(true);
  const [muted, setMuted] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [dcOnly, setDcOnly] = useState(true);
  const [selected, setSelected] = useState<Item | null>(null);
  const [preview, setPreview] = useState<RouteResult | null>(null);
  const [nav, setNav] = useState<NavView | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const say = useCallback((text: string) => {
    if (!mutedRef.current) speak(text);
  }, []);

  const setFollowing = useCallback((on: boolean) => {
    followRef.current = on;
    setFollow(on);
  }, []);

  const drawRoute = useCallback((route: RouteResult | null) => {
    routeLine.current?.setMap(null);
    routeLine.current = null;
    if (!route || !map.current) return;
    routeLine.current = new google.maps.Polyline({
      map: map.current,
      path: decodePolyline(route.polyline),
      strokeColor: "#3b82f6",
      strokeOpacity: 0.9,
      strokeWeight: 7,
    });
  }, []);

  const fetchRoute = useCallback((destination: Item) => {
    const origin = fixRef.current;
    if (!origin) throw new Error("ยังไม่ทราบตำแหน่งรถ");
    return post<RouteResult>("/api/route", {
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      heading: origin.heading,
    });
  }, []);

  const stopNav = useCallback(() => {
    navRef.current = null;
    setNav(null);
    setPreview(null);
    drawRoute(null);
    stopSpeaking();
  }, [drawRoute]);

  // Runs on every GPS fix while navigating.
  const advanceNav = useCallback(
    (pos: Fix) => {
      const n = navRef.current;
      if (!n) return;
      const { steps } = n.route;
      const p = trackProgress(pos, steps, n.stepIndex);

      if (p.arrived) {
        say("ถึงจุดหมายแล้ว");
        stopNav();
        return;
      }

      if (p.deviation > OFF_ROUTE_METERS) {
        n.offCount++;
        const now = Date.now();
        if (n.offCount >= REROUTE_AFTER_FIXES && now - n.lastRerouteAt > REROUTE_MIN_GAP_MS) {
          n.lastRerouteAt = now;
          n.offCount = 0;
          fetchRoute(n.destination)
            .then((route) => {
              // Navigation may have been stopped while the request was in flight.
              if (navRef.current !== n || route.steps.length === 0) return;
              n.route = route;
              n.stepIndex = 0;
              n.spoken = [];
              drawRoute(route);
              say("คำนวณเส้นทางใหม่");
            })
            .catch(() => {});
        }
        return;
      }
      n.offCount = 0;

      if (p.stepIndex !== n.stepIndex) {
        n.stepIndex = p.stepIndex;
        n.spoken = [];
      }
      const step = steps[n.stepIndex];
      // The manoeuvre at the end of this step is described by the next step.
      const next = steps[n.stepIndex + 1];
      const instruction = next ? next.instruction : "ถึงจุดหมาย";
      const due = dueAnnouncement(p.toManeuver, step.distanceMeters, n.spoken);
      if (due !== null) {
        // Mark larger thresholds too, so a late fix does not replay them.
        n.spoken = [...n.spoken, ...[1000, 300, 60].filter((t) => t >= due)];
        say(phrase(due, instruction));
      }

      const share = n.route.distanceMeters > 0 ? p.remainingMeters / n.route.distanceMeters : 0;
      setNav({
        instruction,
        toManeuver: p.toManeuver,
        remaining: p.remainingMeters,
        etaSeconds: n.route.durationSeconds * Math.min(1, share),
      });
    },
    [drawRoute, fetchRoute, say, stopNav],
  );

  // Map setup.
  useEffect(() => {
    if (!BROWSER_KEY || !mapDiv.current) return;
    let cancelled = false;
    loadMaps(BROWSER_KEY)
      .then(() => {
        if (cancelled || !mapDiv.current) return;
        const m = new google.maps.Map(mapDiv.current, {
          center: BANGKOK,
          zoom: 15,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "greedy",
          clickableIcons: false,
          colorScheme: "DARK",
        });
        new google.maps.TrafficLayer({ map: m });
        m.addListener("dragstart", () => setFollowing(false));
        map.current = m;
        setReady(true);
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [setFollowing]);

  // GPS tracking.
  useEffect(() => {
    if (!ready) return;
    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setGpsError("browser นี้ไม่รองรับการระบุตำแหน่ง"));
      return;
    }
    let prev: Fix | null = null;
    let lastAt = 0;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        // The car reports many fixes per second; one per second is plenty and
        // keeps "three fixes off route" meaning about three seconds.
        if (p.timestamp - lastAt < MIN_FIX_GAP_MS) return;
        lastAt = p.timestamp;
        const c = p.coords;
        const here = { lat: c.latitude, lng: c.longitude };
        let heading = c.heading !== null && !Number.isNaN(c.heading) ? c.heading : null;
        // Standing still, the car reports heading 0 (north). Keep the last
        // real heading so the arrow does not swing at every stop.
        if (prev && c.speed !== null && c.speed < 1) heading = prev.heading;
        // Some devices give no heading; derive it from movement instead.
        if (heading === null && prev) {
          heading =
            haversine(prev, here) > 5
              ? google.maps.geometry?.spherical?.computeHeading(prev, here) ?? prev.heading
              : prev.heading;
        }
        const next: Fix = {
          ...here,
          heading,
          speedKmh: c.speed !== null ? Math.round(c.speed * 3.6) : null,
        };
        prev = next;
        fixRef.current = next;
        setFix(next);
        setGpsError("");
        advanceNav(next);
      },
      (e) =>
        setGpsError(
          e.code === e.PERMISSION_DENIED
            ? "ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง"
            : "ยังหาตำแหน่งรถไม่ได้",
        ),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [ready, advanceNav]);

  // Vehicle marker and camera.
  useEffect(() => {
    if (!ready || !fix || !map.current) return;
    const icon: google.maps.Symbol = {
      path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
      scale: 7,
      rotation: fix.heading ?? 0,
      fillColor: "#60a5fa",
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 2,
    };
    if (!carMarker.current) {
      carMarker.current = new google.maps.Marker({ map: map.current, zIndex: 999 });
    }
    carMarker.current.setPosition(fix);
    carMarker.current.setIcon(icon);
    if (followRef.current) map.current.panTo(fix);
  }, [ready, fix]);

  // Result markers.
  const shown = items.filter((i) => !dcOnly || !isCharger(i) || i.maxKw >= DC_MIN_KW);
  useEffect(() => {
    if (!ready || !map.current) return;
    markers.current.forEach((m) => m.setMap(null));
    markers.current = shown.map((item) => {
      const marker = new google.maps.Marker({
        map: map.current!,
        position: item,
        title: item.name,
        label: isCharger(item) ? { text: "⚡", fontSize: "16px" } : undefined,
      });
      marker.addListener("click", () => choose(item));
      return marker;
    });
    // `shown` is derived from these two on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, items, dcOnly]);

  // Keep the screen on while guiding.
  const navigating = nav !== null;
  useEffect(() => {
    if (!navigating || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock.request("screen").then((l) => (lock = l), () => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, [navigating]);

  async function run<T>(label: string, task: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    setError("");
    try {
      return await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusy("");
    }
  }

  function fitTo(points: LatLng[]) {
    if (!map.current || points.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    setFollowing(false);
    map.current.fitBounds(bounds, 60);
  }

  function showItems(list: Item[]) {
    setItems(list);
    setSelected(null);
    setPreview(null);
    drawRoute(null);
    fitTo(fixRef.current ? [fixRef.current, ...list] : list);
  }

  async function findChargers() {
    const here = fixRef.current ?? map.current?.getCenter()?.toJSON();
    if (!here) return;
    const data = await run("กำลังหาจุดชาร์จ...", () =>
      post<{ chargers: Charger[] }>("/api/chargers", { lat: here.lat, lng: here.lng }),
    );
    if (!data) return;
    if (data.chargers.length === 0) setError("ไม่พบจุดชาร์จในรัศมี 30 กม.");
    showItems(data.chargers);
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    const near = fixRef.current ?? map.current?.getCenter()?.toJSON();
    const data = await run("กำลังค้นหา...", () =>
      post<{ places: Place[] }>("/api/search", { query, near }),
    );
    if (!data) return;
    if (data.places.length === 0) setError("ไม่พบสถานที่");
    showItems(data.places);
  }

  function choose(item: Item) {
    setSelected(item);
    setPreview(null);
    drawRoute(null);
    setFollowing(false);
    map.current?.panTo(item);
  }

  async function showRoute() {
    if (!selected) return;
    const route = await run("กำลังหาเส้นทาง...", () => fetchRoute(selected));
    if (!route) return;
    setPreview(route);
    drawRoute(route);
    fitTo(decodePolyline(route.polyline));
  }

  function startNav() {
    if (!selected || !preview || preview.steps.length === 0) return;
    navRef.current = {
      route: preview,
      destination: selected,
      stepIndex: 0,
      spoken: [],
      offCount: 0,
      lastRerouteAt: Date.now(),
    };
    setItems([]);
    setFollowing(true);
    map.current?.setZoom(17);
    say(`เริ่มนำทางไป ${selected.name}`);
    if (fixRef.current) advanceNav(fixRef.current);
  }

  function toggleMute() {
    mutedRef.current = !muted;
    setMuted(!muted);
    if (!muted) stopSpeaking();
  }

  if (!BROWSER_KEY) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-4 bg-neutral-950 p-8 text-center text-neutral-100">
        <h1 className="text-3xl font-semibold">ยังไม่ได้ตั้งค่า Google Maps key</h1>
        <p className="max-w-xl text-lg text-neutral-400">
          ตั้งค่า NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY และ GOOGLE_MAPS_SERVER_KEY ใน Vercel
          แล้ว deploy ใหม่ ดูขั้นตอนใน README
        </p>
        <a href="/check" className="rounded-xl bg-blue-600 px-6 py-3 text-xl">
          ตรวจสอบ browser บนรถ
        </a>
      </main>
    );
  }

  const btn = "rounded-xl px-4 py-3 text-lg font-medium shadow-lg active:opacity-70";

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-neutral-950 text-neutral-100">
      <div ref={mapDiv} className="absolute inset-0" />

      {nav ? (
        <div className="absolute inset-x-3 top-3 flex items-center gap-4 rounded-2xl bg-blue-700 px-5 py-3 shadow-xl">
          <div className="shrink-0 text-3xl font-bold">{formatDistance(nav.toManeuver)}</div>
          <div className="min-w-0 flex-1 truncate text-2xl">{nav.instruction}</div>
        </div>
      ) : (
        <div className="absolute left-3 top-3 flex w-[340px] max-w-[calc(100%-5rem)] flex-col gap-2">
          <form onSubmit={search} className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาสถานที่"
              aria-label="ค้นหาสถานที่"
              className="min-w-0 flex-1 rounded-xl border border-neutral-700 bg-neutral-900/95 px-4 py-3 text-lg outline-none focus:border-blue-500"
            />
            <button type="submit" className={`${btn} bg-neutral-800`}>
              ค้นหา
            </button>
          </form>
          <div className="flex gap-2">
            <button onClick={findChargers} className={`${btn} flex-1 bg-emerald-600`}>
              ⚡ จุดชาร์จใกล้ฉัน
            </button>
            {items.some(isCharger) && (
              <button
                onClick={() => setDcOnly(!dcOnly)}
                aria-pressed={dcOnly}
                className={`${btn} ${dcOnly ? "bg-amber-500 text-black" : "bg-neutral-800"}`}
              >
                DC เท่านั้น
              </button>
            )}
          </div>

          {(busy || error || gpsError) && (
            <div
              className={`rounded-xl px-4 py-2 text-base ${
                busy ? "bg-neutral-800" : "bg-red-900/95"
              }`}
            >
              {busy || error || gpsError}
            </div>
          )}

          {!selected && shown.length > 0 && (
            <ul className="max-h-[45dvh] overflow-y-auto rounded-xl bg-neutral-900/95">
              {shown.map((item) => (
                <li key={item.id} className="border-b border-neutral-800 last:border-0">
                  <button onClick={() => choose(item)} className="w-full px-4 py-3 text-left">
                    <div className="truncate text-lg">{item.name}</div>
                    <div className="truncate text-sm text-neutral-400">
                      {fix && `${formatDistance(haversine(fix, item))} · `}
                      {isCharger(item) && item.maxKw > 0
                        ? `สูงสุด ${Math.round(item.maxKw)} kW`
                        : item.address}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!selected && items.length > 0 && shown.length === 0 && (
            <div className="rounded-xl bg-neutral-900/95 px-4 py-3 text-base text-neutral-300">
              ไม่มีสถานี DC ในผลลัพธ์ ลองปิดตัวกรอง
            </div>
          )}
        </div>
      )}

      <div className="absolute right-3 top-20 flex flex-col gap-2">
        {!follow && fix && (
          <button
            onClick={() => {
              setFollowing(true);
              map.current?.panTo(fix);
            }}
            aria-label="กลับไปที่ตำแหน่งรถ"
            className={`${btn} bg-neutral-800`}
          >
            ◎
          </button>
        )}
        <button
          onClick={toggleMute}
          aria-label={muted ? "เปิดเสียง" : "ปิดเสียง"}
          className={`${btn} bg-neutral-800`}
        >
          {muted ? "🔇" : "🔊"}
        </button>
      </div>

      {fix?.speedKmh != null && (
        <div className="absolute bottom-24 left-3 rounded-2xl bg-neutral-900/90 px-4 py-2 text-center">
          <div className="text-3xl font-bold leading-none">{fix.speedKmh}</div>
          <div className="text-xs text-neutral-400">กม./ชม.</div>
        </div>
      )}

      {nav ? (
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-4 rounded-2xl bg-neutral-900/95 px-5 py-3 shadow-xl">
          <div className="flex-1 text-xl">
            เหลือ {formatDistance(nav.remaining)} · {formatDuration(nav.etaSeconds)}
          </div>
          <button onClick={stopNav} className={`${btn} bg-red-600`}>
            หยุดนำทาง
          </button>
        </div>
      ) : (
        selected && (
          <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-neutral-900/95 px-5 py-3 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xl font-medium">{selected.name}</div>
                <div className="truncate text-sm text-neutral-400">
                  {preview
                    ? `${formatDistance(preview.distanceMeters)} · ${formatDuration(preview.durationSeconds)}`
                    : selected.address}
                </div>
                {isCharger(selected) && selected.connectors.length > 0 && (
                  <div className="mt-1 truncate text-sm text-emerald-400">
                    {selected.connectors
                      .map(
                        (c) =>
                          `${c.type}${c.maxKw ? ` ${Math.round(c.maxKw)}kW` : ""} ×${c.count}` +
                          (c.available !== null ? ` (ว่าง ${c.available})` : ""),
                      )
                      .join("  ·  ")}
                  </div>
                )}
              </div>
              <button onClick={() => { setSelected(null); setPreview(null); drawRoute(null); }} className={`${btn} bg-neutral-800`}>
                ปิด
              </button>
              {preview ? (
                <button onClick={startNav} className={`${btn} bg-blue-600`}>
                  เริ่มนำทาง
                </button>
              ) : (
                <button onClick={showRoute} disabled={!fix} className={`${btn} bg-blue-600 disabled:opacity-50`}>
                  ดูเส้นทาง
                </button>
              )}
            </div>
          </div>
        )
      )}
    </main>
  );
}
