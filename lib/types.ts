import type { Step } from "./nav";

export type Connector = {
  type: string;
  maxKw: number | null;
  count: number;
  available: number | null;
};

export type Place = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
};

export type Charger = Place & {
  connectors: Connector[];
  maxKw: number;
};

export type RouteResult = {
  distanceMeters: number;
  durationSeconds: number;
  polyline: string;
  steps: Step[];
};

/** DC fast chargers start around 50 kW; AC tops out at 22 kW. */
export const DC_MIN_KW = 40;
