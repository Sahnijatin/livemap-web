// Shared by the .gitignore and README makers: reading a public repository from GitHub in the visitor's browser, and copying, downloading and sending the file.
(function (root) {
  var API = 'https://api.github.com/', RAW = 'https://raw.githubusercontent.com/';
  function enc(p) { return p.split('/').map(encodeURIComponent).join('/'); }
  function fail(kind) { var e = new Error(kind); e.kind = kind; return e; }
  // No cookies and no address of this page: GitHub sees only what it is asked for.
  function api(p) {
    return fetch(API + p, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { accept: 'application/vnd.github+json' } }).then(function (r) {
      if (r.ok) return r.json();
      throw fail(r.status === 404 || r.status === 409 ? 'missing' : r.status === 403 || r.status === 429 ? 'limit' : 'down');
    }, function () { throw fail('down'); });
  }
  // A file's text, or null if there is none.
  function file(r, p) {
    return fetch(RAW + enc(r.owner + '/' + r.name + '/HEAD/' + p), { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (x) {
      if (x.ok) return x.text();
      if (x.status === 404) return null;
      throw fail('down');
    }, function () { throw fail('down'); });
  }
  function tree(r) {
    return api('repos/' + enc(r.owner + '/' + r.name) + '/git/trees/HEAD?recursive=1').then(function (t) {
      return { cut: !!t.truncated, files: t.tree.filter(function (f) { return f.type === 'blob'; }).map(function (f) { return f.path; }) };
    });
  }
  function json(text) { try { return JSON.parse(text); } catch (e) { return null; } }
  function why(e, what) {
    if (e.kind === 'missing') return 'GitHub has no public ' + what + ' by that name. If it’s private, fill it in below by hand.';
    if (e.kind === 'limit') return 'GitHub allows only so many lookups an hour from one connection, and yours has used them. Try again later, or fill it in below by hand.';
    return 'We couldn’t reach GitHub. Check your connection, or fill it in below by hand.';
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return Promise.reject();
  }
  function download(name, text) {
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    a.href = url; a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }
  // Counts what was clicked. Never the repository or the text.
  function count(name, data) { if (root.va) root.va('event', data ? { name: name, data: data } : { name: name }); }

  // The Copy, Download and, on phones, Send buttons. text() gives the file; done(what), if given, runs after any of them.
  function buttons(box, name, tool, text, done) {
    var c = box.querySelector('[data-do=copy]'), d = box.querySelector('[data-do=download]'), s = box.querySelector('[data-do=send]'), t;
    function flash(b, say) { var was = b.dataset.was || (b.dataset.was = b.textContent); b.textContent = say; clearTimeout(t); t = setTimeout(function () { b.textContent = was; }, 1800); }
    c.addEventListener('click', function () { copy(text()).then(function () { flash(c, 'Copied'); count(tool, { result: 'copied' }); if (done) done('copy'); }, function () { flash(c, 'Select and copy'); }); });
    d.addEventListener('click', function () { download(name, text()); count(tool, { result: 'downloaded' }); if (done) done('download'); });
    if (navigator.share && matchMedia('(pointer:coarse)').matches) {
      s.hidden = false; d.hidden = true;
      s.addEventListener('click', function () { navigator.share({ title: name, text: text() }).then(function () { count(tool, { result: 'sent' }); if (done) done('send'); }, function () {}); });
    }
  }

  root.Files = { api: api, file: file, tree: tree, json: json, why: why, buttons: buttons, count: count, enc: enc };
})(this);
