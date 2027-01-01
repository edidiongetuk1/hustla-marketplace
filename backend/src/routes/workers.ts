import { Router } from "express";
import type { AppContext } from "../context.js";
import { findArea, nearestArea, type AreaEntry } from "../domain/areas.js";
import { COMMISSION_PERCENT } from "../domain/money.js";
import { parseWorkerSubaccounts, type WorkerSubaccounts } from "../domain/subaccounts.js";
import { getTrade, pickTileColor } from "../domain/trades.js";
import type { IdType, PortfolioItem, SearchCenter, SearchSort, WorkerRow } from "../domain/types.js";
import { fail } from "../lib/errors.js";
import { bodyOf, queryStr, str } from "../lib/request.js";
import { nowIso } from "../lib/time.js";
import { requireAuth, authed } from "../middleware/auth.js";
import { getWorker, requireWorker } from "../services/access.js";
import { toSummary, toWorkerMe, toWorkerProfile } from "../services/views.js";

const ID_TYPES: IdType[] = ["NIN", "DRIVERS_LICENSE", "PASSPORT", "VOTERS_CARD"];

function normalizePortfolio(items: unknown, workerId: string): PortfolioItem[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 8).map((raw, i) => {
    const item = (raw && typeof raw === "object" ? raw : {}) as Partial<PortfolioItem>;
    const label = typeof item.label === "string" && item.label.trim() ? item.label.trim().slice(0, 60) : "Past work";
    return {
      id: typeof item.id === "string" && item.id ? item.id : `${workerId}_p_${Date.now()}_${i}`,
      url: typeof item.url === "string" && item.url ? item.url : null,
      label,
      color: typeof item.color === "string" && item.color ? item.color : pickTileColor(i),
    };
  });
}

export function workersRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config, storage } = ctx;

  // --- Public: search verified workers by trade and area/location ---

  router.get("/search", async (req, res) => {
    const tradeId = queryStr(req.query.tradeId);
    const areaRaw = queryStr(req.query.area).trim();
    const latRaw = queryStr(req.query.lat);
    const lngRaw = queryStr(req.query.lng);
    const lat = latRaw === "" ? undefined : Number(latRaw);
    const lng = lngRaw === "" ? undefined : Number(lngRaw);
    const sortRaw = queryStr(req.query.sort);
    const sort: SearchSort = sortRaw === "rating" || sortRaw === "available" ? sortRaw : "nearest";

    if (!getTrade(tradeId)) fail("Choose a trade to search for.");

    let center: SearchCenter | null = null;
    const hasCoords =
      typeof lat === "number" &&
      typeof lng === "number" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      (lat !== 0 || lng !== 0);

    if (hasCoords) {
      const nearest: AreaEntry = nearestArea(lat, lng);
      center = { lat, lng, label: areaRaw || nearest.name };
    } else if (areaRaw) {
      const area = findArea(areaRaw);
      if (!area) {
        fail("We couldn't find that area. Try a nearby area name or use your location.", "AREA_NOT_FOUND", 404);
      }
      center = { lat: area.lat, lng: area.lng, label: area.name };
    } else {
      fail("Enter your area or use your location.");
    }

    // Only verified, fully onboarded, non-suspended workers are ever discoverable.
    const rows = await db.all<WorkerRow>(
      "SELECT * FROM workers WHERE verification_status = 'VERIFIED' AND onboarding_complete AND NOT suspended AND trade_id = ?",
      [tradeId]
    );
    const list = await Promise.all(
      rows.map((worker) => toSummary(db, worker, center as { lat: number; lng: number }))
    );

    list.sort((a, b) => {
      const da = a.distanceKm ?? Infinity;
      const db_ = b.distanceKm ?? Infinity;
      if (sort === "rating") {
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        if (rb !== ra) return rb - ra;
        return da - db_;
      }
      if (sort === "available") {
        if (a.available !== b.available) return a.available ? -1 : 1;
        return da - db_;
      }
      return da - db_;
    });

    res.json({ workers: list, center });
  });

  // --- Worker account. Registered before "/:id" so the literal "/me" paths win. ---

  // Banks workers can be paid into; the list comes from the payment provider so codes are
  // always valid for account resolution and subaccount settlement.
  router.get("/banks", requireAuth(config, db), async (_req, res) => {
    res.json({ banks: await ctx.payments.listBanks() });
  });

  router.get("/me", requireAuth(config, db), async (req, res) => {
    const worker = await requireWorker(db, authed(req));
    res.json(await toWorkerMe(db, worker, ctx.payments.names()));
  });

  // Payout bank account. The account number is verified against the providers (account name
  // lookup) before we store it, and a subaccount is created or updated with every enabled
  // provider so every payment for this worker splits automatically, whichever provider the
  // customer chooses at checkout (worker payout + 10% Hustla commission).
  router.post("/me/payout", requireAuth(config, db), async (req, res) => {
    const user = authed(req);
    const worker = await requireWorker(db, user);
    const body = bodyOf(req);
    const bankCode = str(body.bankCode).trim();
    if (!bankCode) fail("Choose your bank.");
    const accountNumber = str(body.accountNumber).replace(/[\s-]+/g, "");
    if (!/^\d{10}$/.test(accountNumber)) fail("Enter your 10-digit bank account number.");

    const banks = await ctx.payments.listBanks();
    const bank = banks.find((b) => b.code === bankCode);
    if (!bank) fail("Choose a bank from the list.");

    const resolved = await ctx.payments.resolveAccount(accountNumber, bankCode);
    const existing = parseWorkerSubaccounts(worker.subaccounts);
    const subaccounts: WorkerSubaccounts = {};
    let accountName = "";
    for (const provider of ctx.payments.providers) {
      const current = existing[provider.name];
      const input = {
        businessName: worker.name,
        bankCode,
        accountNumber,
        percentageCharge: COMMISSION_PERCENT,
        phone: user.phone,
        email: user.email,
        previousBankCode: current ? worker.bank_code : null,
      };
      let result = current ? await provider.updateSubaccount(current.code, current.ref, input) : null;
      if (!result) {
        // First time, the provider no longer knows the old subaccount (e.g. keys changed), or
        // the provider cannot move subaccounts to a different bank (Flutterwave).
        result = await provider.createSubaccount(input);
      }
      subaccounts[provider.name] = { code: result.subaccountCode, ref: result.subaccountRef };
      if (!accountName) accountName = result.accountName.trim();
    }

    await db.run(
      `UPDATE workers
       SET bank_code = ?, bank_name = ?, account_number = ?, account_name = ?, subaccounts = ?
       WHERE id = ?`,
      [bank.code, bank.name, accountNumber, accountName || resolved.accountName, JSON.stringify(subaccounts), worker.id]
    );

    res.json(await toWorkerMe(db, (await getWorker(db, worker.id)) as WorkerRow, ctx.payments.names()));
  });

  router.put("/me", requireAuth(config, db), async (req, res) => {
    const worker = await requireWorker(db, authed(req));
    const body = bodyOf(req);

    const tradeId = str(body.tradeId);
    if (!getTrade(tradeId)) fail("Choose your trade.");
    const bio = str(body.bio).trim();
    if (bio.length < 10) fail("Write a short description of your work (at least 10 characters).");
    if (bio.length > 600) fail("Keep your description under 600 characters.");
    const area = str(body.area).trim();
    if (!area) fail("Tell customers which area you cover.");
    const lat = typeof body.lat === "number" ? body.lat : Number.NaN;
    const lng = typeof body.lng === "number" ? body.lng : Number.NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      fail("We couldn't locate that area. Pick an area from the list.");
    }
    const rate = Number(body.rateFrom);
    if (!Number.isFinite(rate) || rate < 500) fail("Enter a starting rate of at least ₦500.");
    const photoUrl = typeof body.photoUrl === "string" && body.photoUrl ? body.photoUrl : null;
    const portfolio = normalizePortfolio(body.portfolio, worker.id);

    await db.run(
      `UPDATE workers
       SET trade_id = ?, bio = ?, area = ?, lat = ?, lng = ?, rate_from = ?, photo_url = ?, portfolio = ?, onboarding_complete = TRUE
       WHERE id = ?`,
      [tradeId, bio, area, lat, lng, Math.round(rate), photoUrl, JSON.stringify(portfolio), worker.id]
    );

    res.json(await toWorkerMe(db, (await getWorker(db, worker.id)) as WorkerRow, ctx.payments.names()));
  });

  router.patch("/me/availability", requireAuth(config, db), async (req, res) => {
    const worker = await requireWorker(db, authed(req));
    const available = Boolean(bodyOf(req).available);
    await db.run("UPDATE workers SET available = ? WHERE id = ?", [available, worker.id]);
    res.json(await toWorkerMe(db, (await getWorker(db, worker.id)) as WorkerRow, ctx.payments.names()));
  });

  // ID verification. NDPA/GAID privacy: the raw ID number is passed to the verification
  // provider in memory only and is never written to the database or logs. The uploaded
  // ID photo is deleted as soon as a final decision (verified/rejected) is recorded.
  router.post("/me/verification", requireAuth(config, db), async (req, res) => {
    const worker = await requireWorker(db, authed(req));
    if (worker.onboarding_complete !== 1) fail("Finish your profile before submitting your ID.");
    const body = bodyOf(req);

    const idTypeRaw = str(body.idType);
    if (!ID_TYPES.includes(idTypeRaw as IdType)) fail("Choose a valid ID type.");
    const idType = idTypeRaw as IdType;
    const idNumber = str(body.idNumber).replace(/\s+/g, "");
    if (!/^[A-Za-z0-9]{6,20}$/.test(idNumber)) fail("Enter a valid ID number (6–20 letters or digits).");
    const documentUrl = str(body.documentUrl);
    if (!documentUrl) fail("Upload a photo of your ID document.");

    const result = await ctx.idVerification.verify({ workerId: worker.id, idType, idNumber, documentUrl });
    const final = result.status !== "PENDING";
    const now = nowIso();
    // Only our own stored uploads are tracked for deletion; external URLs are ignored.
    const docRef = storage.parseUploadUrl(documentUrl)?.ref ?? null;
    const previousPending = await db.all<{ id: number; document_ref: string | null }>(
      "SELECT id, document_ref FROM verifications WHERE worker_id = ? AND status = 'PENDING'",
      [worker.id]
    );

    await db.transaction(async (tx) => {
      await tx.run("DELETE FROM verifications WHERE worker_id = ? AND status = 'PENDING'", [worker.id]);
      await tx.run(
        `INSERT INTO verifications (worker_id, id_type, status, note, document_ref, created_at, reviewed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [worker.id, idType, result.status, result.note, final ? null : docRef, now, final ? now : null]
      );
      await tx.run("UPDATE workers SET verification_status = ?, verification_note = ? WHERE id = ?", [
        result.status,
        result.note,
        worker.id,
      ]);
    });

    for (const row of previousPending) {
      if (row.document_ref && row.document_ref !== docRef) await storage.removeRef(row.document_ref);
    }
    if (final && docRef) await storage.removeRef(docRef);

    res.json(await toWorkerMe(db, (await getWorker(db, worker.id)) as WorkerRow, ctx.payments.names()));
  });

  // Development / demo shortcut: approves the worker without a human reviewer.
  // Disabled by default in production (ALLOW_DEMO_APPROVE).
  router.post("/me/demo-approve", requireAuth(config, db), async (req, res) => {
    if (!config.allowDemoApprove) fail("We couldn't find that.", "NOT_FOUND", 404);
    const worker = await requireWorker(db, authed(req));
    const now = nowIso();
    const pending = await db.all<{ id: number; document_ref: string | null }>(
      "SELECT id, document_ref FROM verifications WHERE worker_id = ? AND status = 'PENDING'",
      [worker.id]
    );

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE verifications SET status = 'VERIFIED', note = NULL, document_ref = NULL, reviewed_at = ?
         WHERE worker_id = ? AND status = 'PENDING'`,
        [now, worker.id]
      );
      await tx.run("UPDATE workers SET verification_status = 'VERIFIED', verification_note = NULL WHERE id = ?", [
        worker.id,
      ]);
    });

    for (const row of pending) {
      await storage.removeRef(row.document_ref);
    }

    res.json(await toWorkerMe(db, (await getWorker(db, worker.id)) as WorkerRow, ctx.payments.names()));
  });

  // --- Public: a verified worker's profile ---

  router.get("/:id", async (req, res) => {
    const worker = await getWorker(db, String(req.params.id));
    if (
      !worker ||
      worker.verification_status !== "VERIFIED" ||
      worker.onboarding_complete !== 1 ||
      worker.suspended === 1
    ) {
      fail("We couldn't find that worker.", "NOT_FOUND", 404);
    }
    res.json(await toWorkerProfile(db, worker));
  });

  return router;
}
