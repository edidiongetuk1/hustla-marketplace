import path from "node:path";
import { fileURLToPath } from "node:url";

export type EmailProviderName = "console" | "brevo";
export type IdVerificationProviderName = "manual" | "auto";
export type PaymentProviderName = "mock" | "paystack" | "flutterwave";
export type StorageProviderName = "local" | "supabase";

export interface Config {
  nodeEnv: string;
  isProduction: boolean;
  backendRoot: string;
  port: number;
  // PostgreSQL connection string (e.g. Supabase). When empty the local SQLite file is used.
  databaseUrl: string;
  databasePath: string;
  jwtSecret: string;
  frontendUrl: string;
  adminUrl: string;
  publicUrl: string;
  corsOrigins: string[];
  uploadDir: string;
  maxUploadBytes: number;
  storage: {
    provider: StorageProviderName;
    supabaseUrl: string;
    supabaseServiceRoleKey: string;
    publicBucket: string;
    privateBucket: string;
  };
  otp: {
    devCode: string;
    expiresInSeconds: number;
    resendCooldownSeconds: number;
    maxAttempts: number;
  };
  email: {
    provider: EmailProviderName;
    brevoApiKey: string;
    brevoBaseUrl: string;
    fromEmail: string;
    fromName: string;
  };
  idVerification: {
    provider: IdVerificationProviderName;
  };
  payments: {
    // Enabled providers in checkout order. A single entry sends every payment straight to that
    // provider; several entries (e.g. paystack + flutterwave) let the customer pick at checkout.
    providers: PaymentProviderName[];
    paystackSecretKey: string;
    paystackBaseUrl: string;
    flutterwaveSecretKey: string;
    flutterwaveSecretHash: string;
    flutterwaveBaseUrl: string;
  };
  allowDemoApprove: boolean;
  admin: {
    email: string;
    password: string;
  };
}

// src/config.ts and dist/config.js both resolve to the backend/ directory.
export const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Load backend/.env when present. Existing process.env values win.
try {
  process.loadEnvFile(path.join(BACKEND_ROOT, ".env"));
} catch {
  // No .env file — rely on the real environment.
}

function env(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function resolveFromRoot(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(BACKEND_ROOT, value);
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

// PAYMENT_PROVIDER accepts one name or a comma-separated list ("paystack,flutterwave" lets the
// customer choose at checkout). Unset means mock.
function parsePaymentProviders(raw: string | undefined): PaymentProviderName[] {
  if (!raw) return ["mock"];
  const names = raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (names.length === 0) return ["mock"];
  const providers: PaymentProviderName[] = [];
  for (const name of names) {
    if (name !== "mock" && name !== "paystack" && name !== "flutterwave") {
      throw new Error(
        `Invalid PAYMENT_PROVIDER "${name}": use mock, paystack, flutterwave, or a comma-separated list like paystack,flutterwave.`
      );
    }
    if (!providers.includes(name)) providers.push(name);
  }
  if (providers.includes("mock") && providers.length > 1) {
    throw new Error("PAYMENT_PROVIDER=mock cannot be combined with paystack or flutterwave.");
  }
  return providers;
}

function intEnv(name: string, fallback: number): number {
  const raw = env(name);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${name}: expected a positive number, got "${raw}".`);
  }
  return parsed;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const nodeEnv = env("NODE_ENV") ?? "development";
  const isProduction = nodeEnv === "production";
  const port = overrides.port ?? intEnv("PORT", 4000);

  const jwtSecret = overrides.jwtSecret ?? env("JWT_SECRET");
  if (isProduction && (!jwtSecret || jwtSecret.length < 32)) {
    throw new Error("JWT_SECRET must be set to a random string of at least 32 characters in production.");
  }

  const email: Config["email"] = {
    provider: overrides.email?.provider ?? (env("EMAIL_PROVIDER") === "brevo" ? "brevo" : "console"),
    brevoApiKey: env("BREVO_API_KEY") ?? "",
    brevoBaseUrl: stripTrailingSlash(env("BREVO_BASE_URL") ?? "https://api.brevo.com"),
    fromEmail: env("EMAIL_FROM") ?? "",
    fromName: env("EMAIL_FROM_NAME") ?? "Hustla",
    ...overrides.email,
  };
  if (email.provider === "brevo" && (!email.brevoApiKey || !email.fromEmail)) {
    throw new Error("BREVO_API_KEY and EMAIL_FROM are required when EMAIL_PROVIDER=brevo.");
  }

  const devCodeRaw = env("OTP_DEV_CODE");
  if (isProduction && devCodeRaw) {
    throw new Error("OTP_DEV_CODE must not be set in production.");
  }
  const devCode = overrides.otp?.devCode ?? devCodeRaw ?? (isProduction ? "" : "123456");

  const paymentProviders = overrides.payments?.providers ?? parsePaymentProviders(env("PAYMENT_PROVIDER"));
  const paystackSecretKey = overrides.payments?.paystackSecretKey ?? env("PAYSTACK_SECRET_KEY") ?? "";
  if (paymentProviders.includes("paystack") && !paystackSecretKey) {
    throw new Error("PAYSTACK_SECRET_KEY is required when PAYMENT_PROVIDER includes paystack.");
  }
  const flutterwaveSecretKey = overrides.payments?.flutterwaveSecretKey ?? env("FLUTTERWAVE_SECRET_KEY") ?? "";
  const flutterwaveSecretHash = overrides.payments?.flutterwaveSecretHash ?? env("FLUTTERWAVE_SECRET_HASH") ?? "";
  if (paymentProviders.includes("flutterwave") && (!flutterwaveSecretKey || !flutterwaveSecretHash)) {
    throw new Error(
      "FLUTTERWAVE_SECRET_KEY and FLUTTERWAVE_SECRET_HASH are required when PAYMENT_PROVIDER includes flutterwave."
    );
  }

  const idProvider = overrides.idVerification?.provider ?? (env("ID_VERIFY_PROVIDER") === "auto" ? "auto" : "manual");

  const allowDemoApproveRaw = env("ALLOW_DEMO_APPROVE");
  const allowDemoApprove =
    overrides.allowDemoApprove ?? (allowDemoApproveRaw !== undefined ? allowDemoApproveRaw === "true" : !isProduction);

  const frontendUrl = stripTrailingSlash(env("FRONTEND_URL") ?? "http://localhost:3000");
  const adminUrl = stripTrailingSlash(env("ADMIN_URL") ?? "http://localhost:3001");
  const publicUrl = stripTrailingSlash(env("PUBLIC_URL") ?? `http://localhost:${port}`);
  const extraOrigins = (env("CORS_ORIGINS") ?? "")
    .split(",")
    .map((origin) => stripTrailingSlash(origin.trim()))
    .filter(Boolean);
  const corsOrigins = Array.from(new Set([frontendUrl, adminUrl, ...extraOrigins]));

  // Single back-office account. Dev gets readable defaults; production must set real values.
  const adminEmail = overrides.admin?.email ?? env("ADMIN_EMAIL") ?? (isProduction ? "" : "admin@hustla.ng");
  const adminPassword = overrides.admin?.password ?? env("ADMIN_PASSWORD") ?? (isProduction ? "" : "hustla-admin");
  if (isProduction && (!adminEmail.includes("@") || adminPassword.length < 8)) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters) must be set in production.");
  }

  const storage: Config["storage"] = {
    provider: overrides.storage?.provider ?? (env("STORAGE_PROVIDER") === "supabase" ? "supabase" : "local"),
    supabaseUrl: stripTrailingSlash(env("SUPABASE_URL") ?? ""),
    supabaseServiceRoleKey: env("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    publicBucket: env("SUPABASE_PUBLIC_BUCKET") ?? "hustla-public",
    privateBucket: env("SUPABASE_PRIVATE_BUCKET") ?? "hustla-private",
    ...overrides.storage,
  };
  const supabaseUrl = stripTrailingSlash(storage.supabaseUrl);
  storage.supabaseUrl = supabaseUrl;
  if (storage.provider === "supabase" && (!supabaseUrl || !storage.supabaseServiceRoleKey)) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_PROVIDER=supabase.");
  }

  return {
    nodeEnv,
    isProduction,
    backendRoot: BACKEND_ROOT,
    port,
    databaseUrl: overrides.databaseUrl ?? env("DATABASE_URL") ?? "",
    databasePath: overrides.databasePath ?? resolveFromRoot(env("DATABASE_PATH") ?? "./data/hustla.db"),
    jwtSecret: jwtSecret ?? "dev-only-secret-change-me-before-production",
    frontendUrl,
    adminUrl,
    publicUrl,
    corsOrigins,
    uploadDir: overrides.uploadDir ?? resolveFromRoot(env("UPLOAD_DIR") ?? "./data/uploads"),
    maxUploadBytes: Math.round((overrides.maxUploadBytes ?? intEnv("MAX_UPLOAD_MB", 3) * 1024 * 1024)),
    storage,
    otp: {
      devCode,
      expiresInSeconds: intEnv("OTP_EXPIRES_SECONDS", 300),
      resendCooldownSeconds: intEnv("OTP_RESEND_COOLDOWN_SECONDS", 30),
      maxAttempts: intEnv("OTP_MAX_ATTEMPTS", 5),
      ...overrides.otp,
    },
    email,
    idVerification: {
      provider: idProvider,
    },
    payments: {
      providers: paymentProviders,
      paystackSecretKey,
      paystackBaseUrl: stripTrailingSlash(env("PAYSTACK_BASE_URL") ?? "https://api.paystack.co"),
      flutterwaveSecretKey,
      flutterwaveSecretHash,
      flutterwaveBaseUrl: stripTrailingSlash(env("FLUTTERWAVE_BASE_URL") ?? "https://api.flutterwave.com"),
      ...overrides.payments,
    },
    allowDemoApprove,
    admin: {
      email: adminEmail,
      password: adminPassword,
    },
  };
}
