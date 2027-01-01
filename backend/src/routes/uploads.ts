import { Router } from "express";
import multer from "multer";
import type { AppContext } from "../context.js";
import { ApiError } from "../lib/errors.js";
import { requireAuth } from "../middleware/auth.js";
import { ALLOWED_IMAGE_TYPES, detectImageType } from "../providers/storage.js";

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
          const purpose = req.body?.purpose === "id" ? "id" : "portfolio";
          if (purpose === "id" && req.user?.role !== "WORKER") {
            next(new ApiError("Only worker accounts can upload ID documents.", "FORBIDDEN", 403));
            return;
          }
          // The upload's real type comes from its bytes, not the client-declared Content-Type.
          const mimeType = detectImageType(file.buffer);
          if (!mimeType) {
            next(new ApiError("That file doesn't look like a valid image. Upload a JPG, PNG, WEBP or GIF photo.", "UPLOAD_FAILED", 400));
            return;
          }
          const stored =
            purpose === "id"
              ? await ctx.storage.savePrivateImage(file.buffer, mimeType)
              : await ctx.storage.saveImage(file.buffer, mimeType);
          res.json({ url: stored.url });
        } catch (error) {
          next(error);
        }
      })();
    });
  });

  return router;
}
