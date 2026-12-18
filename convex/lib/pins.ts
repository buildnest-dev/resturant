export type StaffRole = 'owner' | 'manager' | 'cashier' | 'kitchen' | 'waiter';

export const ROLE_LETTER: Record<Exclude<StaffRole, 'owner'>, string> & { owner: string } = {
  owner: 'O',
  manager: 'M',
  cashier: 'C',
  kitchen: 'K',
  waiter: 'W',
};

/** Digits a PIN must have: waiters use the restaurant setting (4 or 6); everyone else 6. */
export function pinDigitsFor(role: StaffRole, waiterPinDigits: number): number {
  return role === 'waiter' ? (waiterPinDigits === 6 ? 6 : 4) : 6;
}

/** Returns an error message, or null when the PIN is acceptable. */
export function pinProblem(pin: string, digits: number): string | null {
  if (!new RegExp(`^\\d{${digits}}$`).test(pin)) return `PIN must be exactly ${digits} digits.`;
  if (/^(\d)\1+$/.test(pin)) return 'PIN is too easy to guess. Do not repeat one digit.';
  const d = [...pin].map(Number);
  const up = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const down = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
  if (up || down) return 'PIN is too easy to guess. Do not use a straight run of digits.';
  return null;
}

/** Owner and team passwords: 10+ characters with a letter and a digit. */
export function passwordProblem(password: string): string | null {
  if (password.length < 10) return 'Password needs at least 10 characters.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password needs a letter and a digit.';
  return null;
}

export function normalizeStaffId(raw: string): string {
  return raw.trim().toUpperCase();
}
export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}
