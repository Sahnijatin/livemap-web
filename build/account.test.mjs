// Tests for the free-account step in src/landing/account.js. Usage: node --test build/account.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const code = fs.readFileSync(new URL('../src/landing/account.js', import.meta.url), 'utf8');
// One page load in a browser that keeps `store`.
const load = (store, hash = '', full = false) => {
  const w = { crypto, went: null, at: null, location: { hash, pathname: '/x', search: '', assign: u => { w.went = u; } }, history: { replaceState: (a, b, u) => { w.at = u; } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error('full'); store.set(k, v); }, removeItem: k => store.delete(k) } };
  new Function('window', code)(w);
  return w;
};
const keyOf = u => new URL(u).searchParams.get('key');

test('there and back: the text returns once and the browser is ready', () => {
  const s = new Map(), a = load(s);
  assert.equal(a.Account.ready(), false);
  assert.equal(a.Account.ask('er-diagram-generator', 'create table t'), true);
  assert.match(a.went, /^https:\/\/app\.livemap\.in\/free-tool\?tool=er-diagram-generator&key=[a-f0-9]{32}$/);
  const b = load(s, `#account=${keyOf(a.went)}`);
  assert.equal(b.at, '/x'); assert.equal(b.Account.ready(), true);
  assert.equal(b.Account.back('er-diagram-generator'), 'create table t'); assert.equal(b.Account.back(), null);
  assert.equal(load(s).Account.ready(), true);
});
test('a made-up key, or no key, does not unlock but the text is still there', () => {
  const s = new Map(); load(s).Account.ask('readme-generator', 'mine');
  const b = load(s, `#account=${'a'.repeat(32)}`);
  assert.equal(b.Account.ready(), false); assert.equal(b.Account.back('gitignore-generator'), null); assert.equal(b.Account.back('readme-generator'), 'mine');
  assert.equal(load(new Map(), `#account=${'a'.repeat(32)}`).Account.ready(), false);
});
test('text the browser cannot keep: stays on the page', () => {
  const a = load(new Map(), '', true);
  assert.equal(a.Account.ask('er-diagram-generator', 'x'), false); assert.equal(a.went, null);
});
test('text runs out after an hour, the account after 30 days', () => {
  const s = new Map(); load(s).Account.ask('readme-generator', 'old');
  s.set('livemap:free-tool', JSON.stringify({ ...JSON.parse(s.get('livemap:free-tool')), at: Date.now() - 3700000 }));
  s.set('livemap:free-account', JSON.stringify({ at: Date.now() - 31 * 864e5 }));
  const a = load(s); assert.equal(a.Account.back(), null); assert.equal(a.Account.ready(), false); assert.equal(s.has('livemap:free-tool'), false);
});
