// The Google tag and the cookie banner, put in the <head> of every page by build/google-tag.mjs.
// Google sets cookies, so in Europe and the UK nothing is loaded from Google until the visitor says yes.
// Elsewhere it loads right away. Everyone can change their mind with "Cookie settings" at the bottom of a page.
// Where someone is comes from their browser's time zone. Unknown or hidden (UTC) counts as Europe.
(function () {
  var KEY = 'lm-cookies', loaded = false, box = null;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function mustAsk() {
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    return !tz || /^(Europe\/|Etc\/|UTC|GMT|WET|CET|MET|EET|GB|Eire|Portugal|Poland|Iceland|Arctic\/|Atlantic\/(Azores|Canary|Faroe|Faeroe|Madeira|Reykjavik|Jan_Mayen)|Asia\/(Nicosia|Famagusta)|Africa\/Ceuta|America\/(Cayenne|Guadeloupe|Martinique|Marigot|Miquelon|St_Barthelemy)|Indian\/(Reunion|Mayotte))/.test(tz);
  }
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  function load() {
    if (loaded) return;
    loaded = true;
    // livemap.in/hi is the link in personal messages. Remembered here so signed-up.html can count a sign-up that came from it.
    if (location.pathname === '/hi') try { localStorage.setItem('lm-from', JSON.stringify({ link: 'hi', at: Date.now() })); } catch (e) {}
    window.gtag('js', new Date());
    var s = document.createElement('script');
    s.async = true; s.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-5LN5WVMG';
    document.head.appendChild(s);
  }
  function forget() {
    try { localStorage.removeItem('lm-from'); } catch (e) {}
    document.cookie.split('; ').forEach(function (c) {
      var name = c.split('=')[0];
      if (!/^_g(a|id|at|cl)/.test(name)) return;
      ['', '; domain=.' + location.hostname, '; domain=.' + location.hostname.replace(/^www\./, '')].forEach(function (d) {
        document.cookie = name + '=; path=/; max-age=0' + d;
      });
    });
  }
  function choose(yes) {
    save(yes ? 'yes' : 'no');
    if (box) { box.remove(); box = null; }
    if (yes) load();
    else { forget(); if (loaded) location.reload(); }
  }
  function ask(focus) {
    if (!box) {
      box = document.createElement('section');
      box.id = 'cookie-box';
      box.setAttribute('aria-label', 'Cookies');
      box.innerHTML = '<style>'
        + '#cookie-box{position:fixed;z-index:60;left:16px;right:16px;bottom:16px;max-width:440px;margin:0 auto 0 0;padding:20px;border-radius:20px;background:#fff;color:#0f1115;border:1px solid rgba(17,20,28,.1);box-shadow:0 18px 60px rgba(17,24,39,.2);font:400 15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;text-align:left}'
        + '#cookie-box p{margin:0;color:#4c515b;font-size:15px}#cookie-box b{display:block;color:#0f1115;font-weight:600;margin-bottom:4px}#cookie-box a{color:inherit;text-decoration:underline;text-underline-offset:3px}'
        + '#cookie-box div{display:flex;gap:8px;margin-top:16px}#cookie-box button{flex:1;border:0;border-radius:999px;padding:12px 18px;font:500 15px Inter,system-ui,sans-serif;cursor:pointer;background:#0f1115;color:#fff}'
        + '#cookie-box button:focus-visible{outline:2px solid #0a7cff;outline-offset:3px}'
        + '#cookie-box.dark{background:#161a24;color:#f2f3f7;border-color:rgba(255,255,255,.12)}#cookie-box.dark p{color:#b4b9c4}#cookie-box.dark b{color:#f2f3f7}#cookie-box.dark button{background:#f2f3f7;color:#0b0d13}'
        + '</style><p><b>Can we count your visit?</b>Google Analytics uses cookies to show us which pages and posts bring people here. <a href="/docs/privacy#cookies-on-this-site">What it collects</a></p>'
        + '<div><button type="button" data-cookies="no">No thanks</button><button type="button" data-cookies="yes">Allow</button></div>';
      var theme = document.documentElement.dataset.theme;
      if (theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches) box.className = 'dark';
      box.addEventListener('click', function (e) {
        var v = e.target.getAttribute && e.target.getAttribute('data-cookies');
        if (v) choose(v === 'yes');
      });
      document.body.appendChild(box);
    }
    if (focus) box.querySelector('button').focus();
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="#cookie-settings"]');
    if (a) { e.preventDefault(); ask(true); }
  });
  var v = saved();
  if (v === 'yes' || (v !== 'no' && !mustAsk())) load();
  // Inside a frame (signed-up.html in the web app) there is nobody to ask.
  else if (v !== 'no' && window.self === window.top) {
    if (document.body) ask(false); else document.addEventListener('DOMContentLoaded', function () { ask(false); });
  }
})();
