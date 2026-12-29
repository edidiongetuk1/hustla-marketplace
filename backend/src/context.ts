import type { Config } from "./config.js";
import type { Db } from "./db/adapter.js";
import type { EmailProvider } from "./providers/email.js";
import type { IdVerificationProvider } from "./providers/id-verification.js";
import type { PaymentProvider } from "./providers/payments.js";
import type { Storage } from "./providers/storage.js";

export interface AppContext {
  config: Config;
  db: Db;
  email: EmailProvider;
  idVerification: IdVerificationProvider;
  payments: PaymentProvider;
  storage: Storage;
}
