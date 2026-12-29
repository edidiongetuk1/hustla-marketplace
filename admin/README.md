# Hustla Admin

Back-office app for Hustla — a separate Next.js app that talks to the Hustla API only over HTTP
(`/api/admin/*`). It is not the customer/worker app: staff sign in with an email + password
configured on the backend, not a customer one-time code.

Runs on **http://localhost:3001**.

## Run it

1. Start the backend first (it must allow this app's origin — `ADMIN_URL`, default `http://localhost:3001`):

   ```bash
   cd backend
   pnpm dev
   ```

2. Start the admin app:

   ```bash
   cd admin
   pnpm install
   pnpm dev
   ```

3. Open http://localhost:3001 and sign in.

### Local development login

| Email | Password |
| --- | --- |
| `admin@hustla.ng` | `hustla-admin` |

These are the backend's dev defaults for `ADMIN_EMAIL` / `ADMIN_PASSWORD`. In production (`NODE_ENV=production`)
the backend refuses to start unless both are set explicitly (password at least 8 characters).
The sign-in screen shows the dev hint only when `NEXT_PUBLIC_DEMO_HINT=1` — turn it off for real deployments.

## Configuration

`.env.local` (see `.env.example`):

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000/api   # Hustla API base URL (includes /api)
NEXT_PUBLIC_DEMO_HINT=1                          # show the dev login hint on /login
```

The admin JWT (12-hour lifetime) is kept in `localStorage` under `hustla_admin_token` and sent as
`Authorization: Bearer <token>`. A 401 from any admin call clears the token and returns to `/login`.

## What's inside

| Page | What you can do |
| --- | --- |
| `/login` | Email + password sign-in (admin-only token; rejected by customer/worker endpoints and vice versa) |
| `/` Overview | Users, workers by verification, bookings by status, money collected, 10% commission, payouts owed, pending payments, shortcuts to the queues |
| `/verifications` | Pending ID queue. View the uploaded ID photo (streamed privately through the API, never public), Approve (worker goes live in search, photo deleted), Reject with a reason (worker sees the note and can resubmit, photo deleted) |
| `/disputes` | Open / resolved / all disputed bookings with timeline, reason, money split and payment state. Resolve: **Favour customer** → booking cancelled (refunds are manual in v1), **Favour worker** → restore status before the dispute, **Dismiss** → restore (no action). A note is saved with the decision |
| `/workers` | All workers with verification status, filter + search; toggle availability; suspend / unsuspend (suspended workers are hidden from search, public profile and new bookings) |
| `/bookings` | All bookings, filter by status + search, drill into any booking for full detail and timeline |
| `/payments` | Payment ledger: reference, booking, customer, worker, amount, commission, payout, status; totals for paid payments |

## Privacy notes

- ID numbers are never stored by the backend; only the uploaded photo reference is kept while a review is
  pending. The photo is only readable through `GET /api/admin/verifications/:id/document` with an admin token,
  is served with `Cache-Control: no-store`, and is deleted as soon as you approve or reject.
- The only admin account is the env-configured one. There is no admin signup, and no admin table in the database.

## Checks

```bash
pnpm exec tsc --noEmit
pnpm lint
pnpm build
```
