export function normalizePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+234")) return `+234${digits.slice(4).replace(/^0+/, "")}`;
  if (digits.startsWith("234")) return `+234${digits.slice(3).replace(/^0+/, "")}`;
  if (digits.startsWith("0") && digits.length === 11) return `+234${digits.slice(1)}`;
  if (digits.length === 10 && !digits.startsWith("0")) return `+234${digits}`;
  return digits;
}

export function isValidNgPhone(input: string): boolean {
  const phone = normalizePhone(input);
  return /^\+234[789]\d{9}$/.test(phone);
}

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

export function isValidEmail(input: string): boolean {
  const email = normalizeEmail(input);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
