import type { DatabaseSync } from "node:sqlite";
import type { Config } from "./config.js";
import type { IdVerificationProvider } from "./providers/id-verification.js";
import type { PaymentProvider } from "./providers/payments.js";
import type { SmsProvider } from "./providers/sms.js";
import type { LocalStorage } from "./providers/storage.js";

export interface AppContext {
  config: Config;
  db: DatabaseSync;
  sms: SmsProvider;
  idVerification: IdVerificationProvider;
  payments: PaymentProvider;
  storage: LocalStorage;
}
