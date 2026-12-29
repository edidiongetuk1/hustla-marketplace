// Hustla takes a 10% commission on every paid job; the worker keeps the rest.
export const COMMISSION_PERCENT = 10;
export const COMMISSION_RATE = COMMISSION_PERCENT / 100;

export function commissionFor(price: number): number {
  return Math.round(price * COMMISSION_RATE);
}

export function payoutFor(price: number): number {
  return price - commissionFor(price);
}
