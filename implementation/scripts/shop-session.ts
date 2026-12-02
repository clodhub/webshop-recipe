// The running shop the files scripts work with (SHOP_URL, http://localhost:3000 by default) and an admin session there, from the
// shop API's sign-in with ADMIN_PIN: the files are kept by the server, also when they are in its memory.
export function shopAddress(env: Record<string, string | undefined> = process.env): string {
  return (env.SHOP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export async function adminSession(shop: string, pin: string = process.env.ADMIN_PIN ?? ''): Promise<string> {
  if (!pin.trim()) throw new Error("Set ADMIN_PIN to the shop's admin PIN.");
  const response = await fetch(`${shop}/api/v1/staff/sessions`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'admin', pin }),
  });
  const body = (await response.json().catch(() => ({}))) as { token?: string; error?: { code?: string } };
  if (response.status !== 201 || !body.token) throw new Error(`The shop at ${shop} refused the admin sign-in: ${response.status} ${body.error?.code ?? ''}`.trim());
  return body.token;
}
