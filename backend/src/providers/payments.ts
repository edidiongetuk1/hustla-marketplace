import crypto from "node:crypto";
import type { Config } from "../config.js";
import { fail } from "../lib/errors.js";

export interface PaymentInitInput {
  reference: string;
  amountNaira: number;
  bookingId: string;
  customerPhone: string;
  customerName: string;
}

export interface PaymentInitResult {
  authorizationUrl: string;
  reference: string;
  mock: boolean;
}

export type PaymentVerifyResult = { status: "success" } | { status: "pending" } | { status: "failed" };

export type PaymentWebhookEvent =
  | { kind: "paid"; reference: string; amountKobo: number; currency: string }
  | { kind: "failed"; reference: string }
  | { kind: "ignored" };

export interface PaymentProvider {
  readonly name: "mock" | "paystack";
  initiate(input: PaymentInitInput): Promise<PaymentInitResult>;
  verify(reference: string, expectedAmountNaira: number): Promise<PaymentVerifyResult>;
  // Returns the parsed event when the webhook signature is valid, or null when the
  // provider has no webhook (mock) or the signature does not match.
  verifyWebhook(rawBody: Buffer, signature: string | undefined): PaymentWebhookEvent | null;
}

// Simulated Paystack: hands the customer to the app's test checkout page (/pay/<ref>),
// which confirms through POST /api/payments/verify.
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const;

  async initiate(input: PaymentInitInput): Promise<PaymentInitResult> {
    return { authorizationUrl: `/pay/${input.reference}`, reference: input.reference, mock: true };
  }

  async verify(_reference: string, _expectedAmountNaira: number): Promise<PaymentVerifyResult> {
    return { status: "success" };
  }

  verifyWebhook(_rawBody: Buffer, _signature: string | undefined): PaymentWebhookEvent | null {
    return null;
  }
}

interface PaystackInitializeResponse {
  status?: boolean;
  message?: string;
  data?: { authorization_url?: string; reference?: string };
}

interface PaystackVerifyResponse {
  status?: boolean;
  message?: string;
  data?: { status?: string; amount?: number; currency?: string; reference?: string };
}

interface PaystackWebhookPayload {
  event?: string;
  data?: { status?: string; reference?: string; amount?: number; currency?: string };
}

// Real Paystack integration. Paystack collects the full amount into the Hustla account;
// the payment row records the 10% commission and 90% worker payout so settlement to the
// worker can be automated (Paystack Transfers or Split with subaccounts).
export class PaystackPaymentProvider implements PaymentProvider {
  readonly name = "paystack" as const;

  constructor(
    private readonly secretKey: string,
    private readonly baseUrl: string,
    private readonly frontendUrl: string
  ) {}

  async initiate(input: PaymentInitInput): Promise<PaymentInitResult> {
    const email = `${input.customerPhone.replace(/\D/g, "")}@pay.hustla.ng`;
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/transaction/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          amount: input.amountNaira * 100, // Paystack works in kobo
          reference: input.reference,
          callback_url: `${this.frontendUrl}/payments/callback`,
          metadata: { bookingId: input.bookingId, customerName: input.customerName },
        }),
      });
    } catch {
      fail("We couldn't reach Paystack. Check your connection and try again.", "PAYMENT_PROVIDER_ERROR", 502);
    }
    const body = (await response.json().catch(() => null)) as PaystackInitializeResponse | null;
    if (!response.ok || !body?.status || !body.data?.authorization_url) {
      fail("We couldn't start your payment with Paystack. Please try again.", "PAYMENT_INIT_FAILED", 502);
    }
    return {
      authorizationUrl: body.data.authorization_url,
      reference: body.data.reference ?? input.reference,
      mock: false,
    };
  }

  async verify(reference: string, expectedAmountNaira: number): Promise<PaymentVerifyResult> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${this.secretKey}` },
      });
    } catch {
      fail(
        "We couldn't reach Paystack to confirm your payment. Please try again.",
        "PAYMENT_PROVIDER_ERROR",
        502
      );
    }
    const body = (await response.json().catch(() => null)) as PaystackVerifyResponse | null;
    if (!response.ok || !body?.status || !body.data) {
      fail("We couldn't confirm your payment with Paystack. Please try again.", "PAYMENT_VERIFY_FAILED", 502);
    }
    const tx = body.data;
    if (tx.status === "success") {
      const currencyOk = !tx.currency || tx.currency === "NGN";
      const referenceOk = !tx.reference || tx.reference === reference;
      if (!currencyOk || !referenceOk || tx.amount !== expectedAmountNaira * 100) return { status: "failed" };
      return { status: "success" };
    }
    if (tx.status === "failed" || tx.status === "reversed") return { status: "failed" };
    return { status: "pending" };
  }

  // Paystack signs every webhook with HMAC-SHA512(raw body, secret key) in x-paystack-signature.
  verifyWebhook(rawBody: Buffer, signature: string | undefined): PaymentWebhookEvent | null {
    if (!signature) return null;
    const expected = crypto.createHmac("sha512", this.secretKey).update(rawBody).digest();
    const provided = Buffer.from(signature.trim(), "hex");
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
    let payload: PaystackWebhookPayload;
    try {
      payload = JSON.parse(rawBody.toString("utf8")) as PaystackWebhookPayload;
    } catch {
      return { kind: "ignored" };
    }
    const data = payload.data;
    const reference = typeof data?.reference === "string" ? data.reference : "";
    if (!reference) return { kind: "ignored" };
    if (payload.event === "charge.success" && data?.status === "success") {
      return {
        kind: "paid",
        reference,
        amountKobo: Number(data.amount),
        currency: typeof data.currency === "string" ? data.currency : "",
      };
    }
    if (payload.event === "charge.failed" || data?.status === "failed" || data?.status === "reversed") {
      return { kind: "failed", reference };
    }
    return { kind: "ignored" };
  }
}

export function createPaymentProvider(config: Config): PaymentProvider {
  if (config.payments.provider === "paystack") {
    return new PaystackPaymentProvider(
      config.payments.paystackSecretKey,
      config.payments.paystackBaseUrl,
      config.frontendUrl
    );
  }
  return new MockPaymentProvider();
}
