import crypto from "node:crypto";
import type { Config, PaymentProviderName } from "../config.js";
import type { BankOption } from "../domain/types.js";
import { fail } from "../lib/errors.js";

export interface PaymentInitInput {
  reference: string;
  amountNaira: number;
  bookingId: string;
  customerEmail: string;
  customerName: string;
  // Provider subaccount of the worker (Paystack ACCT_… / Flutterwave RS_…): when present
  // the payment is split automatically.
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
  // Worker's contact phone, for providers that require a business mobile on subaccounts.
  phone?: string;
  // Worker's login email: Flutterwave rejects subaccount creation without business_email.
  email: string;
  // Bank the worker had saved before this change (null when no subaccount existed yet).
  previousBankCode?: string | null;
}

export interface SubaccountResult {
  subaccountCode: string;
  accountName: string;
  // Extra provider handle needed for updates when it differs from the split code
  // (Flutterwave's numeric subaccount id); null when the code itself is the handle.
  subaccountRef: string | null;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  initiate(input: PaymentInitInput): Promise<PaymentInitResult>;
  verify(reference: string, expectedAmountNaira: number): Promise<PaymentVerifyResult>;
  // Returns the parsed event when the webhook signature is valid, or null when the
  // provider has no webhook (mock) or the signature does not match.
  verifyWebhook(rawBody: Buffer, signature: string | undefined): PaymentWebhookEvent | null;
  // Payouts (split payments): bank list, account-name lookup and provider subaccounts.
  listBanks(): Promise<BankOption[]>;
  resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }>;
  createSubaccount(input: SubaccountInput): Promise<SubaccountResult>;
  // `code` is the split code; `ref` is the provider's update handle when it differs from
  // the code. Returns null when the subaccount must be recreated (the provider no longer
  // knows it, or cannot move it to a different bank).
  updateSubaccount(code: string, ref: string | null, input: SubaccountInput): Promise<SubaccountResult | null>;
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
    return { subaccountCode: `ACCT_mock_${digest}`, accountName: MOCK_ACCOUNT_NAME, subaccountRef: null };
  }

  async updateSubaccount(code: string, _ref: string | null, _input: SubaccountInput): Promise<SubaccountResult | null> {
    return { subaccountCode: code, accountName: MOCK_ACCOUNT_NAME, subaccountRef: null };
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
      console.error(
        `[payments] paystack initiate failed for ${input.reference}: HTTP ${response.status} ${body?.message ?? "no message"}`
      );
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
    const { status, ok, body } = await this.call("/subaccount", {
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
        subaccountRef: null,
      };
    }
    console.error(
      `[payments] paystack subaccount create failed: HTTP ${status} ${body?.message ?? "no message"}`
    );
    fail("We couldn't set up your payout account with Paystack. Please try again.", "PAYOUT_SUBACCOUNT_FAILED", 502);
  }

  async updateSubaccount(code: string, _ref: string | null, input: SubaccountInput): Promise<SubaccountResult | null> {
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
        subaccountRef: null,
      };
    }
    console.error(
      `[payments] paystack subaccount update failed: HTTP ${status} ${body?.message ?? "no message"}`
    );
    fail("We couldn't update your payout account with Paystack. Please try again.", "PAYOUT_SUBACCOUNT_FAILED", 502);
  }
}

interface FlutterwaveEnvelope {
  status?: string;
  message?: string;
  data?: unknown;
}

interface FlutterwaveInitializeResponse {
  status?: string;
  message?: string;
  data?: { link?: string };
}

interface FlutterwaveWebhookPayload {
  event?: string;
  data?: { status?: string; tx_ref?: string; amount?: number | string; currency?: string };
}

interface FlutterwaveSubaccount {
  id?: number | string;
  subaccount_id?: string;
  account_number?: string;
  account_bank?: string;
  full_name?: string;
}

function toSubaccountResult(data: FlutterwaveSubaccount): SubaccountResult {
  return {
    subaccountCode: data.subaccount_id as string,
    accountName: typeof data.full_name === "string" ? data.full_name : "",
    subaccountRef: data.id != null ? String(data.id) : null,
  };
}

// Flutterwave requires a contact mobile number on subaccounts: use the worker's real number
// in local 0-prefixed form, or a neutral placeholder when there is none.
function flutterwaveMobile(phone: string | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("234")) return `0${digits.slice(3)}`;
  if (digits.length === 11 && digits.startsWith("0")) return digits;
  return digits || "08000000000";
}

// Real Flutterwave integration (v3 API). Customers pay on Flutterwave's hosted checkout page;
// when the booking's worker has a Flutterwave subaccount the charge is split automatically:
// the subaccount (worker) receives the payout and the main Hustla account keeps the recorded
// commission as a flat charge. Workers without a payout account are settled manually.
export class FlutterwavePaymentProvider implements PaymentProvider {
  readonly name = "flutterwave" as const;
  private banksCache: { at: number; banks: BankOption[] } | null = null;

  constructor(
    private readonly secretKey: string,
    private readonly secretHash: string,
    private readonly baseUrl: string,
    private readonly frontendUrl: string
  ) {}

  private async call(
    pathOrUrl: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<{ status: number; ok: boolean; body: FlutterwaveEnvelope | null }> {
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
      fail("We couldn't reach Flutterwave. Check your connection and try again.", "PAYMENT_PROVIDER_ERROR", 502);
    }
    const body = (await response.json().catch(() => null)) as FlutterwaveEnvelope | null;
    return { status: response.status, ok: response.ok, body };
  }

  async initiate(input: PaymentInitInput): Promise<PaymentInitResult> {
    const basePayload: Record<string, unknown> = {
      tx_ref: input.reference,
      amount: input.amountNaira, // Flutterwave works in naira
      currency: "NGN",
      redirect_url: `${this.frontendUrl}/payments/callback`,
      customer: { email: input.customerEmail, name: input.customerName },
      customizations: { title: "Hustla", description: "Payment for a completed job" },
      meta: { bookingId: input.bookingId },
    };
    // Split payment: with a "flat" transaction charge the main Hustla account keeps exactly
    // our recorded commission and the worker's subaccount receives the rest (minus Flutterwave's
    // fee), which overrides the subaccount's default percentage.
    const splitPayload: Record<string, unknown> | null = input.subaccountCode
      ? {
          ...basePayload,
          subaccounts: [
            {
              id: input.subaccountCode,
              ...(input.platformFeeKobo != null && input.platformFeeKobo > 0
                ? {
                    transaction_charge_type: "flat",
                    transaction_charge: Math.round(input.platformFeeKobo / 100),
                  }
                : {}),
            },
          ],
        }
      : null;

    const post = async (
      payload: Record<string, unknown>
    ): Promise<{ response: Response; body: FlutterwaveInitializeResponse | null }> => {
      let response: Response;
      try {
        response = await fetch(`${this.baseUrl}/v3/payments`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });
      } catch {
        fail("We couldn't reach Flutterwave. Check your connection and try again.", "PAYMENT_PROVIDER_ERROR", 502);
      }
      const body = (await response.json().catch(() => null)) as FlutterwaveInitializeResponse | null;
      return { response, body };
    };

    let { response, body } = await post(splitPayload ?? basePayload);
    if (splitPayload && !response.ok && response.status >= 400 && response.status < 500) {
      // A stale or disabled subaccount (e.g. after switching Flutterwave keys or provider)
      // must never block the customer: retry unsplit. That payout then stays in the Hustla
      // account for manual settlement.
      console.warn(
        `[payments] split initialisation failed for ${input.reference} (HTTP ${response.status}); retrying without subaccount`
      );
      ({ response, body } = await post(basePayload));
    }
    if (!response.ok || body?.status !== "success" || !body.data?.link) {
      console.error(
        `[payments] flutterwave initiate failed for ${input.reference}: HTTP ${response.status} ${typeof body?.message === "string" ? body.message : "no message"}`
      );
      fail("We couldn't start your payment with Flutterwave. Please try again.", "PAYMENT_INIT_FAILED", 502);
    }
    return { authorizationUrl: body.data.link, reference: input.reference, mock: false };
  }

  async verify(reference: string, expectedAmountNaira: number): Promise<PaymentVerifyResult> {
    const { status, ok, body } = await this.call(
      `/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`
    );
    // A checkout that was never completed has no transaction yet.
    if (status === 404 || (body?.status === "error" && /no transaction|not found/i.test(body.message ?? ""))) {
      return { status: "pending" };
    }
    if (!ok || body?.status !== "success" || !body.data) {
      console.error(
        `[payments] flutterwave verify failed for ${reference}: HTTP ${status} ${typeof body?.message === "string" ? body.message : "no message"}`
      );
      fail("We couldn't confirm your payment with Flutterwave. Please try again.", "PAYMENT_VERIFY_FAILED", 502);
    }
    const tx = body.data as { status?: unknown; tx_ref?: unknown; amount?: unknown; currency?: unknown };
    const txStatus = typeof tx.status === "string" ? tx.status.toLowerCase() : "";
    if (txStatus === "successful") {
      const currencyOk = !tx.currency || tx.currency === "NGN";
      const referenceOk = !tx.tx_ref || tx.tx_ref === reference;
      const amountOk = Number(tx.amount) === expectedAmountNaira;
      if (!currencyOk || !referenceOk || !amountOk) return { status: "failed" };
      return { status: "success" };
    }
    if (txStatus === "failed" || txStatus === "cancelled") return { status: "failed" };
    return { status: "pending" };
  }

  // Flutterwave does not sign the body: it sends the secret hash configured in the dashboard
  // (Settings -> Webhooks) in the verif-hash header. Compare it in constant time.
  verifyWebhook(rawBody: Buffer, signature: string | undefined): PaymentWebhookEvent | null {
    if (!signature || !this.secretHash) return null;
    const provided = Buffer.from(signature.trim(), "utf8");
    const expected = Buffer.from(this.secretHash, "utf8");
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
    let payload: FlutterwaveWebhookPayload;
    try {
      payload = JSON.parse(rawBody.toString("utf8")) as FlutterwaveWebhookPayload;
    } catch {
      return { kind: "ignored" };
    }
    if (payload.event !== "charge.completed") return { kind: "ignored" };
    const data = payload.data;
    const reference = typeof data?.tx_ref === "string" ? data.tx_ref.trim() : "";
    if (!reference) return { kind: "ignored" };
    const status = typeof data?.status === "string" ? data.status.toLowerCase() : "";
    if (status === "successful") {
      return {
        kind: "paid",
        reference,
        amountKobo: Math.round(Number(data?.amount) * 100),
        currency: typeof data?.currency === "string" ? data.currency : "",
      };
    }
    if (status === "failed" || status === "cancelled") return { kind: "failed", reference };
    return { kind: "ignored" };
  }

  // Flutterwave's NGN bank list is the source of truth for valid settlement bank codes.
  // Cached for the lifetime of the server instance (24h) so the bank picker doesn't hit
  // Flutterwave on every view.
  async listBanks(): Promise<BankOption[]> {
    if (this.banksCache && Date.now() - this.banksCache.at < 24 * 60 * 60 * 1000) {
      return this.banksCache.banks;
    }
    const { ok, body } = await this.call("/v3/banks/NG");
    if (!ok || body?.status !== "success" || !Array.isArray(body.data)) {
      fail("We couldn't load the bank list right now. Please try again.", "BANKS_UNAVAILABLE", 502);
    }
    const unique = new Map<string, BankOption>();
    for (const raw of body.data as Array<Record<string, unknown>>) {
      const code = typeof raw.code === "string" ? raw.code.trim() : "";
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!code || !name || raw.active === false || raw.is_deleted === true) continue;
      if (!unique.has(code)) unique.set(code, { code, name });
    }
    const banks = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (banks.length === 0) {
      fail("We couldn't load the bank list right now. Please try again.", "BANKS_UNAVAILABLE", 502);
    }
    this.banksCache = { at: Date.now(), banks };
    return banks;
  }

  async resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }> {
    const { status, ok, body } = await this.call("/v3/accounts/resolve", {
      method: "POST",
      body: { account_number: accountNumber, account_bank: bankCode },
    });
    const data = (body?.data ?? null) as { account_name?: unknown } | null;
    if (ok && body?.status === "success" && data && typeof data.account_name === "string" && data.account_name.trim()) {
      return { accountName: data.account_name.trim() };
    }
    if (status >= 400 && status < 500 && status !== 401 && status !== 403) {
      fail(
        "We couldn't verify that account number. Check the bank and account number and try again.",
        "PAYOUT_ACCOUNT_INVALID",
        422
      );
    }
    fail(
      "We couldn't verify your account with Flutterwave right now. Please try again in a moment.",
      "PAYOUT_PROVIDER_ERROR",
      502
    );
  }

  async createSubaccount(input: SubaccountInput): Promise<SubaccountResult> {
    const { status, ok, body } = await this.call("/v3/subaccounts", {
      method: "POST",
      body: {
        account_bank: input.bankCode,
        account_number: input.accountNumber,
        business_name: input.businessName,
        business_email: input.email,
        business_mobile: flutterwaveMobile(input.phone),
        country: "NG",
        split_type: "percentage",
        // The default split only applies to payments started outside Hustla (e.g. dashboard
        // payment links); /initiate always overrides it with the exact flat commission.
        split_value: input.percentageCharge / 100,
      },
    });
    const data = (body?.data ?? null) as FlutterwaveSubaccount | null;
    if (ok && body?.status === "success" && data && typeof data.subaccount_id === "string" && data.subaccount_id) {
      return toSubaccountResult(data);
    }
    // Flutterwave allows only one subaccount per bank + account number. If one already exists
    // (e.g. the worker switched banks and switched back), reuse it instead of failing.
    if (status >= 400 && status < 500 && /already exists/i.test(body?.message ?? "")) {
      const existing = await this.findSubaccount(input.bankCode, input.accountNumber);
      if (existing) return existing;
    }
    console.error(
      `[payments] flutterwave subaccount create failed: HTTP ${status} ${typeof body?.message === "string" ? body.message : "no message"}`
    );
    fail("We couldn't set up your payout account with Flutterwave. Please try again.", "PAYOUT_SUBACCOUNT_FAILED", 502);
  }

  private async findSubaccount(bankCode: string, accountNumber: string): Promise<SubaccountResult | null> {
    const { ok, body } = await this.call(
      `/v3/subaccounts?account_bank=${encodeURIComponent(bankCode)}&account_number=${encodeURIComponent(accountNumber)}`
    );
    if (!ok || body?.status !== "success" || !Array.isArray(body.data)) return null;
    const match = (body.data as FlutterwaveSubaccount[]).find(
      (item) =>
        item.account_bank === bankCode &&
        item.account_number === accountNumber &&
        typeof item.subaccount_id === "string" &&
        item.subaccount_id
    );
    return match ? toSubaccountResult(match) : null;
  }

  async updateSubaccount(code: string, ref: string | null, input: SubaccountInput): Promise<SubaccountResult | null> {
    // Flutterwave's update endpoint keys on the numeric subaccount id and cannot move a
    // subaccount to a different bank, so a bank change returns null (the caller recreates it).
    if (!ref) return null;
    if (input.previousBankCode && input.previousBankCode !== input.bankCode) return null;
    const { status, ok, body } = await this.call(`/v3/subaccounts/${encodeURIComponent(ref)}`, {
      method: "PUT",
      body: {
        business_name: input.businessName,
        business_email: input.email,
        account_number: input.accountNumber,
        split_type: "percentage",
        split_value: input.percentageCharge / 100,
      },
    });
    if (status === 404) return null;
    const data = (body?.data ?? null) as FlutterwaveSubaccount | null;
    if (ok && body?.status === "success" && data) {
      return {
        subaccountCode:
          typeof data.subaccount_id === "string" && data.subaccount_id ? data.subaccount_id : code,
        accountName: typeof data.full_name === "string" ? data.full_name : "",
        subaccountRef: ref,
      };
    }
    console.error(
      `[payments] flutterwave subaccount update failed: HTTP ${status} ${typeof body?.message === "string" ? body.message : "no message"}`
    );
    fail("We couldn't update your payout account with Flutterwave. Please try again.", "PAYOUT_SUBACCOUNT_FAILED", 502);
  }
}

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProviderName, string> = {
  mock: "Test mode",
  paystack: "Paystack",
  flutterwave: "Flutterwave",
};

export interface PaymentProviderChoice {
  id: PaymentProviderName;
  label: string;
}

// One or more enabled payment providers. With a single provider every payment goes straight to
// it; with several (PAYMENT_PROVIDER=paystack,flutterwave) the customer chooses at checkout and
// the chosen provider is stored on the payment row.
export class PaymentGateway {
  readonly providers: PaymentProvider[];

  constructor(providers: PaymentProvider[]) {
    if (providers.length === 0) throw new Error("At least one payment provider is required.");
    this.providers = providers;
  }

  names(): PaymentProviderName[] {
    return this.providers.map((provider) => provider.name);
  }

  // "paystack,flutterwave" — reported by /api/health and startup logs.
  label(): string {
    return this.names().join(",");
  }

  isMock(): boolean {
    return this.providers.length === 1 && this.providers[0].name === "mock";
  }

  defaultName(): PaymentProviderName {
    return this.providers[0].name;
  }

  get(name: string): PaymentProvider | undefined {
    return this.providers.find((provider) => provider.name === name);
  }

  // Methods offered to the customer at checkout, in configured order.
  choices(): PaymentProviderChoice[] {
    return this.providers.map((provider) => ({ id: provider.name, label: PAYMENT_PROVIDER_LABELS[provider.name] }));
  }

  // Tries every enabled provider: Paystack signs the body (x-paystack-signature), Flutterwave
  // echoes the configured secret hash (verif-hash). Mock has no webhook.
  verifyWebhook(
    rawBody: Buffer,
    headers: { paystackSignature?: string; flutterwaveHash?: string }
  ): { provider: PaymentProviderName; event: PaymentWebhookEvent } | null {
    for (const provider of this.providers) {
      if (provider.name === "mock") continue;
      const signature = provider.name === "flutterwave" ? headers.flutterwaveHash : headers.paystackSignature;
      const event = provider.verifyWebhook(rawBody, signature);
      if (event) return { provider: provider.name, event };
    }
    return null;
  }

  // Banks that work with every enabled provider (same code in each list, named by the first).
  async listBanks(): Promise<BankOption[]> {
    if (this.providers.length === 1) return this.providers[0].listBanks();
    const lists = await Promise.all(this.providers.map((provider) => provider.listBanks()));
    const [primary, ...others] = lists;
    const shared = primary.filter((bank) => others.every((list) => list.some((other) => other.code === bank.code)));
    if (shared.length === 0) {
      fail("We couldn't load the bank list right now. Please try again.", "BANKS_UNAVAILABLE", 502);
    }
    return shared.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Account name lookup: every enabled provider must recognise the account, so the saved payout
  // account works no matter which provider the customer chooses at checkout.
  async resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }> {
    let accountName = "";
    for (const provider of this.providers) {
      const resolved = await provider.resolveAccount(accountNumber, bankCode);
      if (!accountName) accountName = resolved.accountName;
    }
    return { accountName };
  }
}

export function createPaymentGateway(config: Config): PaymentGateway {
  const providers = config.payments.providers.map((name): PaymentProvider => {
    if (name === "paystack") {
      return new PaystackPaymentProvider(
        config.payments.paystackSecretKey,
        config.payments.paystackBaseUrl,
        config.frontendUrl
      );
    }
    if (name === "flutterwave") {
      return new FlutterwavePaymentProvider(
        config.payments.flutterwaveSecretKey,
        config.payments.flutterwaveSecretHash,
        config.payments.flutterwaveBaseUrl,
        config.frontendUrl
      );
    }
    return new MockPaymentProvider();
  });
  return new PaymentGateway(providers);
}
