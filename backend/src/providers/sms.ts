import type { Config } from "../config.js";

export interface SmsProvider {
  readonly name: string;
  send(to: string, message: string): Promise<void>;
}

// Development provider: prints the SMS to the server log instead of sending it.
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = "console";

  async send(to: string, message: string): Promise<void> {
    console.log(`[sms:console] to=${to} :: ${message}`);
  }
}

// Termii (https://developers.termii.com) — Nigerian SMS gateway for OTP delivery.
export class TermiiSmsProvider implements SmsProvider {
  readonly name = "termii";

  constructor(
    private readonly apiKey: string,
    private readonly senderId: string,
    private readonly baseUrl: string
  ) {}

  async send(to: string, message: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/api/sms/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: to.replace(/^\+/, ""),
        from: this.senderId,
        sms: message,
        type: "plain",
        channel: "generic",
        api_key: this.apiKey,
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Termii SMS failed (${response.status}): ${detail.slice(0, 200)}`);
    }
  }
}

export function createSmsProvider(config: Config): SmsProvider {
  if (config.otp.provider === "termii") {
    return new TermiiSmsProvider(config.otp.termiiApiKey, config.otp.termiiSenderId, config.otp.termiiBaseUrl);
  }
  return new ConsoleSmsProvider();
}

export function otpMessage(config: Config, code: string): string {
  const minutes = Math.max(1, Math.round(config.otp.expiresInSeconds / 60));
  return `Your Hustla verification code is ${code}. It expires in ${minutes} minutes. Never share it with anyone.`;
}
