import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { loadConfig, type Config } from "./config.js";
import type { AppContext } from "./context.js";
import { openDatabase } from "./db/connection.js";
import { seedIfEmpty } from "./db/seed.js";
import { ApiError } from "./lib/errors.js";
import { createEmailProvider } from "./providers/email.js";
import { createIdVerificationProvider } from "./providers/id-verification.js";
import { createPaymentGateway } from "./providers/payments.js";
import { createStorage } from "./providers/storage.js";
import { authRouter, meRouter } from "./routes/auth.js";
import { adminRouter } from "./routes/admin.js";
import { bookingsRouter } from "./routes/bookings.js";
import { paymentsRouter } from "./routes/payments.js";
import { uploadsRouter } from "./routes/uploads.js";
import { waitlistRouter } from "./routes/waitlist.js";
import { workersRouter } from "./routes/workers.js";

export interface HustlaApp {
  app: Express;
  ctx: AppContext;
}

export async function createContext(config: Config): Promise<AppContext> {
  const db = await openDatabase(config);
  await seedIfEmpty(db);
  const storage = createStorage(config);
  await storage.ensure();
  return {
    config,
    db,
    email: createEmailProvider(config),
    idVerification: createIdVerificationProvider(config),
    payments: createPaymentGateway(config),
    storage,
  };
}

function errorHandler(config: Config) {
  const maxMb = Math.round(config.maxUploadBytes / (1024 * 1024));
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (res.headersSent) return;

    if (err instanceof ApiError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    if (err instanceof multer.MulterError) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? `Image is too large. Use a photo under ${maxMb}MB.`
          : "We couldn't upload that file. Try another one.";
      res.status(400).json({ error: { code: "UPLOAD_FAILED", message } });
      return;
    }
    const httpError = err as { type?: string; status?: number } | null;
    if (httpError?.type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "BAD_REQUEST", message: "Invalid JSON body." } });
      return;
    }
    if (httpError?.type === "entity.too.large") {
      res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." } });
      return;
    }

    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
    res.status(500).json({
      error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again." },
    });
  };
}

export async function createApp(config: Config = loadConfig()): Promise<HustlaApp> {
  const ctx = await createContext(config);
  const app = express();
  app.disable("x-powered-by");
  // One reverse proxy hop (Vercel) in front of the API, so req.ip reflects the real caller.
  app.set("trust proxy", 1);
  app.use(cors({ origin: config.corsOrigins }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use(
    express.json({
      limit: "1mb",
      // Raw bytes are needed to verify provider webhook signatures (Paystack, Flutterwave).
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    })
  );

  // Public uploads only. ID documents live in a separate private directory/bucket and are never served.
  app.use(
    "/uploads",
    express.static(config.uploadDir, { index: false, dotfiles: "ignore", fallthrough: true, maxAge: "7d" })
  );

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "hustla-api",
      time: new Date().toISOString(),
      providers: {
        email: ctx.email.name,
        idVerification: ctx.idVerification.name,
        payments: ctx.payments.label(),
        storage: ctx.storage.name,
        database: ctx.db.dialect,
      },
      demoApprove: config.allowDemoApprove,
    });
  });

  app.use("/api/waitlist", waitlistRouter(ctx));
  app.use("/api/auth", authRouter(ctx));
  app.use("/api/me", meRouter(ctx));
  app.use("/api/workers", workersRouter(ctx));
  app.use("/api/bookings", bookingsRouter(ctx));
  app.use("/api/payments", paymentsRouter(ctx));
  app.use("/api/uploads", uploadsRouter(ctx));
  app.use("/api/admin", adminRouter(ctx));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "We couldn't find that endpoint." } });
  });
  app.use(errorHandler(config));

  return { app, ctx };
}
