// The client's address as each host writes it, and the network the shop's limits count it under.
// Run: node --test tests/client.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientAddress, networkOf } from '../src/lib/client.ts';

const from = (entries: Record<string, string>) => new Headers(entries);

test("on the owner's machine: the last X-Forwarded-For entry, the one its TLS proxy wrote", () => {
  assert.equal(clientAddress(from({ 'x-forwarded-for': '203.0.113.9' }), 'own-hardware'), '203.0.113.9');
  assert.equal(clientAddress(from({ 'x-forwarded-for': '198.18.0.1, 10.0.0.2,203.0.113.9 ' }), 'own-hardware'), '203.0.113.9');
  assert.equal(clientAddress(from({ 'x-real-ip': '198.18.0.1', 'x-nf-client-connection-ip': '198.18.0.2' }), 'own-hardware'), 'unknown');
  assert.equal(clientAddress(from({}), 'own-hardware'), 'unknown');
});

test("on Netlify: x-nf-client-connection-ip, which Netlify writes, and never X-Forwarded-For", () => {
  for (const provider of ['netlify-free', 'netlify-personal']) {
    assert.equal(clientAddress(from({ 'x-nf-client-connection-ip': '2001:db8::7', 'x-forwarded-for': '198.18.0.1, 2001:db8::7, 100.64.0.22' }), provider), '2001:db8::7');
    assert.equal(clientAddress(from({ 'x-forwarded-for': '198.18.0.1' }), provider), 'unknown');
  }
});

test('on Vercel: x-real-ip, else the X-Forwarded-For Vercel wrote in place of the one sent', () => {
  assert.equal(clientAddress(from({ 'x-real-ip': '203.0.113.9', 'x-forwarded-for': '203.0.113.9' }), 'vercel-pro'), '203.0.113.9');
  assert.equal(clientAddress(from({ 'x-forwarded-for': '203.0.113.9' }), 'vercel-pro'), '203.0.113.9');
});

test('networkOf: an IPv4 address however it is written, an IPv6 address by its /64, anything else as given', () => {
  const cases: Array<[string, string]> = [
    ['203.0.113.9', '203.0.113.9'], ['203.0.113.9:51234', '203.0.113.9'], ['::ffff:203.0.113.9', '203.0.113.9'], ['::ffff:cb00:7109', '203.0.113.9'],
    ['203.000.113.009', '203.0.113.9'], ['2001:db8::1', '2001:db8:0:0::/64'], ['2001:DB8:0:0:ffff:ffff:ffff:ffff', '2001:db8:0:0::/64'],
    ['[2001:db8:a:b::1]:443', '2001:db8:a:b::/64'], ['fe80::1%en0', 'fe80:0:0:0::/64'], ['unknown', 'unknown'], ['999.0.0.1', '999.0.0.1'],
    ['2001:db8::1::2', '2001:db8::1::2'],
  ];
  for (const [address, network] of cases) assert.equal(networkOf(address), network, address);
  const one = new Set(Array.from({ length: 50 }, (_, host) => networkOf(`2001:db8:5:6:${host.toString(16)}::${(host * 7).toString(16)}`)));
  assert.deepEqual([...one], ['2001:db8:5:6::/64'], 'every address of a /64 is one client');
});
