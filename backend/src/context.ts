import type { Config } from "./config.js";
import type { Db } from "./db/adapter.js";
import type { IdVerificationProvider } from "./providers/id-verification.js";
import type { PaymentProvider } from "./providers/payments.js";
import type { SmsProvider } from "./providers/sms.js";
import type { Storage } from "./providers/storage.js";

export interface AppContext {
  config: Config;
  db: Db;
  sms: SmsProvider;
  idVerification: IdVerificationProvider;
  payments: PaymentProvider;
  storage: Storage;
}
