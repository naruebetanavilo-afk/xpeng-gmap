import test from "node:test";
import assert from "node:assert/strict";
import {
  decodePolyline,
  distanceToPath,
  dueAnnouncement,
  haversine,
  phrase,
  trackProgress,
} from "../lib/nav.ts";

test("decodePolyline decodes Google's documented example", () => {
  const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.deepEqual(pts, [
    { lat: 38.5, lng: -120.2 },
    { lat: 40.7, lng: -120.95 },
    { lat: 43.252, lng: -126.453 },
  ]);
});

test("haversine: one degree of latitude is about 111 km", () => {
  const d = haversine({ lat: 13, lng: 100 }, { lat: 14, lng: 100 });
  assert.ok(Math.abs(d - 111195) < 200, String(d));
});

test("distanceToPath measures to the segment, not just the vertices", () => {
  const path = [
    { lat: 13.0, lng: 100.0 },
    { lat: 13.0, lng: 100.01 },
  ];
  // ~111 m north of the middle of the segment
  const d = distanceToPath({ lat: 13.001, lng: 100.005 }, path);
  assert.ok(Math.abs(d - 110.5) < 3, String(d));
});

// An L-shaped route: east 1.08 km, then north 1.1 km.
const corner = { lat: 13.0, lng: 100.01 };
const steps = [
  {
    instruction: "เลี้ยวซ้าย",
    distanceMeters: 1085,
    end: corner,
    path: [{ lat: 13.0, lng: 100.0 }, corner],
  },
  {
    instruction: "ถึงจุดหมาย",
    distanceMeters: 1105,
    end: { lat: 13.01, lng: 100.01 },
    path: [corner, { lat: 13.01, lng: 100.01 }],
  },
];

test("trackProgress stays on the first step before the corner", () => {
  const p = trackProgress({ lat: 13.0, lng: 100.005 }, steps, 0);
  assert.equal(p.stepIndex, 0);
  assert.ok(p.deviation < 5);
  assert.ok(Math.abs(p.toManeuver - 542) < 10, String(p.toManeuver));
  assert.ok(Math.abs(p.remainingMeters - (542 + 1105)) < 10);
  assert.equal(p.arrived, false);
});

test("trackProgress advances after the corner and never goes back", () => {
  const pos = { lat: 13.003, lng: 100.01 };
  assert.equal(trackProgress(pos, steps, 0).stepIndex, 1);
  // Back near step 0, but already on step 1: must not rewind.
  assert.equal(trackProgress({ lat: 13.0, lng: 100.005 }, steps, 1).stepIndex, 1);
});

test("trackProgress reports deviation when off the route", () => {
  const p = trackProgress({ lat: 12.998, lng: 100.005 }, steps, 0);
  assert.ok(p.deviation > 200, String(p.deviation));
});

test("trackProgress detects arrival", () => {
  const p = trackProgress({ lat: 13.0099, lng: 100.01 }, steps, 1);
  assert.equal(p.arrived, true);
});

test("dueAnnouncement fires each threshold once as it is crossed", () => {
  assert.equal(dueAnnouncement(1500, 3000, []), null);
  assert.equal(dueAnnouncement(950, 3000, []), 1000);
  assert.equal(dueAnnouncement(950, 3000, [1000]), null);
  assert.equal(dueAnnouncement(280, 3000, [1000]), 300);
  assert.equal(dueAnnouncement(50, 3000, [1000, 300]), 60);
  assert.equal(dueAnnouncement(50, 3000, [1000, 300, 60]), null);
});

test("dueAnnouncement picks the closest threshold when joining a step late", () => {
  assert.equal(dueAnnouncement(270, 3000, []), 300);
  assert.equal(dueAnnouncement(45, 3000, []), 60);
});

test("dueAnnouncement skips thresholds longer than the step", () => {
  // A 200 m step should not say "in 1 km" or "in 300 m".
  assert.equal(dueAnnouncement(190, 200, []), null);
  assert.equal(dueAnnouncement(55, 200, []), 60);
});

test("phrase prefixes the distance except at the manoeuvre", () => {
  assert.equal(phrase(300, "เลี้ยวขวา"), "อีก 300 เมตร เลี้ยวขวา");
  assert.equal(phrase(1000, "เลี้ยวขวา"), "อีก 1 กิโลเมตร เลี้ยวขวา");
  assert.equal(phrase(60, "เลี้ยวขวา"), "เลี้ยวขวา");
});
