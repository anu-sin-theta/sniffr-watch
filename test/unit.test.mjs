import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { makePsl, isLocal } from '../extension/core/psl.js'; import { makeLinkCheck } from '../extension/core/link.js';
import { fingerprint, shardOf, has, parents } from '../extension/core/hash.js'; import { findLinks, toUrl } from '../extension/core/links.js'; import { checkEndpoint } from '../extension/core/ai.js';
const J = (f) => JSON.parse(fs.readFileSync(f)), psl = makePsl(J('extension/data/psl.json'));
const link = makeLinkCheck(J('ml/models/link.json'), new Int8Array(fs.readFileSync('ml/models/link.bin')), psl);

test('finds the registered part of an address', () => {
  assert.equal(psl.reg('a.b.co.uk'), 'b.co.uk'); assert.equal(psl.reg('x.blogspot.com'), 'x.blogspot.com');
  assert.equal(psl.icannReg('x.blogspot.com'), 'blogspot.com'); assert.ok(psl.isShared('x.blogspot.com')); assert.equal(psl.reg('co.uk'), null);
});
test('a listed site covers its subdomains but never a whole hosting service', () => {
  assert.deepEqual(parents('a.b.evil.co.uk', psl), ['a.b.evil.co.uk', 'b.evil.co.uk', 'evil.co.uk']);
  assert.deepEqual(parents('a.x.blogspot.com', psl), ['a.x.blogspot.com', 'x.blogspot.com']);
});
test('list lookup finds what is there and nothing else', async () => {
  const hosts = Array.from({ length: 500 }, (_, i) => `site${i}.com`), rows = (await Promise.all(hosts.map(fingerprint))).map((x) => Buffer.from(x)).sort(Buffer.compare), all = Buffer.concat(rows);
  for (const h of hosts) assert.ok(has(all, await fingerprint(h)));
  for (let i = 500; i < 1000; i++) assert.ok(!has(all, await fingerprint(`site${i}.com`)));
  assert.ok(!has(new Uint8Array(), await fingerprint('a.com'))); assert.match(shardOf(rows[0]), /^[0-9a-f]{3}$/);
});
test('known Indian sites get no warning', () => {
  const bad = fs.readFileSync('ml/src/indian_sites.txt', 'utf8').split(/\s+/).filter(Boolean).filter((h) => ['danger', 'caution'].includes(link(h).level));
  assert.deepEqual(bad, []);
});
test('a scam page on a popular free host is not trusted because of the host', () => {
  for (const h of ['netflix-billing.weebly.com', 'help-ledger.teachable.com', 'x.mybluehost.me']) assert.notEqual(link(h).level, 'known', h);
  assert.equal(link('weebly.com').level, 'known'); assert.deepEqual(parents('a.weebly.com', psl), ['a.weebly.com']);
});
test('a fake brand address gets a warning and says why', () => {
  const v = link('paypal-secure-login.verify-account.top'); assert.equal(v.level, 'danger'); assert.match(v.reasons.join(), /PayPal/);
});
test('pulls links out of a message and unwraps redirects', () => {
  assert.deepEqual(findLinks('Dear user, KYC expired: http://sbi-kyc.top/a?b=1. or visit bit.ly/xyz!').map((u) => u.href), ['http://sbi-kyc.top/a?b=1', 'http://bit.ly/xyz']);
  assert.equal(toUrl('https://www.google.com/url?q=https://evil.top/x&sa=D').hostname, 'evil.top'); assert.equal(toUrl('javascript:alert(1)'), null);
});
test('AI address must be secure or on this computer', () => {
  assert.equal(checkEndpoint('https://api.x.com/v1/'), 'https://api.x.com/v1/chat/completions'); assert.equal(checkEndpoint('http://localhost:11434'), 'http://localhost:11434/v1/chat/completions');
  for (const u of ['http://api.x.com/v1', 'ftp://x', 'https://a:b@x.com']) assert.throws(() => checkEndpoint(u));
});
test('local addresses are left alone', () => { for (const h of ['localhost', '192.168.1.1', '10.0.0.2', 'nas.local']) assert.ok(isLocal(h)); assert.ok(!isLocal('example.com')); assert.ok(!isLocal('8.8.8.8')); });
test('every chat and mail site we mark links on is known, so its pages are never read', () => {
  for (const m of J('extension/manifest.base.json').content_scripts[1].matches) assert.equal(link(new URL(m.replace('*', '')).hostname).level, 'known', m);
});
test('spots a famous name on someone else’s site, for any brand', () => {
  for (const h of ['coinbaserescue.com', 'mail.coinbaseguard.com', 'scotiaonline-preventfraud-scotiabank.com', 'customersupport-bankofamerica.com']) assert.equal(link(h).level, 'danger', h);
  for (const h of ['hii-whatsappt.com', 'my-0utlook.net', 'login-revolut.app']) assert.notEqual(link(h).level, 'ok', h);
});
test('leaves real sites with those names alone', () => {
  for (const h of ['amazon.se', 'tripadvisor.fr', 'mastercardservices.com', 'revolutionparts.io', 'alicloudapi.com', 'gitkraken.com', 'patriotledger.com', 'bitdefender.de']) assert.ok(['ok', 'known'].includes(link(h).level), h);
});
