// The client's address as the host the shop runs on writes it, and the network a client's requests are counted under.

type Headers = { get(name: string): string | null };

// The address the host wrote for the connection, never one the client could have written: Netlify's
// x-nf-client-connection-ip; Vercel's x-real-ip, which Vercel sets from the connection as it does X-Forwarded-For; on the
// owner's machine the last X-Forwarded-For entry, the one its TLS proxy added (Caddy replaces what the client sent), while
// the shop listens to that machine only. A request that carries none shares one address with the others.
export function clientAddress(headers: Headers, provider: string): string {
  const forwarded = (headers.get('x-forwarded-for') ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
  const address = provider === 'netlify-free' || provider === 'netlify-personal' ? headers.get('x-nf-client-connection-ip')
    : provider === 'vercel-pro' ? headers.get('x-real-ip') ?? forwarded[0]
    : forwarded.at(-1);
  return address?.trim() || 'unknown';
}

const IPV4 = /^((?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?$/;

// What a client's requests are counted under: an IPv4 address, also written as an IPv4-mapped IPv6 address or with a port; an
// IPv6 address by its /64 network, since one subscriber is given a whole /64 and can use any address in it; other text as given.
export function networkOf(address: string): string {
  let text = address.trim().toLowerCase();
  const bracketed = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(text);
  if (bracketed) text = bracketed[1];
  text = text.replace(/%[0-9a-z._~-]+$/, '');
  const mapped = /^::ffff:(.+)$/.exec(text);
  const v4 = IPV4.exec(mapped ? mapped[1] : text);
  if (v4) {
    const octets = v4[1].split('.').map(Number);
    return octets.every((octet) => octet <= 255) ? octets.join('.') : text;
  }
  if (!text.includes(':') || !/^[0-9a-f:]+$/.test(text)) return text;
  const halves = text.split('::');
  if (halves.length > 2) return text;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return text;
  const groups = [...head, ...Array<string>(missing).fill('0'), ...tail];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return text;
  const values = groups.map((group) => parseInt(group, 16));
  if (values.slice(0, 5).every((value) => value === 0) && values[5] === 0xffff) {
    return [values[6] >> 8, values[6] & 255, values[7] >> 8, values[7] & 255].join('.');
  }
  return `${values.slice(0, 4).map((value) => value.toString(16)).join(':')}::/64`;
}
