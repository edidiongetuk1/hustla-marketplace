import type { Config } from "../config.js";
import type { IdType } from "../domain/types.js";

export interface IdVerificationInput {
  workerId: string;
  idType: IdType;
  // Raw ID number. Passed in memory only — providers must never log or persist it.
  idNumber: string;
  documentUrl: string;
}

export interface IdVerificationResult {
  status: "PENDING" | "VERIFIED" | "REJECTED";
  note: string | null;
}

export interface IdVerificationProvider {
  readonly name: string;
  verify(input: IdVerificationInput): Promise<IdVerificationResult>;
}

// Default provider: submissions wait as PENDING for a human (admin) decision.
export class ManualReviewProvider implements IdVerificationProvider {
  readonly name = "manual";

  async verify(_input: IdVerificationInput): Promise<IdVerificationResult> {
    return { status: "PENDING", note: null };
  }
}

// Demo / integration provider: stands in for a KYC vendor check that confirms the ID
// synchronously. Swap the body for a real provider API call (e.g. NIN verification).
export class InstantCheckProvider implements IdVerificationProvider {
  readonly name = "auto";

  async verify(input: IdVerificationInput): Promise<IdVerificationResult> {
    const looksValid = /^[A-Za-z0-9]{6,20}$/.test(input.idNumber);
    if (!looksValid) {
      return {
        status: "REJECTED",
        note: "We couldn't match that ID number. Check it and try again.",
      };
    }
    return { status: "VERIFIED", note: null };
  }
}

export function createIdVerificationProvider(config: Config): IdVerificationProvider {
  if (config.idVerification.provider === "auto") return new InstantCheckProvider();
  return new ManualReviewProvider();
}
