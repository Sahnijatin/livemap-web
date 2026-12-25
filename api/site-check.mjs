// POST /api/site-check {"url":"example.com"}: the website security check at /tools/security-headers-check.
// The address comes in the body, not in the web address, so it does not end up in the request logs. Nothing is stored or logged.
import { checkSite } from '../lib/site-check.mjs';
import { CheckError, readHost } from '../lib/safe-fetch.mjs';
import { limiter } from '../lib/limit.mjs';

// Held in this instance's memory only. The firewall rule in the README is what holds across instances.
const perVisitor = limiter({ max: 10, windowMs: 60_000 });
const perSite = limiter({ max: 6, windowMs: 60_000 });
const everyone = limiter({ max: 120, windowMs: 60_000 });

const answer = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
});
const busy = message => answer(429, { error: message }, { 'retry-after': '60' });

export async function POST(request) {
  // Only our own page may use this: browsers send Sec-Fetch-Site, and a page elsewhere cannot fake it.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return answer(403, { error: 'Use the page at www.livemap.in/tools/security-headers-check.' });
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return answer(415, { error: 'Send JSON.' });
  const ip = request.headers.get('x-real-ip') ?? 'unknown';
  if (!perVisitor(ip)) return busy('That is a lot of checks. Wait a minute, then try again.');
  try {
    const raw = await request.text();
    if (raw.length > 4096) throw new CheckError('invalid', 'That address is too long.');
    let url;
    try { url = JSON.parse(raw)?.url; } catch { throw new CheckError('invalid', 'Send the address as JSON.'); }
    const host = readHost(url);
    if (!perSite(host.replace(/^www\./, ''))) return busy('This website was just checked several times. Wait a minute, then try again.');
    if (!everyone('all')) return busy('A lot of people are checking right now. Wait a minute, then try again.');
    return answer(200, await checkSite(host));
  } catch (e) {
    if (e instanceof CheckError) return answer(422, { error: e.message, code: e.code });
    console.error('site-check failed', e?.name, e?.code ?? ''); // never the address
    return answer(500, { error: 'Something went wrong on our side. Try again in a minute.' });
  }
}
