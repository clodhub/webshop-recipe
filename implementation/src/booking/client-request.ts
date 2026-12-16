const STORAGE = 'shop.booking-request';

export async function bookingRequestKey(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const fingerprint = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  const saved = window.sessionStorage.getItem(STORAGE);
  if (saved) {
    try {
      const previous = JSON.parse(saved);
      if (previous.fingerprint === fingerprint && typeof previous.key === 'string') return previous.key;
    } catch { window.sessionStorage.removeItem(STORAGE); }
  }
  const key = crypto.randomUUID();
  window.sessionStorage.setItem(STORAGE, JSON.stringify({ fingerprint, key }));
  return key;
}

export function clearBookingRequest() { window.sessionStorage.removeItem(STORAGE); }
