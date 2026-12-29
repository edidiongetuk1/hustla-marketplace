import type { Config } from "../config.js";

export interface EmailMessage {
  subject: string;
  text: string;
}

export interface EmailProvider {
  readonly name: string;
  send(to: string, message: EmailMessage): Promise<void>;
}

// Development provider: prints the email to the server log instead of sending it.
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";

  async send(to: string, message: EmailMessage): Promise<void> {
    console.log(`[email:console] to=${to} subject="${message.subject}" :: ${message.text}`);
  }
}

// Brevo (https://www.brevo.com) transactional email API. Free tier: 300 emails/day.
// The sender email (`EMAIL_FROM`) must be a verified sender in the Brevo dashboard.
export class BrevoEmailProvider implements EmailProvider {
  readonly name = "brevo";

  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
    private readonly fromName: string,
    private readonly baseUrl: string
  ) {}

  async send(to: string, message: EmailMessage): Promise<void> {
    const response = await fetch(`${this.baseUrl}/v3/smtp/email`, {
      method: "POST",
      headers: {
        "api-key": this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: this.fromName, email: this.fromEmail },
        to: [{ email: to }],
        subject: message.subject,
        textContent: message.text,
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Brevo email failed (${response.status}): ${detail.slice(0, 200)}`);
    }
  }
}

export function createEmailProvider(config: Config): EmailProvider {
  if (config.email.provider === "brevo") {
    return new BrevoEmailProvider(
      config.email.brevoApiKey,
      config.email.fromEmail,
      config.email.fromName,
      config.email.brevoBaseUrl
    );
  }
  return new ConsoleEmailProvider();
}

export function otpEmail(config: Config, code: string): EmailMessage {
  const minutes = Math.max(1, Math.round(config.otp.expiresInSeconds / 60));
  return {
    subject: `Your Hustla verification code: ${code}`,
    text: `Your Hustla verification code is ${code}. It expires in ${minutes} minutes. Never share it with anyone.`,
  };
}
