import { Router } from "express";
import multer from "multer";
import type { AppContext } from "../context.js";
import { ApiError } from "../lib/errors.js";
import { requireAuth } from "../middleware/auth.js";
import { ALLOWED_IMAGE_TYPES } from "../providers/storage.js";

// POST /api/uploads — multipart field "file" plus optional "purpose" ("portfolio" | "id").
// Portfolio images are public; ID documents are stored privately and never served.
export function uploadsRouter(ctx: AppContext): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: ctx.config.maxUploadBytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_IMAGE_TYPES[file.mimetype]) cb(null, true);
      else cb(new ApiError("Only image files are allowed.", "UPLOAD_FAILED", 400));
    },
  });

  router.post("/", requireAuth(ctx.config, ctx.db), (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err) {
        next(err);
        return;
      }
      const file = req.file;
      if (!file) {
        next(new ApiError("Choose an image to upload.", "UPLOAD_FAILED", 400));
        return;
      }
      void (async () => {
        try {
          const purpose = typeof req.body?.purpose === "string" ? req.body.purpose : "portfolio";
          const stored =
            purpose === "id"
              ? await ctx.storage.savePrivateImage(file.buffer, file.mimetype)
              : await ctx.storage.saveImage(file.buffer, file.mimetype);
          res.json({ url: stored.url });
        } catch (error) {
          next(error);
        }
      })();
    });
  });

  return router;
}
