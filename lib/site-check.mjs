// The website security check: reads what a website sends to any visitor and says what is missing.
// It never sends anything but plain page requests (see safe-fetch.mjs), and it cannot see into the app's code.
import { CheckError, fetchFront, readHost } from './safe-fetch.mjs';

const DAY = 86400;
const first = (headers, name) => headers[name]?.[0]?.trim() ?? '';
const joined = (headers, name) => (headers[name] ?? []).join(', ').trim();
const short = (s, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Each policy (a site can send several, and all of them apply) as a map from directive to its values. */
export function parseCsp(values) {
  return values.flatMap(v => v.split(',')).map(policy => {
    const map = new Map();
    for (const part of policy.split(';')) {
      const [name, ...rest] = part.trim().split(/\s+/);
      if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), rest);
    }
    return map;
  }).filter(m => m.size);
}

// Does this policy stop a script that an attacker manages to put in the page?
function stopsScripts(policy) {
  const sources = policy.get('script-src') ?? policy.get('default-src');
  if (!sources) return false;
  const low = sources.map(s => s.toLowerCase());
  const strict = low.some(s => /^'(nonce-|sha(256|384|512)-)/.test(s));
  if (low.includes("'unsafe-inline'") && !strict) return false;
  if (low.includes("'strict-dynamic'") && strict) return true;
  return !low.some(s => ['*', 'http:', 'https:', 'data:'].includes(s));
}

const metaPolicies = html => [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0])
  .filter(t => /http-equiv\s*=\s*["']?content-security-policy["'\s>]/i.test(t))
  .map(t => /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(t)).filter(Boolean)
  .map(m => (m[1] ?? m[2]).replace(/&#39;|&#x27;|&apos;/gi, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'));

/**
 * The checks, from what the site answered. Each has a status:
 * pass, fail (worth fixing), warn (there, but weak, or a smaller matter).
 */
export function evaluate({ page, httpsOk, httpToHttps }) {
  const h = page.headers;
  const html = h['content-encoding'] && !/^identity$/i.test(first(h, 'content-encoding')) ? '' : page.body;
  const checks = [];
  const add = (id, name, status, says, seen = '') => checks.push({ id, name, status, says, seen: short(seen) });

  if (!httpsOk) add('https', 'Encrypted connection (HTTPS)', 'fail', 'The site did not answer over HTTPS, so anyone on the same network can read or change what your visitors see and type.');
  else if (httpToHttps === false) add('https', 'Encrypted connection (HTTPS)', 'fail', 'HTTPS works, but the http:// address does not send people to it. Someone who types your address without https can stay on the open version.');
  else add('https', 'Encrypted connection (HTTPS)', 'pass', httpToHttps ? 'HTTPS works, and the http:// address sends people to it.' : 'HTTPS works, and the open http:// address does not show the site.');

  const hsts = first(h, 'strict-transport-security');
  const age = Number(/max-age\s*=\s*"?(\d+)/i.exec(hsts)?.[1] ?? -1);
  if (!httpsOk) add('hsts', 'Strict-Transport-Security', 'fail', 'Browsers only accept this header over HTTPS. Turn on HTTPS first.');
  else if (!hsts || age <= 0) add('hsts', 'Strict-Transport-Security', 'fail', 'Browsers are not told to always use HTTPS, so a first visit on a bad network can be pushed to the open version.', hsts);
  else if (age < 180 * DAY) add('hsts', 'Strict-Transport-Security', 'warn', `Browsers remember to use HTTPS for only ${age >= DAY ? `${Math.floor(age / DAY)} days` : 'less than a day'}. Six months or more is usual.`, hsts);
  else add('hsts', 'Strict-Transport-Security', 'pass', 'Browsers are told to always use HTTPS on your site.', hsts);

  const header = parseCsp(h['content-security-policy'] ?? []);
  const meta = parseCsp(metaPolicies(html));
  const csp = [...header, ...meta];
  const seenCsp = joined(h, 'content-security-policy') || metaPolicies(html).join(', ');
  if (csp.some(stopsScripts)) add('csp', 'Content-Security-Policy', 'pass', 'Browsers are told which scripts may run, so a script someone sneaks into a page is much less likely to work.', seenCsp);
  else if (csp.length) add('csp', 'Content-Security-Policy', 'warn', 'There is a policy, but it does not stop a script that someone sneaks into a page. It allows inline scripts or scripts from anywhere, or does not mention scripts.', seenCsp);
  else if (h['content-security-policy-report-only']) add('csp', 'Content-Security-Policy', 'warn', 'The policy is in report-only mode: browsers note problems but block nothing.', joined(h, 'content-security-policy-report-only'));
  else add('csp', 'Content-Security-Policy', 'fail', 'Browsers will run any script that ends up in your page, including one an attacker puts in a comment or a profile name.');

  // Browsers ignore X-Frame-Options when the policy has frame-ancestors, and ignore frame-ancestors in a meta tag.
  const xfo = joined(h, 'x-frame-options');
  const ancestors = header.map(p => p.get('frame-ancestors')).filter(Boolean);
  if (ancestors.length) {
    const open = ancestors.every(a => a.some(s => ['*', 'http:', 'https:'].includes(s.toLowerCase())));
    add('frame', 'Protection from being framed', open ? 'fail' : 'pass', open ? 'Your policy lets any website show yours inside a frame and trick people into clicking your buttons.' : 'Only the websites you allow can show yours inside a frame.', `frame-ancestors ${ancestors.map(a => a.join(' ')).join(', ')}`);
  } else if (/^(deny|sameorigin)(\s*,\s*(deny|sameorigin))*$/i.test(xfo)) add('frame', 'Protection from being framed', 'pass', 'Other websites cannot show yours inside a frame.', `X-Frame-Options: ${xfo}`);
  else add('frame', 'Protection from being framed', 'fail', 'Any website can show yours inside an invisible frame and trick people into clicking your buttons. This is called clickjacking.', xfo && `X-Frame-Options: ${xfo}`);

  const nosniff = joined(h, 'x-content-type-options');
  add('nosniff', 'X-Content-Type-Options', /^nosniff\b/i.test(nosniff) ? 'pass' : 'fail', /^nosniff\b/i.test(nosniff) ? 'Browsers are told not to guess file types.' : 'Browsers may guess what a file is, so an uploaded file can end up being run as a script.', nosniff);

  // A list is allowed: browsers use the last value they know.
  const policies = ['no-referrer', 'no-referrer-when-downgrade', 'origin', 'origin-when-cross-origin', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin', 'unsafe-url'];
  const referrer = joined(h, 'referrer-policy');
  const inUse = referrer.toLowerCase().split(',').map(s => s.trim()).filter(s => policies.includes(s)).at(-1);
  if (!inUse) add('referrer', 'Referrer-Policy', 'warn', 'Not set. Today’s browsers have a safe default, so this is a small thing, but setting it covers the rest.', referrer);
  else if (['unsafe-url', 'no-referrer-when-downgrade'].includes(inUse)) add('referrer', 'Referrer-Policy', 'fail', 'Your full page addresses, including anything private in them, are sent to other websites people click through to.', referrer);
  else add('referrer', 'Referrer-Policy', 'pass', 'Other websites do not get the full address of the page people came from.', referrer);

  const permissions = joined(h, 'permissions-policy');
  add('permissions', 'Permissions-Policy', permissions ? 'pass' : 'warn', permissions ? 'You say which browser features, such as the camera, your pages may use.' : 'Not set. This one is optional: it lets you switch off features you do not use, such as the camera and location.', permissions);

  const cookies = (h['set-cookie'] ?? []).map(c => {
    const [pair, ...attributes] = c.split(';');
    const has = n => attributes.some(a => a.trim().toLowerCase().split('=')[0] === n);
    return { name: pair.split('=')[0].trim(), missing: [!has('secure') && 'Secure', !has('httponly') && 'HttpOnly', !has('samesite') && 'SameSite'].filter(Boolean) };
  });
  const weak = cookies.filter(c => c.missing.length);
  // Only names are shown, never values.
  const list = weak.slice(0, 5).map(c => `${short(c.name, 40)}: no ${c.missing.join(', no ')}`).join('\n') + (weak.length > 5 ? `\nand ${weak.length - 5} more` : '');
  if (!cookies.length) add('cookies', 'Cookies', 'pass', 'The front page sets no cookies. Cookies set after signing in are not checked here.');
  else if (!weak.length) add('cookies', 'Cookies', 'pass', 'Every cookie the front page sets has the safe settings.');
  else if (weak.some(c => c.missing.includes('Secure'))) add('cookies', 'Cookies', 'fail', 'Some cookies can be sent over an open connection. If one of them keeps people signed in, it can be stolen.', list);
  else add('cookies', 'Cookies', 'warn', 'Some cookies miss a safe setting. That matters if one of them keeps people signed in, and is often fine for others.', list);

  if (httpsOk && html) {
    const open = [...html.matchAll(/<(script|iframe|link)\b[^>]*?\s(?:src|href)\s*=\s*["']?http:\/\/[^"'\s>]+[^>]*>/gi)].filter(m => m[1].toLowerCase() !== 'link' || /\srel\s*=\s*["']?[^"'>]*stylesheet/i.test(m[0]));
    add('mixed', 'Files loaded over an open connection', open.length ? 'fail' : 'pass', open.length ? `The page asks for ${open.length === 1 ? 'a script, style or frame' : `${open.length} scripts, styles or frames`} over http://. Browsers block these, so part of the page may not work.` : 'The page’s scripts, styles and frames do not use open http:// addresses.');
  }

  const software = ['server', 'x-powered-by', 'x-aspnet-version', 'x-aspnetmvc-version', 'x-generator'].filter(n => /\d+\.\d+/.test(joined(h, n)));
  add('version', 'Software version shown', software.length ? 'warn' : 'pass', software.length ? 'Your site tells everyone which version of its software it runs, which helps an attacker look up known holes. Keeping it updated matters more than hiding it.' : 'Your site does not give away software version numbers.', software.map(n => `${n}: ${joined(h, n)}`).join('\n'));

  return checks;
}

function hostedOn(h) {
  if (h['x-vercel-id']) return 'vercel';
  if (h['x-nf-request-id'] || /netlify/i.test(first(h, 'server'))) return 'netlify';
  return null; // others are not told apart reliably
}

/** Checks a typed address. Throws CheckError, with a message for the visitor, when there is nothing to show. */
export async function checkSite(input, { timeout = 10000, ...options } = {}) {
  const host = readHost(input);
  const signal = AbortSignal.timeout(timeout);
  const [secure, open] = await Promise.allSettled([
    fetchFront(host, { ...options, signal }),
    fetchFront(host, { ...options, signal, protocol: 'http:' }),
  ]);
  if (secure.status === 'rejected') {
    const code = secure.reason?.code;
    if (code === 'certificate') throw new CheckError('certificate', 'The website’s security certificate is not valid, so browsers show visitors a warning. Fix that first, then check again.');
    if (code !== 'unreachable' || open.status === 'rejected') throw secure.reason;
  }
  const page = secure.status === 'fulfilled' ? secure.value : open.value;
  if (page.status < 200 || page.status > 299) {
    const wall = page.headers['cf-mitigated'] || page.headers['x-vercel-mitigated'] || [401, 403, 429].includes(page.status);
    throw new CheckError('status', wall
      ? `The website did not let our checker in (it answered ${page.status}), so we would only be checking its “keep out” page.`
      : `The website answered with an error (${page.status}), so there is no page to check.`);
  }
  // A page that ends up on http:// is not protected, even when https:// answered first.
  const httpsOk = page.url.startsWith('https:');
  const httpToHttps = open.status !== 'fulfilled' ? null
    : open.value.url.startsWith('https:') ? true : open.value.status < 400 ? false : null; // null: the open address shows no page
  const checks = evaluate({ page, httpsOk, httpToHttps });
  const count = s => checks.filter(c => c.status === s).length;
  return { host: new URL(page.url).hostname, asked: host, hostedOn: hostedOn(page.headers), pass: count('pass'), warn: count('warn'), fail: count('fail'), checks };
}
