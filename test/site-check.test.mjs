// node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fetchFront, isPublicAddress, readHost } from '../lib/safe-fetch.mjs';
import { checkSite, evaluate } from '../lib/site-check.mjs';
import { limiter } from '../lib/limit.mjs';

const code = c => e => e.code === c;

test('private and special addresses are refused', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::a9fe:a9fe', 'fd00:ec2::254', 'fe80::1', '2002:7f00:1::', '2001:db8::1', 'ff02::1', 'nonsense']) assert.equal(isPublicAddress(a), false, a);
  for (const a of ['8.8.8.8', '172.32.0.1', '76.76.21.21', '2606:4700::1111', '2a00:1450:4009::200e']) assert.equal(isPublicAddress(a), true, a);
});

test('only names of public websites are accepted', () => {
  assert.equal(readHost(' Example.com '), 'example.com');
  assert.equal(readHost('https://www.example.com/a?b=c#d'), 'www.example.com');
  assert.equal(readHost('example.com.'), 'example.com');
  assert.equal(readHost('bücher.example'), 'xn--bcher-kva.example');
  for (const bad of ['', 'not a site', 'ftp://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'example.com:8080', 'https://a:b@example.com', '127.0.0.1', '2130706433', '0x7f.1', '0177.0.0.1', '[::1]', 'https://[::ffff:7f00:1]/', 'localhost', 'x.localhost', 'printer.local', 'metadata.google.internal', 'intranet', null, 7, {}]) assert.throws(() => readHost(bad), e => Boolean(e.code), String(bad));
});

// A stand-in for the internet: every name leads to one local server, which sees the Host header and the scheme.
async function web(t, handler) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const scheme = req.headers['x-scheme'];
    seen.push(`${scheme}://${req.headers.host}${req.url}`);
    handler(req, res, scheme);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const connected = [];
  const request = o => {
    o.lookup(o.host, {}, (_e, address) => connected.push(address));
    return http.request({ ...o, protocol: 'http:', host: '127.0.0.1', port: server.address().port, lookup: undefined, headers: { ...o.headers, host: o.host, 'x-scheme': o.protocol.slice(0, -1) } });
  };
  return { seen, connected, request, signal: AbortSignal.timeout(3000), resolve: async () => [{ address: '8.8.8.8', family: 4 }] };
}
const redirect = (res, to) => { res.writeHead(302, { location: to }); res.end(); };

test('connects to the address that was checked, and asks for the front page only', async t => {
  const w = await web(t, (_req, res) => { res.setHeader('content-type', 'text/html'); res.end('<p>hi'); });
  const r = await fetchFront('example.com', w);
  assert.equal(r.body, '<p>hi');
  assert.deepEqual(w.connected, ['8.8.8.8']);
  assert.deepEqual(w.seen, ['https://example.com/']);
});

test('refuses names that lead to a private address, even next to a public one', async t => {
  const w = await web(t, (_req, res) => res.end());
  w.resolve = async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }];
  await assert.rejects(fetchFront('example.com', w), code('private'));
  assert.equal(w.seen.length, 0);
});

test('redirects are checked again', async t => {
  let to;
  const w = await web(t, (req, res) => (req.headers.host === 'example.com' ? redirect(res, to) : res.end('no')));
  w.resolve = async h => [{ address: h === 'inside.example.org' ? '169.254.169.254' : '8.8.8.8', family: 4 }];
  for (to of ['http://169.254.169.254/latest/meta-data/', 'http://localhost/', 'http://127.1/', 'https://example.com:6379/', 'file:///etc/passwd', 'gopher://example.org/']) await assert.rejects(fetchFront('example.com', w), code('redirect'), to);
  to = 'http://inside.example.org/';
  await assert.rejects(fetchFront('example.com', w), code('private'));
  to = 'https://example.com/';
  await assert.rejects(fetchFront('example.com', w), code('redirect')); // a loop
  assert.ok(w.seen.every(u => u === 'https://example.com/'), w.seen.join());
});

test('a redirect cannot aim a chosen path at another site', async t => {
  const w = await web(t, (req, res) => {
    if (req.headers.host === 'example.com') return redirect(res, 'https://www.example.com/en?x=1');
    if (req.headers.host === 'www.example.com') return redirect(res, 'https://victim.org/delete?id=1');
    res.end('ok');
  });
  await fetchFront('example.com', w);
  assert.deepEqual(w.seen, ['https://example.com/', 'https://www.example.com/en?x=1', 'https://victim.org/']);
});

test('big and slow pages are cut off', async t => {
  const w = await web(t, (req, res) => { res.setHeader('content-type', 'text/html'); if (req.headers.host === 'big.example.com') { res.on('error', () => {}); const more = () => { while (!res.destroyed && res.write('x'.repeat(65536))); res.once('drain', more); }; more(); } });
  assert.equal((await fetchFront('big.example.com', w)).body.length, 512 * 1024);
  await assert.rejects(checkSite('slow.example.com', { ...w, timeout: 200 }), code('timeout'));
});

const good = {
  'strict-transport-security': ['max-age=63072000'], 'content-security-policy': ["default-src 'self'; frame-ancestors 'none'"],
  'x-content-type-options': ['nosniff'], 'referrer-policy': ['strict-origin-when-cross-origin'], 'permissions-policy': ['camera=()'],
  'set-cookie': ['sid=secretvalue; Path=/; Secure; HttpOnly; SameSite=Lax'],
};
const run = (headers = {}, body = '', rest = {}) => Object.fromEntries(evaluate({ page: { headers, body }, httpsOk: true, httpToHttps: true, ...rest }).map(c => [c.id, c]));

test('a well set up site passes everything and a bare one does not', () => {
  assert.deepEqual(Object.values(run(good, '<p>')).filter(c => c.status !== 'pass'), []);
  const bare = run();
  assert.deepEqual(['hsts', 'csp', 'frame', 'nosniff'].map(i => bare[i].status), ['fail', 'fail', 'fail', 'fail']);
  assert.deepEqual([bare.referrer.status, bare.permissions.status, bare.cookies.status, bare.https.status], ['warn', 'warn', 'pass', 'pass']);
  assert.equal(run({}, '', { httpToHttps: false }).https.status, 'fail');
  assert.equal(run(good, '', { httpsOk: false }).hsts.status, 'fail');
});

test('header values are judged, not just found', () => {
  const csp = v => run({ 'content-security-policy': [v] });
  assert.equal(csp("script-src 'self' 'unsafe-inline'").csp.status, 'warn');
  assert.equal(csp("script-src 'nonce-abc' 'unsafe-inline' 'strict-dynamic' https:").csp.status, 'pass');
  assert.equal(csp('script-src https:').csp.status, 'warn');
  assert.equal(csp("script-src 'none'").csp.status, 'pass');
  assert.equal(csp('upgrade-insecure-requests').csp.status, 'warn');
  assert.equal(csp('frame-ancestors *').frame.status, 'fail');
  assert.equal(run({ 'content-security-policy-report-only': ["default-src 'self'"] }).csp.status, 'warn');
  const meta = run({}, `<meta http-equiv="Content-Security-Policy" content="script-src 'self'; frame-ancestors 'none'">`);
  assert.deepEqual([meta.csp.status, meta.frame.status], ['pass', 'fail']);
  assert.equal(run({ 'x-frame-options': ['ALLOW-FROM https://a.com'] }).frame.status, 'fail');
  assert.equal(run({ 'x-frame-options': ['SAMEORIGIN'] }).frame.status, 'pass');
  assert.equal(run({ 'strict-transport-security': ['max-age=0'] }).hsts.status, 'fail');
  assert.equal(run({ 'strict-transport-security': ['max-age=86400'] }).hsts.status, 'warn');
  assert.equal(run({ 'referrer-policy': ['no-referrer, unsafe-url'] }).referrer.status, 'fail');
  assert.equal(run({ server: ['nginx/1.18.0'] }).version.status, 'warn');
  assert.equal(run({ server: ['cloudflare'] }).version.status, 'pass');
  assert.equal(run({}, '<script async src="http://a.com/x.js"></script><a href="http://b.com">b</a><link rel="canonical" href="http://c.com">').mixed.status, 'fail');
  assert.equal(run({}, '<a href="http://b.com">b</a><link rel="canonical" href="http://c.com">').mixed.status, 'pass');
});

test('cookie values are never shown', () => {
  const c = run({ 'set-cookie': ['sid=topsecret; HttpOnly', 'theme=dark; Secure; SameSite=Lax'] }).cookies;
  assert.equal(c.status, 'fail');
  assert.equal(c.seen, 'sid: no Secure, no SameSite\ntheme: no HttpOnly');
});

test('checkSite puts it together, and does not judge an error page', async t => {
  const w = await web(t, (req, res, scheme) => {
    if (req.headers.host === 'shut.example.com') { res.writeHead(403); return res.end(); }
    if (scheme === 'http' && req.headers.host !== 'open.example.com') return redirect(res, `https://${req.headers.host}/`);
    res.writeHead(200, { 'content-type': 'text/html', 'x-vercel-id': 'x', 'x-content-type-options': 'nosniff' }); res.end('<p>');
  });
  const r = await checkSite('example.com', w);
  assert.equal(r.hostedOn, 'vercel');
  assert.equal(r.checks[0].status, 'pass');
  assert.equal(r.pass + r.warn + r.fail, r.checks.length);
  assert.equal((await checkSite('open.example.com', w)).checks[0].status, 'fail');
  await assert.rejects(checkSite('shut.example.com', w), code('status'));
});

test('the limiter counts per key and starts again', () => {
  let now = 0;
  const allow = limiter({ max: 2, windowMs: 10, maxKeys: 2, now: () => now });
  assert.deepEqual([allow('a'), allow('a'), allow('a'), allow('b'), allow('c')], [true, true, false, true, false]);
  now = 10;
  assert.equal(allow('a'), true);
});
