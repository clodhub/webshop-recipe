// The client's address: the first entry of X-Forwarded-For, which the host's proxy sets (Next.js sets it from the socket when
// it runs without one); requests that carry none share one address.
export function clientOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
}
