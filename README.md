# Hustla

Mobile-first marketplace connecting customers in Nigeria with verified skilled workers (plumbers, electricians, tailors, mechanics and more). Search → verify → book → pay on completion → rate. The customer/worker app is a responsive Next.js PWA: mobile layout on phones (bottom tab bar, safe areas), desktop layout with a sidebar on larger screens.

The project is split into separate applications that talk only over HTTP:

| App | Folder | Port | What it is |
| --- | --- | --- | --- |
| Customer + worker app | [`frontend/`](frontend) | 3000 | Next.js PWA (installable). The app customers and workers use. |
| API server | [`backend/`](backend) | 4000 | Node + TypeScript + Express. Auth, search, bookings, payments, uploads, verification, admin API. |
| Admin app | [`admin/`](admin) | 3001 | Next.js back-office: ID verification queue, disputes, workers, bookings, payments. |

**Documentation:** the full system design — every process, data model, deployment topology and
security layer — is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); the threat model, controls,
compliance and runbooks are in [`docs/SECURITY.md`](docs/SECURITY.md).

## Quick start (development)

Three terminals, no external services or API keys needed:

```bash
# terminal 1 — API on http://localhost:4000 (SQLite + seeded demo data)
cd backend
pnpm install
pnpm dev

# terminal 2 — customer/worker app on http://localhost:3000
cd frontend
pnpm install
cp .env.example .env.local   # already present: live mode pointing at localhost:4000
pnpm dev

# terminal 3 — admin back-office on http://localhost:3001
cd admin
pnpm install
pnpm dev
```

Open http://localhost:3000 for the app and http://localhost:3001 for the admin back-office.

- **Login code:** any valid email address works; the dev code is always `123456` (also shown on the verify screen in dev). New accounts also give a Nigerian phone number, which is shared with a worker only after they accept a booking.
- **Demo accounts** (chips on the login page):
  - Customer — Adaeze Obi `ada@hustla.test`
  - Worker — Emeka Okafor (plumber, Surulere) `emeka@hustla.test`
  - Worker — Aisha Bello (tailor, Yaba) `aisha@hustla.test`
- Any other email creates a new account. New workers go through onboarding (trade, area, rate, past-work photos) and ID verification; the dashboard has a **“Demo: approve me now”** button while the backend runs with `ALLOW_DEMO_APPROVE=true`.
- **Admin login** (http://localhost:3001): `admin@hustla.ng` / `hustla-admin` (dev defaults, also shown on the login screen while `NEXT_PUBLIC_DEMO_HINT=1`).

### Mock mode

The frontend can also run with no backend at all: set `NEXT_PUBLIC_API_MODE=mock` (the default if the variable is unset) and the same flows run against an in-browser sample store. The API contract is identical.

## What is in v1

- Email + one-time code login and sign-up on one page with a Log in / Sign up toggle (phone number collected as contact info), choosing Customer or Worker
- Worker onboarding: trade (plumber, electrician, tailor, mechanic, carpenter, painter, cleaner, AC technician, generator repair, tiler, hairdresser, barber, or Others), service area, starting rate, past-work photos, profile photo
- ID verification (result stored, never the raw ID number) with a Verified badge; only Verified workers appear in search
- Nigeria-wide nearby search by trade and area or GPS — every state plus the FCT, with state capitals and major cities (typing a state name resolves to its main city); your last location is remembered. Sorted by nearest / top rated / available now, with map (list + map side by side on desktop)
- Optional exact job pin on the booking form: the customer taps the map, drags the pin, or uses their current location; the worker only sees the pin after accepting
- In-app job map and directions for workers: once a booking is accepted, the booking page shows the job on a map and a **Get directions from my location** button that draws the driving route (distance + estimated drive time) inside the app — no API key, no Google Maps, and nothing opens outside Hustla. Uses OpenStreetMap tiles and the public OSRM demo routing API; the route is shown in-app only, never handed off to an external navigation app
- Responsive UI: mobile-first PWA (bottom tab bar, safe-area padding) that switches to a desktop layout from `xl` (1280px) — left sidebar (scrolls on its own on short windows), two-column booking/profile pages, side-by-side search results and map, and card grids for bookings. Below that — phones (portrait and landscape), tablets, and small or zoomed desktop windows — pages stay a centred single column, and an installed PWA rotates freely (`orientation: "any"`)
- Booking lifecycle: `REQUESTED → ACCEPTED → IN_PROGRESS → COMPLETED → PAID → RATED`, plus `DECLINED`, `CANCELLED`, `DISPUTED`
- Pay on completion via Paystack and/or Flutterwave (`PAYMENT_PROVIDER`): with both enabled (`PAYMENT_PROVIDER=paystack,flutterwave`) tapping **Pay … now** opens a popup to choose Paystack or Flutterwave; with a single provider it goes straight to that checkout. Automatic 10% commission / 90% worker payout — split at charge time to the worker's bank account through a provider subaccount
- Worker payout account on the worker profile: pick a bank, enter a 10-digit account number, account name verified with the bank and saved masked (auto payout on); workers without one are settled manually
- Two-sided ratings only after a paid booking
- Reports/disputes on bookings

Admin back-office (`admin/`, separate app, admin-only login):

- **Overview** — users, workers by verification status, bookings by status, money collected, 10% commission, worker payouts, pending payments, pending verifications, open disputes
- **Verifications** — review pending worker IDs (document shown only through the authenticated admin API), approve (worker goes live, document deleted) or reject with a reason (worker can resubmit, document deleted)
- **Disputes** — open/resolved disputed bookings with timeline, payment state and money breakdown; resolve by favouring the customer (booking cancelled, refunds handled manually), favouring the worker (status restored) or dismissing, with a note
- **Workers** — search/filter, availability, suspend/unsuspend (suspended workers are hidden from search and cannot be booked)
- **Bookings** — filter by status, search, open a full booking detail with timeline
- **Payments** — ledger with reference, booking, amounts, commission, payout and status

Not in v1: in-app chat, native apps, live tracking, escrow, automated refunds.

## Privacy (NDPA 2023 / GAID 2025)

- ID verification stores the **result only** — the raw ID number is never saved or logged.
- ID document photos are stored privately (not web-served) and deleted as soon as verification is decided; instant checks, demo-approve and admin approve/reject delete them immediately. Until a decision they are readable only by a signed-in admin.
- A worker sees the customer's exact address, phone and job pin only after accepting the booking. Customers never see the job map or pin.
- No background or live location tracking — only the worker's chosen service area.
- Card details go straight to the payment provider's hosted checkout (Paystack or Flutterwave); the API never sees them.
- Bank details are private to the worker who saved them: the API returns only the bank, resolved account name and a masked account number to that worker, and never includes them in public worker profiles or search results. Subaccounts live in the payment provider; the API stores only their code.

## Going to production

- **Backend**: set `NODE_ENV=production`, a 32+ char `JWT_SECRET`, `EMAIL_PROVIDER=brevo` + `BREVO_API_KEY` + `EMAIL_FROM` (a verified sender in Brevo), `PAYMENT_PROVIDER=paystack` + `PAYSTACK_SECRET_KEY` (or `PAYMENT_PROVIDER=flutterwave` + `FLUTTERWAVE_SECRET_KEY` + `FLUTTERWAVE_SECRET_HASH`, or `PAYMENT_PROVIDER=paystack,flutterwave` with all three keys so customers choose at checkout), `ID_VERIFY_PROVIDER=manual` (admin review), `ALLOW_DEMO_APPROVE=false`, and real `ADMIN_EMAIL` / `ADMIN_PASSWORD` (≥ 8 characters — the server refuses to start without them). Point `ADMIN_URL` at the deployed admin origin.
  - **Login emails (Brevo free tier)**: create a Brevo account, verify your sender email under *Senders, Domains & Dedicated IPs*, create an API key under *SMTP & API → API keys*, then set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM` (the verified sender) and optionally `EMAIL_FROM_NAME`. The free plan sends 300 emails/day.
  - **Paystack**: in the Paystack dashboard set the Webhook URL to `https://<api-host>/api/payments/webhook` so charges are confirmed server-side even if the customer closes the browser (the app's `/payments/callback` page also verifies on return). Automatic worker payouts use Paystack split payments: saving a payout account creates (or updates) a subaccount with a 10% platform charge, and each charge is initialised with that subaccount, `bearer: "account"` and a fixed `transaction_charge` equal to the Hustla commission, so 90% settles to the worker's bank and 10% stays in the main account. Subaccounts belong to the Paystack key (and business) that created them — after switching keys, payments charged to a worker with a stale subaccount automatically retry unsplit (the payment still succeeds and that payout waits for manual settlement) until the worker re-saves their payout account. Only use live keys with a Paystack business account that has subaccounts/splits enabled.
  - **Flutterwave (second provider, standalone or alongside Paystack)**: set `FLUTTERWAVE_SECRET_KEY` (dashboard → Settings → API keys; the v3 secret key starts with `FLWSECK-`) and `FLUTTERWAVE_SECRET_HASH` (any long random string you choose), then use `PAYMENT_PROVIDER=flutterwave` for Flutterwave only or `PAYMENT_PROVIDER=paystack,flutterwave` to let customers choose at checkout. In the Flutterwave dashboard set the Webhook URL to `https://<api-host>/api/payments/webhook` and paste the same string as the webhook **Secret hash** (Settings → Webhooks) — Flutterwave sends it back in the `verif-hash` header and the API rejects webhooks that don't match. Automatic payouts use Flutterwave subaccounts with a flat `transaction_charge` equal to the Hustla commission, so the worker's subaccount receives the payout and 10% stays in the main account. Flutterwave subaccounts can't move between banks (changing banks creates a new subaccount) and belong to the key that created them — after switching keys, stale subaccounts make payments retry unsplit until the worker re-saves their payout account. Test and live modes have separate keys and webhook settings. When both providers are enabled the API keeps one subaccount per provider on the worker (saving a payout account creates/updates both; banks are the ones both providers support) and each checkout splits through the chosen provider's subaccount; existing single-provider subaccounts are migrated automatically on startup.
  - **Database (Supabase free tier)**: set `DATABASE_URL` to the Supabase connection string (URI) and run `pnpm db:setup` once — it applies the idempotent PostgreSQL schema in `backend/db/schema.sql` (the API also applies it on startup). Without `DATABASE_URL` the API falls back to a local SQLite file.
  - **Uploads (Supabase Storage free tier)**: set `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`; `pnpm db:setup` creates the `hustla-public` and `hustla-private` buckets if missing.
  - **Hosting the API on Vercel**: import the repo as a project with **Root Directory `backend`** — [`backend/api/index.js`](backend/api/index.js) boots the same Express app as one Node function and [`backend/vercel.json`](backend/vercel.json) builds it (`pnpm build`), bundles `db/schema.sql` for the boot-time schema apply, and rewrites every request to the function. The project must run as framework preset **Other** — `vercel.json` pins `"framework": null`, and if the dashboard auto-detected "Express" (it matches the `express` dependency), switch Framework Preset to Other and redeploy, otherwise Vercel tries to compile the TypeScript server itself. Two serverless constraints: the filesystem is read-only, so `STORAGE_PROVIDER=supabase` is required, and request bodies are capped at 4.5 MB, so keep `MAX_UPLOAD_MB` at 3 or lower. Use Supabase's **pooler** URI for `DATABASE_URL` and put the function in a region near the Supabase project.
  - Put every key in your host's environment-variable dashboard (or `backend/.env` locally) — never in git and never in `NEXT_PUBLIC_*` variables. See [`backend/README.md`](backend/README.md) for the full env reference and endpoint list.
- **Maps and routing (no key)**: the maps use OpenStreetMap tiles (`tile.openstreetmap.org`) and directions use the public OSRM demo server (`router.project-osrm.org`) directly from the browser — no API key or env var, and no user location is sent to any Hustla server. Those public services are fine for development and light traffic; for heavy production traffic, point the tile URL in `frontend/src/components/map/*` and the routing URL in `job-map.tsx` at a commercial or self-hosted provider (MapTiler, Mapbox, self-hosted OSRM). Keep the standard OpenStreetMap attribution.
- **Frontend**: set `NEXT_PUBLIC_API_MODE=live`, `NEXT_PUBLIC_API_URL=https://<api-host>/api`, drop `NEXT_PUBLIC_DEMO_TOOLS`, and deploy to Vercel. Point the backend's `FRONTEND_URL` / `CORS_ORIGINS` at the deployed origin.
- **Admin**: set `NEXT_PUBLIC_API_URL=https://<api-host>/api`, unset `NEXT_PUBLIC_DEMO_HINT` (hides the dev credentials hint), and deploy separately. See [`admin/README.md`](admin/README.md).

## Checks

```bash
cd backend  && pnpm typecheck && pnpm smoke && pnpm smoke:pg && pnpm build   # 48-check API contract test on SQLite and PostgreSQL
cd frontend && npx tsc --noEmit && pnpm lint && pnpm build
cd admin    && pnpm exec tsc --noEmit && pnpm lint && pnpm build
```

## License

Open source under the [MIT License](LICENSE).
