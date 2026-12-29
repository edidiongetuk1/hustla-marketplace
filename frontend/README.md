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

Workers add their payout bank account from **worker profile → Payout account** (`src/components/worker/payout-card.tsx`): the bank list comes from `GET /workers/banks`, the account number is verified server-side with the bank, and the saved account is shown masked. In mock mode the same contract runs in-browser (same 19-bank list, `0000000000` rejected as unverifiable); in live mode the API creates the Paystack subaccount so payments split automatically.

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
  components/   UI kit (neobrutalist), app shell, worker + booking components (payout-card.tsx = payout account form)
  lib/
    api/        http client, live.ts (real API), index.ts (picks mock or live)
    mock/       in-browser demo backend with the same contract
    types.ts    shared API types
    areas.ts, trades.ts, format.ts
public/         PWA icons + service worker (sw.js)
src/app/manifest.ts  web app manifest
```

See the root [`../README.md`](../README.md) for the full project overview and [`../backend/README.md`](../backend/README.md) for the API.
