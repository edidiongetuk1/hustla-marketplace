import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fail } from "../lib/errors.js";

export const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export interface ParsedUpload {
  // Opaque reference stored in the database: "public:<file>" or "private:<file>".
  ref: string;
  filename: string;
  visibility: "public" | "private";
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export interface PrivateDocument {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

// Local-disk storage for uploaded images.
//  - public/  : portfolio photos and avatars, served read-only at /uploads/<file>.
//  - private/ : ID documents, never served over HTTP; deleted as soon as verification
//               reaches a final decision (NDPA/GAID data-minimisation).
// Swap for Supabase Storage / S3 in production by keeping the same methods.
export class LocalStorage {
  private readonly privateDir: string;

  constructor(
    private readonly uploadDir: string,
    private readonly publicUrl: string
  ) {
    this.privateDir = path.join(path.dirname(uploadDir), "private-uploads");
  }

  ensureDir(): void {
    fs.mkdirSync(this.uploadDir, { recursive: true });
    fs.mkdirSync(this.privateDir, { recursive: true });
  }

  saveImage(buffer: Buffer, mimeType: string): { filename: string; url: string } {
    const filename = this.write(this.uploadDir, buffer, mimeType);
    return { filename, url: `${this.publicUrl}/uploads/${filename}` };
  }

  savePrivateImage(buffer: Buffer, mimeType: string): { filename: string; ref: string; url: string } {
    const filename = this.write(this.privateDir, buffer, mimeType);
    return { filename, ref: `private:${filename}`, url: `${this.publicUrl}/private/${filename}` };
  }

  // Resolves an upload URL (ours or a relative /uploads/... path) to a stored reference.
  parseUploadUrl(url: string): ParsedUpload | null {
    let pathname = url;
    try {
      pathname = new URL(url, this.publicUrl).pathname;
    } catch {
      pathname = url;
    }
    const match = /^\/(uploads|private)\/([A-Za-z0-9._-]+)$/.exec(pathname);
    if (!match) return null;
    const visibility = match[1] === "private" ? "private" : "public";
    const filename = path.basename(match[2]);
    return { ref: `${visibility}:${filename}`, filename, visibility };
  }

  // Reads a pending ID document for an authenticated admin review. Never exposed over HTTP
  // directly; the admin route streams these bytes after checking the admin token.
  readPrivateRef(ref: string | null): PrivateDocument | null {
    if (!ref || !ref.startsWith("private:")) return null;
    const filename = path.basename(ref.slice("private:".length));
    const mimeType = MIME_BY_EXT[path.extname(filename).slice(1).toLowerCase()];
    if (!mimeType) return null;
    try {
      return { buffer: fs.readFileSync(path.join(this.privateDir, filename)), mimeType, filename };
    } catch {
      return null;
    }
  }

  removeRef(ref: string | null): void {
    if (!ref) return;
    const separator = ref.indexOf(":");
    if (separator <= 0) return;
    const visibility = ref.slice(0, separator);
    const filename = path.basename(ref.slice(separator + 1));
    const dir = visibility === "private" ? this.privateDir : this.uploadDir;
    try {
      fs.unlinkSync(path.join(dir, filename));
    } catch {
      // Already gone — nothing to clean up.
    }
  }

  private write(dir: string, buffer: Buffer, mimeType: string): string {
    const ext = ALLOWED_IMAGE_TYPES[mimeType];
    if (!ext) fail("Only image files are allowed.", "UPLOAD_FAILED", 400);
    const filename = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(dir, filename), buffer);
    return filename;
  }
}
