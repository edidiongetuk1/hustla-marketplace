import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Config } from "../config.js";
import { fail } from "../lib/errors.js";

export const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Identifies an image from its magic bytes so a renamed file can't pose as another MIME type.
export function detectImageType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  if (buffer.length >= 6) {
    const gif = buffer.subarray(0, 6).toString("ascii");
    if (gif === "GIF87a" || gif === "GIF89a") return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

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

export interface Storage {
  readonly name: "local" | "supabase";
  // Creates local directories or remote buckets if they do not exist yet.
  ensure(): Promise<void>;
  saveImage(buffer: Buffer, mimeType: string): Promise<{ filename: string; url: string }>;
  savePrivateImage(buffer: Buffer, mimeType: string): Promise<{ filename: string; ref: string; url: string }>;
  parseUploadUrl(url: string): ParsedUpload | null;
  readPrivateRef(ref: string | null): Promise<PrivateDocument | null>;
  removeRef(ref: string | null): Promise<void>;
}

function newFilename(mimeType: string): string {
  const ext = ALLOWED_IMAGE_TYPES[mimeType];
  if (!ext) fail("Only image files are allowed.", "UPLOAD_FAILED", 400);
  return `${crypto.randomUUID()}.${ext}`;
}

function mimeForFilename(filename: string): string | null {
  return MIME_BY_EXT[path.extname(filename).slice(1).toLowerCase()] ?? null;
}

function splitRef(ref: string | null): { visibility: "public" | "private"; filename: string } | null {
  if (!ref) return null;
  const separator = ref.indexOf(":");
  if (separator <= 0) return null;
  const rawVisibility = ref.slice(0, separator);
  if (rawVisibility !== "public" && rawVisibility !== "private") return null;
  return { visibility: rawVisibility, filename: path.basename(ref.slice(separator + 1)) };
}

function pathnameOf(url: string, base: string): string {
  try {
    return new URL(url, base).pathname;
  } catch {
    return url;
  }
}

const PRIVATE_PATH = /^\/private\/([A-Za-z0-9._-]+)$/;

// Local-disk storage for uploaded images.
//  - public/  : portfolio photos and avatars, served read-only at /uploads/<file>.
//  - private/ : ID documents, never served over HTTP; deleted as soon as verification
//               reaches a final decision (NDPA/GAID data-minimisation).
export class LocalStorage implements Storage {
  readonly name = "local" as const;
  private readonly privateDir: string;

  constructor(
    private readonly uploadDir: string,
    private readonly publicUrl: string
  ) {
    this.privateDir = path.join(path.dirname(uploadDir), "private-uploads");
  }

  async ensure(): Promise<void> {
    fs.mkdirSync(this.uploadDir, { recursive: true });
    fs.mkdirSync(this.privateDir, { recursive: true });
  }

  async saveImage(buffer: Buffer, mimeType: string): Promise<{ filename: string; url: string }> {
    const filename = this.write(this.uploadDir, buffer, mimeType);
    return { filename, url: `${this.publicUrl}/uploads/${filename}` };
  }

  async savePrivateImage(buffer: Buffer, mimeType: string): Promise<{ filename: string; ref: string; url: string }> {
    const filename = this.write(this.privateDir, buffer, mimeType);
    return { filename, ref: `private:${filename}`, url: `${this.publicUrl}/private/${filename}` };
  }

  // Resolves an upload URL (ours or a relative /uploads/... path) to a stored reference.
  parseUploadUrl(url: string): ParsedUpload | null {
    const pathname = pathnameOf(url, this.publicUrl);
    const match = /^\/(uploads|private)\/([A-Za-z0-9._-]+)$/.exec(pathname);
    if (!match) return null;
    const visibility = match[1] === "private" ? "private" : "public";
    const filename = path.basename(match[2]);
    return { ref: `${visibility}:${filename}`, filename, visibility };
  }

  // Reads a pending ID document for an authenticated admin review. Never exposed over HTTP
  // directly; the admin route streams these bytes after checking the admin token.
  async readPrivateRef(ref: string | null): Promise<PrivateDocument | null> {
    const parsed = splitRef(ref);
    if (!parsed || parsed.visibility !== "private") return null;
    const mimeType = mimeForFilename(parsed.filename);
    if (!mimeType) return null;
    try {
      return { buffer: fs.readFileSync(path.join(this.privateDir, parsed.filename)), mimeType, filename: parsed.filename };
    } catch {
      return null;
    }
  }

  async removeRef(ref: string | null): Promise<void> {
    const parsed = splitRef(ref);
    if (!parsed) return;
    const dir = parsed.visibility === "private" ? this.privateDir : this.uploadDir;
    try {
      fs.unlinkSync(path.join(dir, parsed.filename));
    } catch {
      // Already gone — nothing to clean up.
    }
  }

  private write(dir: string, buffer: Buffer, mimeType: string): string {
    const filename = newFilename(mimeType);
    fs.writeFileSync(path.join(dir, filename), buffer);
    return filename;
  }
}

// Object storage backed by Supabase Storage (free tier). Public images live in a public
// bucket and are served from its public URL; ID documents live in a private bucket and
// are only read through the authenticated admin endpoint.
export class SupabaseStorage implements Storage {
  readonly name = "supabase" as const;

  constructor(
    private readonly baseUrl: string,
    private readonly serviceRoleKey: string,
    private readonly publicBucket: string,
    private readonly privateBucket: string,
    private readonly publicUrl: string
  ) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { apikey: this.serviceRoleKey, Authorization: `Bearer ${this.serviceRoleKey}`, ...extra };
  }

  private objectUrl(bucket: string, filename: string): string {
    return `${this.baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(filename)}`;
  }

  async ensure(): Promise<void> {
    await this.ensureBucket(this.publicBucket, true);
    await this.ensureBucket(this.privateBucket, false);
  }

  private async ensureBucket(bucket: string, isPublic: boolean): Promise<void> {
    const existing = await fetch(`${this.baseUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, {
      headers: this.headers(),
    });
    if (existing.ok) return;
    if (existing.status !== 400 && existing.status !== 404) {
      throw new Error(`Supabase Storage bucket check failed (${existing.status}): ${await existing.text()}`);
    }
    const created = await fetch(`${this.baseUrl}/storage/v1/bucket`, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        id: bucket,
        name: bucket,
        public: isPublic,
        file_size_limit: 5 * 1024 * 1024,
        allowed_mime_types: Object.keys(ALLOWED_IMAGE_TYPES),
      }),
    });
    if (!created.ok) {
      const text = await created.text();
      if (!/already exists/i.test(text)) {
        throw new Error(`Supabase Storage bucket creation failed (${created.status}): ${text}`);
      }
    }
  }

  async saveImage(buffer: Buffer, mimeType: string): Promise<{ filename: string; url: string }> {
    const filename = newFilename(mimeType);
    await this.upload(this.publicBucket, filename, buffer, mimeType);
    return {
      filename,
      url: `${this.baseUrl}/storage/v1/object/public/${encodeURIComponent(this.publicBucket)}/${filename}`,
    };
  }

  async savePrivateImage(buffer: Buffer, mimeType: string): Promise<{ filename: string; ref: string; url: string }> {
    const filename = newFilename(mimeType);
    await this.upload(this.privateBucket, filename, buffer, mimeType);
    // The returned handle is our own non-servable path; the object itself stays in the private bucket.
    return { filename, ref: `private:${filename}`, url: `${this.publicUrl}/private/${filename}` };
  }

  private async upload(bucket: string, filename: string, buffer: Buffer, mimeType: string): Promise<void> {
    const res = await fetch(this.objectUrl(bucket, filename), {
      method: "POST",
      headers: this.headers({ "Content-Type": mimeType }),
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      throw new Error(`Supabase Storage upload failed (${res.status}): ${await res.text()}`);
    }
  }

  parseUploadUrl(url: string): ParsedUpload | null {
    const pathname = pathnameOf(url, this.publicUrl);
    const privateMatch = PRIVATE_PATH.exec(pathname);
    if (privateMatch) {
      return { ref: `private:${privateMatch[1]}`, filename: privateMatch[1], visibility: "private" };
    }
    const publicPrefix = `/storage/v1/object/public/${encodeURIComponent(this.publicBucket)}/`;
    const publicPath = pathname.startsWith(publicPrefix) ? pathname.slice(publicPrefix.length) : null;
    if (publicPath && /^[A-Za-z0-9._-]+$/.test(publicPath)) {
      return { ref: `public:${publicPath}`, filename: publicPath, visibility: "public" };
    }
    return null;
  }

  async readPrivateRef(ref: string | null): Promise<PrivateDocument | null> {
    const parsed = splitRef(ref);
    if (!parsed || parsed.visibility !== "private") return null;
    const mimeType = mimeForFilename(parsed.filename);
    if (!mimeType) return null;
    const res = await fetch(this.objectUrl(this.privateBucket, parsed.filename), { headers: this.headers() });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) {
      throw new Error(`Supabase Storage download failed (${res.status}): ${await res.text()}`);
    }
    return { buffer: Buffer.from(await res.arrayBuffer()), mimeType, filename: parsed.filename };
  }

  async removeRef(ref: string | null): Promise<void> {
    const parsed = splitRef(ref);
    if (!parsed) return;
    const bucket = parsed.visibility === "private" ? this.privateBucket : this.publicBucket;
    try {
      await fetch(this.objectUrl(bucket, parsed.filename), { method: "DELETE", headers: this.headers() });
    } catch {
      // Best-effort cleanup, same as local disk.
    }
  }
}

export function createStorage(config: Config): Storage {
  if (config.storage.provider === "supabase") {
    return new SupabaseStorage(
      config.storage.supabaseUrl,
      config.storage.supabaseServiceRoleKey,
      config.storage.publicBucket,
      config.storage.privateBucket,
      config.publicUrl
    );
  }
  return new LocalStorage(config.uploadDir, config.publicUrl);
}
