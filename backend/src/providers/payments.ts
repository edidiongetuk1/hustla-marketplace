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

export interface PaymentProvider {
  readonly name: "mock" | "paystack";
  initiate(input: PaymentInitInput): Promise<PaymentInitResult>;
  verify(reference: string, expectedAmountNaira: number): Promise<PaymentVerifyResult>;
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
}

interface PaystackInitializeResponse {
  status?: boolean;
  message?: string;
  data?: { authorization_url?: string; reference?: string };
}

interface PaystackVerifyResponse {
  status?: boolean;
  message?: string;
  data?: { status?: string; amount?: number; currency?: string };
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
      if (!currencyOk || tx.amount !== expectedAmountNaira * 100) return { status: "failed" };
      return { status: "success" };
    }
    if (tx.status === "failed" || tx.status === "reversed") return { status: "failed" };
    return { status: "pending" };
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
