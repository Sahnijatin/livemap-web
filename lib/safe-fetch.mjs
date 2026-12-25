// Fetches the front page of a website a stranger typed in, for the website security check.
// Two dangers are handled here:
// 1. Being pointed at private machines. Only domain names on ports 80 and 443 are allowed, every address the
//    name resolves to must be public, and the connection goes to the exact address that was checked, so the
//    name cannot change in between. Every redirect goes through the same checks.
// 2. Being used to send requests at someone else. Only "GET /" is ever sent to the site that was typed in.
//    A redirect's path is followed on the same site only; on another site just its front page is read.
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export const USER_AGENT = 'LiveMap-Website-Check/1.0 (+https://www.livemap.in/tools/security-headers-check)';
const MAX_REDIRECTS = 5;
const MAX_BODY = 512 * 1024;
const MAX_HEADERS = 64 * 1024;

export class CheckError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const blocked = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(address, prefix, 'ipv4');
// IPv6: only 2000::/3 is public, without the ranges in it that are special or that wrap an IPv4 address.
const publicV6 = new net.BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) blocked.addSubnet(address, prefix, 'ipv6');

export function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family === 6) return publicV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
  return false;
}

/** The host name in what someone typed: "example.com", "https://example.com/page" and so on. */
export function readHost(input) {
  const typed = String(input ?? '').trim();
  if (!typed) throw new CheckError('empty', 'Type your website address, for example example.com.');
  if (typed.length > 2000) throw new CheckError('invalid', 'That address is too long.');
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`); }
  catch { throw new CheckError('invalid', 'That does not look like a website address. Try something like example.com.'); }
  return checkUrl(url).hostname;
}

function checkUrl(url) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new CheckError('invalid', 'Only http and https addresses can be checked.');
  if (url.username || url.password) throw new CheckError('invalid', 'Leave out the user name and password.');
  if (url.port) throw new CheckError('port', 'Only the normal web ports can be checked, so leave out the port number.');
  const host = url.hostname.replace(/\.$/, '');
  if (host.startsWith('[') || net.isIP(host)) throw new CheckError('invalid', 'Type a domain name, not an IP address.');
  if (!host.includes('.') || host.length > 253 || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|onion|arpa)$/i.test(host)) {
    throw new CheckError('private', 'Only websites on the public internet can be checked.');
  }
  url.hostname = host;
  return url;
}

async function resolvePublic(host, resolve) {
  let found;
  try { found = await resolve(host); }
  catch { throw new CheckError('not_found', `We could not find ${host}. Check the spelling.`); }
  if (!found.length) throw new CheckError('not_found', `We could not find ${host}. Check the spelling.`);
  if (!found.every(a => isPublicAddress(a.address))) throw new CheckError('private', 'Only websites on the public internet can be checked.');
  return found.find(a => a.family === 4) ?? found[0];
}

const abortable = (promise, signal) => new Promise((ok, fail) => {
  const stop = () => fail(new CheckError('timeout', 'The website took too long to answer.'));
  if (signal.aborted) return stop();
  signal.addEventListener('abort', stop, { once: true });
  promise.then(ok, fail).finally(() => signal.removeEventListener('abort', stop));
});

const CERTIFICATE = /CERT|SELF_SIGNED|UNABLE_TO_(GET|VERIFY)|ALTNAME|HOSTNAME_MISMATCH/;

function get(url, address, { signal, wantBody, request }) {
  return new Promise((ok, fail) => {
    const secure = url.protocol === 'https:';
    const req = (request ?? (secure ? https : http).request)({
      protocol: url.protocol,
      host: url.hostname, // used for the Host header and the certificate; the connection uses the checked address below
      port: secure ? 443 : 80,
      path: url.pathname + url.search,
      method: 'GET',
      agent: false,
      signal,
      maxHeaderSize: MAX_HEADERS,
      lookup: (_host, options, done) => (options.all ? done(null, [address]) : done(null, address.address, address.family)),
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml', 'accept-encoding': 'identity' },
    });
    req.on('error', e => {
      if (signal.aborted) fail(new CheckError('timeout', 'The website took too long to answer.'));
      else if (CERTIFICATE.test(e.code ?? '')) fail(new CheckError('certificate', 'The website’s security certificate is not valid.'));
      else fail(new CheckError('unreachable', `${url.hostname} did not answer.`));
    });
    req.on('response', res => {
      const headers = {};
      for (let i = 0; i < res.rawHeaders.length; i += 2) (headers[res.rawHeaders[i].toLowerCase()] ??= []).push(res.rawHeaders[i + 1]);
      const answer = { url: url.href, status: res.statusCode, headers, body: '' };
      const type = headers['content-type']?.[0] ?? '';
      if (!wantBody || !/html/i.test(type)) { ok(answer); res.destroy(); return; }
      const parts = []; let size = 0;
      const finish = () => { answer.body = Buffer.concat(parts).subarray(0, MAX_BODY).toString('utf8'); ok(answer); };
      res.on('data', d => { parts.push(d); size += d.length; if (size >= MAX_BODY) { finish(); res.destroy(); } });
      res.on('end', finish);
      res.on('error', finish); // the headers are here already, so a page cut short is still useful
    });
    req.end();
  });
}

const sameSite = (a, b) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);

/** Fetches http(s)://host/ and follows redirects. Returns the last answer, with `hops`: every address on the way. */
export async function fetchFront(host, { protocol = 'https:', signal, wantBody = true, resolve = h => dns.lookup(h, { all: true }), request } = {}) {
  let url = checkUrl(new URL(`${protocol}//${host}/`));
  const hops = [];
  for (let n = 0; n <= MAX_REDIRECTS; n++) {
    const address = await abortable(resolvePublic(url.hostname, resolve), signal);
    const res = await get(url, address, { signal, wantBody, request });
    hops.push({ protocol: url.protocol, host: url.hostname, status: res.status });
    const to = res.headers.location?.[0];
    if (res.status < 300 || res.status > 399 || !to) return { ...res, hops };
    let next;
    try { next = checkUrl(new URL(to, url)); } catch (e) {
      throw e instanceof CheckError ? new CheckError('redirect', 'The website redirects to an address we do not check.') : new CheckError('redirect', 'The website redirects to an address that does not work.');
    }
    next.hash = '';
    if (!sameSite(next.hostname, url.hostname)) { next.pathname = '/'; next.search = ''; }
    url = next;
  }
  throw new CheckError('redirect', 'The website redirects too many times.');
}
