import type { PaymentProviderName } from "../config.js";

export interface WorkerSubaccount {
  // Split-payment subaccount code (Paystack ACCT_… / Flutterwave RS_… / mock ACCT_mock_…).
  code: string;
  // Provider's extra update handle when it differs from the code (Flutterwave's numeric id).
  ref: string | null;
}

// One payout subaccount per enabled provider, stored as JSON in workers.subaccounts.
export type WorkerSubaccounts = Partial<Record<PaymentProviderName, WorkerSubaccount>>;

export function parseWorkerSubaccounts(raw: string | null | undefined): WorkerSubaccounts {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object") return {};
  const source = parsed as Record<string, unknown>;
  const result: WorkerSubaccounts = {};
  for (const name of ["mock", "paystack", "flutterwave"] as PaymentProviderName[]) {
    const entry = source[name];
    if (!entry || typeof entry !== "object") continue;
    const { code, ref } = entry as { code?: unknown; ref?: unknown };
    if (typeof code !== "string" || !code) continue;
    result[name] = { code, ref: typeof ref === "string" && ref ? ref : null };
  }
  return result;
}
