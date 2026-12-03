# Design: xpeng-gmap v1

## Goal

A web app opened in the Xpeng in-car browser (target: G6 2024, XOS 5.9.12) that
shows Google Maps, finds EV chargers, and gives spoken Thai route guidance
through the car speakers. Open source (MIT); every user deploys their own copy
with their own Google Maps keys.

## Open-source constraints

- No secrets in the repository. All keys and the PIN come from environment
  variables listed in `.env.example`.
- No shared backend. One deployment serves one owner.
- Setup must be reproducible from the README by someone who only forks and
  deploys to Vercel.

## Stack

Next.js (App Router) on Vercel. Google Maps JavaScript API in the browser;
Places API (New) and Routes API called from server route handlers.

## Units

| Unit | Responsibility |
|---|---|
| `public/check.html` | ES5-only capability report for the car browser. No dependencies, no keys. |
| PIN gate | Server checks `APP_PIN`, sets an httpOnly cookie. Guards the app page and every API route. |
| Map view | Full-screen dark map, traffic layer, vehicle marker from `watchPosition`. |
| Search | Text (and voice where supported) place search via `/api/places/search`. |
| Chargers | `/api/chargers?lat&lng` wraps Places Nearby Search for `electric_vehicle_charging_station`, returns connector types and max kW; client filters DC/CCS2. Responses cached by rounded coordinates. |
| Routing | `/api/route` wraps Routes API `computeRoutes` (traffic-aware), returns polyline and steps. |
| Guidance | Client tracks position against the step list, shows next manoeuvre, speaks it with Web Speech (`th-TH`). Reroutes when off route, debounced. |

## Keys

- `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`: Maps JavaScript API only, referrer-restricted.
- `GOOGLE_MAPS_SERVER_KEY`: Places + Routes, never sent to the client.

## Fallbacks decided by `/check` results

| If the car browser lacks | Then |
|---|---|
| Geolocation | No live tracking; route overview only. Revisit with OBD/phone as position source. |
| Thai voice | Generate guidance audio on the server and play it as audio. |
| WebGL | Use the raster map, no tilt/rotation. |
| Modern JS | Lower the build target or ship a lighter client. |
| Web Bluetooth | OBD-II cannot be read from the page; needs a different bridge. |

## Out of scope for v1

OBD-II data, saved places, importing shared Google Maps lists, multi-user accounts.

## Known risks

- Google Maps Platform terms restrict real-time navigation built on the
  standard APIs. Deployers are responsible for their own key usage.
- API usage is billed to the deployer beyond the free allowance; README
  recommends quotas and budget alerts.

## Measured on the car (G6 2024, XOS 5.9.12)

From `/check` on the in-car browser:

- Chrome 120, desktop Linux user agent, Adreno 640, WebGL2, ES2020 and modules.
- Viewport 876 x 518 CSS px at device pixel ratio 1.75. The UI is sized for this.
- Geolocation works: about 1 m accuracy, with speed and heading, at many fixes
  per second. Heading reads 0 while stationary.
- Speech synthesis lists two voices, none Thai, but Thai text with `lang=th-TH`
  is spoken through the car speakers.
- Web Bluetooth opens the device chooser and lists nearby devices.
- Widevine reports both software and hardware security levels; PlayReady is absent.
- H.264, HEVC, VP9, AV1 and AAC are supported through Media Source Extensions.
