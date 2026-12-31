# Hustla — app (frontend)

Next.js + TypeScript PWA for customers and workers. Talks to the Hustla API server (`../backend`) over HTTP.

## Run

```bash
pnpm install
pnpm dev        # http://localhost:3000
```

The checked-in `.env.local` runs the app in **live** mode against `http://localhost:4000/api`, so start the backend first (`cd ../backend && pnpm dev`).

## Configuration (`.env.local`)

| Variable | Default | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_MODE` | `mock` | `live` talks to the API server; `mock` runs fully in-browser on sample data |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api` | Base URL of the API (live mode) |
| `NEXT_PUBLIC_DEMO_TOOLS` | – | `1` shows demo helpers (test-account chips on login, "Demo: approve me now") in live mode; match backend `ALLOW_DEMO_APPROVE=true` |

Dev code is `123456` for any email address. Demo accounts: customer `ada@hustla.test`, workers `emeka@hustla.test` (Emeka, plumber) and `aisha@hustla.test` (Aisha, tailor). New sign-ups also give a Nigerian phone number, shared with a worker only after they accept a booking. The login page is a single page with a **Log in / Sign up** toggle; locations and trades cover all of Nigeria (see `src/lib/areas.ts` and `src/lib/trades.ts`).

Workers add their payout bank account from **worker profile → Payout account** (`src/components/worker/payout-card.tsx`): the bank list comes from `GET /workers/banks`, the account number is verified server-side with the bank, and the saved account is shown masked. In mock mode the same contract runs in-browser (same 19-bank list, `0000000000` rejected as unverifiable); in live mode the API creates the payment provider's subaccount (Paystack, Flutterwave, or one at each when both are enabled in `PAYMENT_PROVIDER`) so payments split automatically. The `/payments/callback` page accepts the return parameters of both providers (`reference`/`trxref` from Paystack, `tx_ref` from Flutterwave).

At checkout on a completed booking, **Pay … now** asks `GET /payments/providers` first: when more than one payment method is enabled (e.g. `PAYMENT_PROVIDER=paystack,flutterwave`) a "Choose how to pay" bottom sheet lists Paystack and Flutterwave and the chosen id is sent to `POST /payments/initiate`; with a single provider (or mock) the button goes straight to that checkout as before.

## Maps and directions (no API key)

All maps are Leaflet (`react-leaflet`) rendered inside the app — nothing opens an external map or navigation app.

- **Tiles**: OpenStreetMap (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`), no key. Used by the worker search map (`src/components/map/worker-map.tsx`), the job map and the pin picker.
- **Job map** (`src/components/map/job-map.tsx`): shown on a booking's detail page to the worker only after the booking is accepted (the API hides `lat`/`lng` until then). Destination is the customer's pin when set, otherwise the centre of the booking area. **Get directions from my location** asks for the browser's location and draws the driving route (distance + ETA) from the free OSRM demo router (`https://router.project-osrm.org/route/v1/driving/...`), drawn with two `Polyline`s. If routing fails it falls back to a straight-line distance (Haversine). If the browser denies location it explains why and keeps the map.
- **Pin picker** (`src/components/map/location-picker.tsx`): on the booking form — tap the map or drag the "JOB HERE" pin, or tap **Use my current location** (geolocation) to place the optional exact job pin sent as `lat`/`lng`. It defaults to the centre of the booking area; **Reset to area centre** clears the pin.
- OSRM's demo server is for light use. For heavy production traffic, self-host OSRM or swap the tile/routing URLs for a commercial provider — no code structure changes needed.

## Responsive layout

Mobile-first: below `xl` (1280px) every page uses the phone/tablet layout — sticky bottom tab bar (`BottomNav`), single column, safe-area padding, content capped at `max-w-xl` and centred — so phones in landscape, tablets and small or zoomed desktop windows get the full-width phone layout instead of squeezed desktop columns. From `xl` up, `AppShell` shows a left sidebar (`SideNav`) instead of the bottom bar, content grows to `xl:max-w-6xl`, and pages switch to two-column / grid layouts (search form + info tiles, search results list + map side by side, booking detail left details / right payment + progress, worker dashboard stats + job lists, worker profile, worker public profile, account cards, booking form with a sticky submit column). The sidebar has its own scroll (`overflow-y-auto`) so the Account link stays reachable even on short windows, the web app manifest sets `orientation: "any"` so an installed PWA can rotate, and `body` uses `overflow-x: clip` so stray decorations never widen the page or make mobile browsers zoom out. `src/components/map/worker-map.tsx` uses a `ResizeObserver` so the map resizes and refits correctly when it is revealed from the hidden `display:none` column on mobile (list/map toggle).

## Scripts

```bash
pnpm dev        # dev server
pnpm build      # production build
pnpm start      # serve the production build
pnpm lint       # eslint
npx tsc --noEmit
```

## Layout

```
src/
  app/          routes: landing, login, search, workers/[id], book/[workerId], bookings, pay/[reference],
                worker (dashboard, onboarding, profile), account, privacy
  components/   UI kit (neobrutalist), app shell (BottomNav + desktop SideNav), worker + booking components
                (payout-card.tsx = payout account form), map/ (worker-map.tsx, job-map.tsx + loader, location-picker.tsx + loader)
  lib/
    api/        http client, live.ts (real API), index.ts (picks mock or live)
    mock/       in-browser demo backend with the same contract
    types.ts    shared API types
    areas.ts, trades.ts, format.ts
public/         PWA icons + service worker (sw.js)
src/app/manifest.ts  web app manifest
```

See the root [`../README.md`](../README.md) for the full project overview and [`../backend/README.md`](../backend/README.md) for the API.
