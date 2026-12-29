import crypto from "node:crypto";
import type { Config } from "../config.js";
import type { BankOption } from "../domain/types.js";
import { fail } from "../lib/errors.js";

export interface PaymentInitInput {
  reference: string;
  amountNaira: number;
  bookingId: string;
  customerEmail: string;
  customerName: string;
  // Paystack subaccount of the worker: when present the payment is split automatically.
  subaccountCode?: string | null;
  // Flat fee kept by the Hustla account, in kobo (our recorded commission).
  platformFeeKobo?: number | null;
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

export interface SubaccountInput {
  businessName: string;
  bankCode: string;
  accountNumber: string;
  // Percentage of every split payment kept by the main (Hustla) account.
  percentageCharge: number;
}

export interface SubaccountResult {
  subaccountCode: string;
  accountName: string;
}

export interface PaymentProvider {
  readonly name: "mock" | "paystack";
  initiate(input: PaymentInitInput): Promise<PaymentInitResult>;
  verify(reference: string, expectedAmountNaira: number): Promise<PaymentVerifyResult>;
  // Returns the parsed event when the webhook signature is valid, or null when the
  // provider has no webhook (mock) or the signature does not match.
  verifyWebhook(rawBody: Buffer, signature: string | undefined): PaymentWebhookEvent | null;
  // Payouts (split payments): bank list, account-name lookup and Paystack subaccounts.
  listBanks(): Promise<BankOption[]>;
  resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }>;
  createSubaccount(input: SubaccountInput): Promise<SubaccountResult>;
  // Returns null when the provider no longer knows that subaccount (it must be recreated).
  updateSubaccount(code: string, input: SubaccountInput): Promise<SubaccountResult | null>;
}

// Simulated Nigerian bank list used by the mock provider (and mock-mode dev).
const MOCK_BANKS: BankOption[] = [
  { code: "044", name: "Access Bank" },
  { code: "050", name: "Ecobank" },
  { code: "214", name: "FCMB" },
  { code: "070", name: "Fidelity Bank" },
  { code: "011", name: "First Bank" },
  { code: "058", name: "GTBank" },
  { code: "082", name: "Keystone Bank" },
  { code: "50211", name: "Kuda MFB" },
  { code: "50515", name: "Moniepoint MFB" },
  { code: "999992", name: "OPay" },
  { code: "999991", name: "PalmPay" },
  { code: "076", name: "Polaris Bank" },
  { code: "221", name: "Stanbic IBTC" },
  { code: "232", name: "Sterling Bank" },
  { code: "033", name: "UBA" },
  { code: "032", name: "Union Bank" },
  { code: "215", name: "Unity Bank" },
  { code: "035", name: "Wema Bank" },
  { code: "057", name: "Zenith Bank" },
];

const MOCK_ACCOUNT_NAME = "VERIFIED ACCOUNT HOLDER";
// Simulated "account name lookup failed" number so the error path is testable in mock mode.
const MOCK_INVALID_ACCOUNT_NUMBER = "0000000000";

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

  async listBanks(): Promise<BankOption[]> {
    return MOCK_BANKS;
  }

  async resolveAccount(accountNumber: string, _bankCode: string): Promise<{ accountName: string }> {
    if (accountNumber === MOCK_INVALID_ACCOUNT_NUMBER) {
      fail(
        "We couldn't verify that account number. Check the bank and account number and try again.",
        "PAYOUT_ACCOUNT_INVALID",
        422
      );
    }
    return { accountName: MOCK_ACCOUNT_NAME };
  }

  async createSubaccount(input: SubaccountInput): Promise<SubaccountResult> {
    const digest = crypto
      .createHash("sha1")
      .update(`${input.bankCode}:${input.accountNumber}`)
      .digest("hex")
      .slice(0, 10)
      .toUpperCase();
    return { subaccountCode: `ACCT_mock_${digest}`, accountName: MOCK_ACCOUNT_NAME };
  }

  async updateSubaccount(code: string, _input: SubaccountInput): Promise<SubaccountResult | null> {
    return { subaccountCode: code, accountName: MOCK_ACCOUNT_NAME };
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

interface PaystackEnvelope {
  status?: boolean;
  message?: string;
  data?: unknown;
  meta?: { next?: unknown; pageCount?: unknown };
}

// Real Paystack integration. Customers pay through Paystack checkout; the customer's booking
// worker may have a Paystack subaccount, in which case the charge is split automatically:
// the subaccount (worker) receives the payout and the main Hustla account keeps the recorded
// commission. Workers without a payout account are settled manually from the Hustla account.
export class PaystackPaymentProvider implements PaymentProvider {
  readonly name = "paystack" as const;
  private banksCache: { at: number; banks: BankOption[] } | null = null;

  constructor(
    private readonly secretKey: string,
    private readonly baseUrl: string,
    private readonly frontendUrl: string
  ) {}

  private async call(
    pathOrUrl: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<{ status: number; ok: boolean; body: PaystackEnvelope | null }> {
    const url = pathOrUrl.startsWith("http") ? pathOrUrl : `${this.baseUrl}${pathOrUrl}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: init.method ?? "GET",
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      fail("We couldn't reach Paystack. Check your connection and try again.", "PAYMENT_PROVIDER_ERROR", 502);
    }
    const body = (await response.json().catch(() => null)) as PaystackEnvelope | null;
    return { status: response.status, ok: response.ok, body };
  }

  async initiate(input: PaymentInitInput): Promise<PaymentInitResult> {
    const basePayload: Record<string, unknown> = {
      email: input.customerEmail,
      amount: input.amountNaira * 100, // Paystack works in kobo
      reference: input.reference,
      callback_url: `${this.frontendUrl}/payments/callback`,
      metadata: { bookingId: input.bookingId, customerName: input.customerName },
    };
    // Split payment: the worker's subaccount receives the payout and the Hustla account keeps
    // exactly our recorded commission (transaction_charge overrides the subaccount percentage).
    const splitPayload: Record<string, unknown> | null = input.subaccountCode
      ? {
          ...basePayload,
          subaccount: input.subaccountCode,
          bearer: "account",
          ...(input.platformFeeKobo != null && input.platformFeeKobo > 0
            ? { transaction_charge: input.platformFeeKobo }
            : {}),
        }
      : null;

    const post = async (
      payload: Record<string, unknown>
    ): Promise<{ response: Response; body: PaystackInitializeResponse | null }> => {
      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}/transaction/initialize`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
      } catch {
        fail("We couldn't reach Paystack. Check your connection and try again.", "PAYMENT_PROVIDER_ERROR", 502);
      }
      const body = (await response.json().catch(() => null)) as PaystackInitializeResponse | null;
      return { response, body };
    };

    let { response, body } = await post(splitPayload ?? basePayload);
    if (splitPayload && !response.ok && response.status >= 400 && response.status < 500) {
      // A stale or disabled subaccount (e.g. after switching Paystack keys) must never block the
      // customer: retry unsplit. That payout then stays in the Hustla account for manual settlement.
      console.warn(
        `[payments] split initialisation failed for ${input.reference} (HTTP ${response.status}); retrying without subaccount`
      );
      ({ response, body } = await post(basePayload));
    }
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

  // Paystack's bank list is the source of truth for valid settlement bank codes. Cached for
  // the lifetime of the server instance (24h) so the bank picker doesn't hit Paystack per view.
  async listBanks(): Promise<BankOption[]> {
    if (this.banksCache && Date.now() - this.banksCache.at < 24 * 60 * 60 * 1000) {
      return this.banksCache.banks;
    }
    const collected: BankOption[] = [];
    let hops = 0;
    let nextUrl: string | null = `${this.baseUrl}/bank?currency=NGN&perPage=100`;
    while (nextUrl && hops < 10) {
      hops += 1;
      const { ok, body } = await this.call(nextUrl);
      if (!ok || !body?.status || !Array.isArray(body.data)) {
        fail("We couldn't load the bank list right now. Please try again.", "BANKS_UNAVAILABLE", 502);
      }
      for (const raw of body.data as Array<Record<string, unknown>>) {
        const code = typeof raw.code === "string" ? raw.code.trim() : "";
        const name = typeof raw.name === "string" ? raw.name.trim() : "";
        if (!code || !name || raw.active === false || raw.is_deleted === true) continue;
        collected.push({ code, name });
      }
      const metaNext = typeof body.meta?.next === "string" && body.meta.next ? body.meta.next : null;
      const pageCount = typeof body.meta?.pageCount === "number" ? body.meta.pageCount : 0;
      if (metaNext) {
        nextUrl = metaNext;
      } else if (pageCount > hops) {
        nextUrl = `${this.baseUrl}/bank?currency=NGN&perPage=100&page=${hops + 1}`;
      } else {
        nextUrl = null;
      }
    }
    const unique = new Map<string, BankOption>();
    for (const bank of collected) {
      if (!unique.has(bank.code)) unique.set(bank.code, bank);
    }
    const banks = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (banks.length === 0) {
      fail("We couldn't load the bank list right now. Please try again.", "BANKS_UNAVAILABLE", 502);
    }
    this.banksCache = { at: Date.now(), banks };
    return banks;
  }

  async resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }> {
    const { status, ok, body } = await this.call(
      `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`
    );
    const data = (body?.data ?? null) as { account_name?: unknown } | null;
    if (ok && body?.status && data && typeof data.account_name === "string" && data.account_name.trim()) {
      return { accountName: data.account_name.trim() };
    }
    if (status >= 400 && status < 500 && status !== 401 && status !== 403) {
      fail(
        "We couldn't verify that account number. Check the bank and account number and try again.",
        "PAYOUT_ACCOUNT_INVALID",
        422
      );
    }
    fail("We couldn't verify your account with Paystack right now. Please try again in a moment.", "PAYOUT_PROVIDER_ERROR", 502);
  }

  async createSubaccount(input: SubaccountInput): Promise<SubaccountResult> {
    const { ok, body } = await this.call("/subaccount", {
      method: "POST",
      body: {
        business_name: input.businessName,
        settlement_bank: input.bankCode,
        account_number: input.accountNumber,
        percentage_charge: input.percentageCharge,
      },
    });
    const data = (body?.data ?? null) as { subaccount_code?: unknown; account_name?: unknown } | null;
    if (ok && body?.status && data && typeof data.subaccount_code === "string" && data.subaccount_code) {
      return {
        subaccountCode: data.subaccount_code,
        accountName: typeof data.account_name === "string" ? data.account_name : "",
      };
    }
    fail("We couldn't set up your payout account with Paystack. Please try again.", "PAYOUT_SUBACCOUNT_FAILED", 502);
  }

  async updateSubaccount(code: string, input: SubaccountInput): Promise<SubaccountResult | null> {
    const { status, ok, body } = await this.call(`/subaccount/${encodeURIComponent(code)}`, {
      method: "PUT",
      body: {
        business_name: input.businessName,
        settlement_bank: input.bankCode,
        account_number: input.accountNumber,
        percentage_charge: input.percentageCharge,
      },
    });
    if (status === 404) return null;
    const data = (body?.data ?? null) as { subaccount_code?: unknown; account_name?: unknown } | null;
    if (ok && body?.status && data) {
      return {
        subaccountCode:
          typeof data.subaccount_code === "string" && data.subaccount_code ? data.subaccount_code : code,
        accountName: typeof data.account_name === "string" ? data.account_name : "",
      };
    }
    fail("We couldn't update your payout account with Paystack. Please try again.", "PAYOUT_SUBACCOUNT_FAILED", 502);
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
