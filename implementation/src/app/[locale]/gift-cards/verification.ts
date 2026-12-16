// What the purchase page and the email link's page share in the browser: the channel that announces a confirmed
// address to the purchase tab, and the note of which address this browser asked a code for.
export const CHANNEL = 'shop-email-verification';
export const PENDING = 'shop-email-verification-pending';
const PENDING_HOURS = 2;

export function notePending(email: string): void {
  try {
    localStorage.setItem(PENDING, JSON.stringify({ email: email.trim().toLowerCase(), at: Date.now() }));
  } catch {
    // Without storage the link's page asks the buyer to type the code instead.
  }
}

// Whether this browser asked a code for the address in the last hours.
export function pendingFor(email: string): boolean {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING) ?? 'null') as { email?: string; at?: number } | null;
    return value?.email === email.trim().toLowerCase() && typeof value.at === 'number' && Date.now() - value.at < PENDING_HOURS * 3600_000;
  } catch {
    return false;
  }
}
