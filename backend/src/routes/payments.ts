import { Router } from "express";
import type { AppContext } from "../context.js";
import { commissionFor, payoutFor } from "../domain/money.js";
import { parseWorkerSubaccounts } from "../domain/subaccounts.js";
import type { BookingRow, PaymentRow, WorkerRow } from "../domain/types.js";
import { nextSeq } from "../lib/db.js";
import { fail } from "../lib/errors.js";
import { bodyOf, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { authed, requireAuth } from "../middleware/auth.js";
import { participantBooking } from "../services/access.js";
import { toBookingView } from "../services/views.js";

export function paymentsRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config } = ctx;

  // Provider webhook: the authoritative confirmation, so a charge still settles when the
  // customer closes the browser before the callback page calls /verify. Neither provider has
  // a bearer token here; authenticity comes from the provider's own proof (Paystack: HMAC over
  // the raw body in x-paystack-signature; Flutterwave: the secret hash in verif-hash).
  router.post("/webhook", async (req, res) => {
    const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody ?? Buffer.alloc(0);
    const verified = ctx.payments.verifyWebhook(rawBody, {
      paystackSignature: req.header("x-paystack-signature"),
      flutterwaveHash: req.header("verif-hash"),
    });
    if (!verified) {
      if (ctx.payments.isMock()) fail("Payments webhook is not configured.", "NOT_FOUND", 404);
      fail("Invalid webhook signature.", "INVALID_SIGNATURE", 401);
    }
    const { provider: verifiedProvider, event } = verified;
    if (event.kind === "ignored") {
      res.json({ received: true });
      return;
    }

    const payment = await db.get<PaymentRow>("SELECT * FROM payments WHERE reference = ?", [event.reference]);
    // A valid webhook only settles payments started with the same provider; anything else is
    // acknowledged and ignored.
    if (!payment || payment.provider !== verifiedProvider) {
      res.json({ received: true });
      return;
    }

    if (event.kind === "failed") {
      await db.run("UPDATE payments SET status = 'failed' WHERE reference = ? AND status = 'pending'", [
        payment.reference,
      ]);
      res.json({ received: true });
      return;
    }

    if (payment.status === "paid") {
      res.json({ received: true });
      return;
    }
    const amountOk = event.amountKobo === payment.amount * 100;
    const currencyOk = !event.currency || event.currency === "NGN";
    if (!amountOk || !currencyOk) {
      console.error(`[webhook] ignoring paid event for ${payment.reference}: amount or currency mismatch`);
      res.json({ received: true });
      return;
    }

    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run("UPDATE payments SET status = 'paid', paid_at = ? WHERE reference = ? AND status != 'paid'", [
        now,
        payment.reference,
      ]);
      await tx.run(
        "UPDATE bookings SET status = 'PAID', paid_at = ?, payment_reference = ?, updated_at = ? WHERE id = ? AND status = 'COMPLETED'",
        [now, payment.reference, now, payment.booking_id]
      );
    });
    res.json({ received: true });
  });

  // Payment methods the customer can choose from at checkout (one entry per enabled provider).
  router.get("/providers", (_req, res) => {
    res.json({ providers: ctx.payments.choices() });
  });

  router.use(requireAuth(config, db));

  // Customer starts paying for a COMPLETED job. Creates (or resumes) a pending payment
  // and returns the checkout URL from the chosen provider (defaults to the first enabled one).
  router.post("/initiate", async (req, res) => {
    const user = authed(req);
    const body = bodyOf(req);
    const { booking } = await participantBooking(db, user, str(body.bookingId));
    if (booking.customer_id !== user.id) fail("Only the customer can pay for this booking.", "FORBIDDEN", 403);
    if (booking.status !== "COMPLETED") {
      fail("Payment opens once the worker marks the job complete.", "INVALID_STATE", 409);
    }
    if (booking.agreed_price == null) fail("No agreed price on this booking.", "INVALID_STATE", 409);
    const price = booking.agreed_price;

    const provider = ctx.payments.get(str(body.provider).trim().toLowerCase() || ctx.payments.defaultName());
    if (!provider) fail("Choose a valid payment method.", "INVALID_PROVIDER", 400);
    const providerName = provider.name;

    let payment = await db.get<PaymentRow>(
      "SELECT * FROM payments WHERE booking_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
      [booking.id]
    );

    // Payment provider references are single-use per attempt, so each new initiate retires
    // the previous pending row and creates a fresh reference.
    if (payment && !ctx.payments.isMock()) {
      await db.run("UPDATE payments SET status = 'abandoned' WHERE reference = ?", [payment.reference]);
      payment = undefined;
    }

    if (!payment) {
      payment = await db.transaction(async (tx) => {
        const seq = await nextSeq(tx);
        const row: PaymentRow = {
          reference: `PAY-${seq}`,
          booking_id: booking.id,
          amount: price,
          commission: commissionFor(price),
          payout: payoutFor(price),
          status: "pending",
          provider: providerName,
          created_at: nowIso(),
          paid_at: null,
        };
        await tx.run(
          `INSERT INTO payments (reference, booking_id, amount, commission, payout, status, provider, created_at, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row.reference,
            row.booking_id,
            row.amount,
            row.commission,
            row.payout,
            row.status,
            row.provider,
            row.created_at,
            row.paid_at,
          ]
        );
        return row;
      });
    }

    // Split payments: when the worker has a subaccount with the chosen provider the charge is
    // split at source (worker payout to their bank, our recorded commission stays in the
    // Hustla account). Workers without one are paid out manually later.
    const worker = await db.get<WorkerRow>("SELECT * FROM workers WHERE id = ?", [booking.worker_id]);
    const subaccountCode = worker ? (parseWorkerSubaccounts(worker.subaccounts)[providerName]?.code ?? null) : null;
    const init = await provider.initiate({
      reference: payment.reference,
      amountNaira: payment.amount,
      bookingId: booking.id,
      customerEmail: user.email,
      customerName: user.name,
      subaccountCode,
      platformFeeKobo: subaccountCode ? payment.commission * 100 : null,
    });
    res.json(init);
  });

  // Confirms a payment with the provider. On success the booking becomes PAID and the
  // payment row keeps the 10% commission / 90% worker payout split for settlement.
  router.post("/verify", async (req, res) => {
    const user = authed(req);
    const reference = str(bodyOf(req).reference).trim();
    const payment = reference
      ? await db.get<PaymentRow>("SELECT * FROM payments WHERE reference = ?", [reference])
      : undefined;
    if (!payment) fail("We couldn't find that payment reference.", "NOT_FOUND", 404);
    const { booking } = await participantBooking(db, user, payment.booking_id);
    if (booking.customer_id !== user.id) {
      fail("Only the customer can confirm this payment.", "FORBIDDEN", 403);
    }

    if (payment.status !== "paid") {
      if (booking.status !== "COMPLETED") {
        fail("This booking isn't ready for payment.", "INVALID_STATE", 409);
      }
      // Confirm with the provider the payment was started with.
      const provider = ctx.payments.get(payment.provider);
      if (!provider) fail("That payment method is no longer available.", "PAYMENT_UNAVAILABLE", 409);
      const result = await provider.verify(reference, payment.amount);
      if (result.status === "pending") {
        fail("Your payment is still processing. Check again in a moment.", "PAYMENT_PENDING", 409);
      }
      if (result.status === "failed") {
        fail("That payment didn't go through. Please try again.", "PAYMENT_FAILED", 409);
      }
      const now = nowIso();
      await db.transaction(async (tx) => {
        await tx.run("UPDATE payments SET status = 'paid', paid_at = ? WHERE reference = ? AND status != 'paid'", [
          now,
          reference,
        ]);
        await tx.run(
          "UPDATE bookings SET status = 'PAID', paid_at = ?, payment_reference = ?, updated_at = ? WHERE id = ? AND status = 'COMPLETED'",
          [now, reference, now, booking.id]
        );
      });
    }

    const fresh = (await db.get<BookingRow>("SELECT * FROM bookings WHERE id = ?", [booking.id])) as BookingRow;
    res.json(await toBookingView(db, fresh, user));
  });

  return router;
}
