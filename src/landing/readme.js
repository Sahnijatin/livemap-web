// The writer behind livemap.in/readme-generator: a README.md for a project or a GitHub profile, filled in by hand or from a public repository.
// No page code here, so build/landing.test.mjs can run it in Node.
(function (root) {
  function list(text) { return (text || '').split(/\n/).map(function (l) { return l.replace(/^\s*[-*•]\s+/, '').trim(); }).filter(Boolean); }
  function words(text) { return (text || '').split(/[,\n]/).map(function (w) { return w.trim(); }).filter(Boolean); }
  function one(text) { return (text || '').replace(/\s+/g, ' ').trim(); }
  function link(u) { u = one(u); if (!u) return ''; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; return /^https?:\/\/[^\s<>()"]+\.[^\s<>()"]+$/i.test(u) ? u : ''; }
  function bare(u) { return u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''); }
  function code(lines) { return '```bash\n' + lines.join('\n') + '\n```'; }

  // d: name, what, live, shot, features, needs, clone, install, env, run, built, license
  function project(d) {
    var out = ['# ' + (one(d.name) || 'My project')], live = link(d.live), shot = link(d.shot);
    if (one(d.what)) out.push(one(d.what));
    if (live) out.push('**[Open it live](' + live + ')**');
    if (shot) out.push('![Screenshot of ' + (one(d.name) || 'the app').replace(/[[\]]/g, '') + '](' + shot + ')');
    var f = list(d.features); if (f.length) out.push('## What it does', f.map(function (x) { return '- ' + x; }).join('\n'));

    var needs = words(d.needs), clone = one(d.clone), install = list(d.install), run = list(d.run), env = names(d.env), step = [];
    var folder = clone.replace(/\.git$/, '').split('/').pop();
    if (clone || install.length) step.push(['Get the code' + (install.length ? ' and install it' : ''), code((clone ? ['git clone ' + clone, 'cd ' + folder] : []).concat(install))]);
    if (env.length) step.push(['Add your settings', 'Create a file called `' + (one(d.envFile) || '.env') + '` with your own values. Never commit it.\n\n```bash\n' + env.map(function (e) { return e + '='; }).join('\n') + '\n```']);
    if (run.length) step.push(['Start it', code(run)]);
    if (step.length) {
      out.push('## Run it on your computer');
      if (needs.length) out.push('You need ' + needs.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.');
      step.forEach(function (s, i) { out.push('### ' + (step.length > 1 ? i + 1 + '. ' : '') + s[0], s[1]); });
    }
    var b = words(d.built); if (b.length) out.push('## Built with', b.map(function (x) { return '- ' + x; }).join('\n'));
    if (one(d.license)) out.push('## License', one(d.license));
    return out.join('\n\n') + '\n';
  }
  // The names in a .env file. A value, or any line of a key that runs over several lines, must never come through.
  function names(text) {
    var seen = {}, open = '', pem = false;
    return (text || '').split(/\n/).map(function (l) {
      if (open) { if (l.indexOf(open) >= 0) open = ''; return; }
      if (pem) { if (/-----END /.test(l)) pem = false; return; }
      var m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]{0,63})\s*=\s*(.*)$/.exec(l) || /^\s*([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|[A-Z]{2,20})\s*$/.exec(l), v = m && m[2] || '';
      if (/^["'`]/.test(v) && v.indexOf(v[0], 1) < 0) open = v[0];
      else if (/-----BEGIN /.test(l) && !/-----END /.test(l)) pem = true;
      return m && m[1];
    }).filter(function (n) { return n && !seen[n] && (seen[n] = 1); });
  }

  // d: name, what, now, skills, projects (address, or "address: what it is"), site, linkedin, x, email
  function profile(d) {
    var out = ['# Hi, I’m ' + (one(d.name) || 'new here')];
    if (one(d.what)) out.push(one(d.what));
    var now = list(d.now); if (now.length) out.push(now.map(function (x) { return '- ' + x; }).join('\n'));
    var p = list(d.projects).map(function (l) {
      var m = /^(\S+?)(?::?\s+(.*))?$/.exec(l), u = m && link(m[1]);
      return u ? '- [' + bare(u).split('/').pop() + '](' + u + ')' + (m[2] ? ': ' + m[2] : '') : '- ' + l;
    });
    if (p.length) out.push('## Things I’ve made', p.join('\n'));
    var s = words(d.skills); if (s.length) out.push('## What I work with', s.join(' · '));
    var c = [], site = link(d.site), li = one(d.linkedin), x = one(d.x).replace(/^@/, ''), mail = one(d.email);
    if (site) c.push('[' + bare(site) + '](' + site + ')');
    if (li) { li = link(/linkedin\.com/i.test(li) ? li : 'https://www.linkedin.com/in/' + encodeURIComponent(li)); if (li) c.push('[LinkedIn](' + li + ')'); }
    if (x) { x = link(/(^|\/|\.)(x|twitter)\.com\//i.test(x) ? x : 'https://x.com/' + encodeURIComponent(x)); if (x) c.push('[X](' + x + ')'); }
    if (/^[^\s@<>()]+@[^\s@<>()]+$/.test(mail)) c.push('[' + mail + '](mailto:' + mail + ')');
    if (c.length) out.push('## Find me', c.join(' · '));
    return out.join('\n\n') + '\n';
  }

  // Tools worth naming, from package.json.
  var KNOWN = [['next', 'Next.js'], ['nuxt', 'Nuxt'], ['@sveltejs/kit', 'SvelteKit'], ['astro', 'Astro'], ['expo', 'Expo'], ['react-native', 'React Native'], ['@angular/core', 'Angular'], ['react', 'React'], ['vue', 'Vue'], ['svelte', 'Svelte'], ['vite', 'Vite'], ['typescript', 'TypeScript'], ['tailwindcss', 'Tailwind CSS'], ['express', 'Express'], ['fastify', 'Fastify'], ['hono', 'Hono'], ['@nestjs/core', 'NestJS'], ['@supabase/supabase-js', 'Supabase'], ['firebase', 'Firebase'], ['prisma', 'Prisma'], ['drizzle-orm', 'Drizzle'], ['mongoose', 'MongoDB'], ['pg', 'PostgreSQL'], ['stripe', 'Stripe'], ['razorpay', 'Razorpay'], ['@clerk/nextjs', 'Clerk'], ['next-auth', 'Auth.js'], ['ai', 'Vercel AI SDK'], ['@anthropic-ai/sdk', 'Claude API'], ['openai', 'OpenAI API'], ['three', 'Three.js'], ['electron', 'Electron'], ['playwright', 'Playwright'], ['@playwright/test', 'Playwright'], ['vitest', 'Vitest']];

  // r: GitHub's answer for the repository. files: its file names. pkg: its package.json. env: { file, text } of its example settings.
  function fromRepo(r, files, pkg, env) {
    pkg = pkg || {};
    function has(f) { return files.indexOf(f) >= 0; }
    var deps = Object.assign({}, pkg.dependencies, pkg.devDependencies), built = [], needs = [], install = [], run = [], s = pkg.scripts || {};
    KNOWN.forEach(function (k) { if (deps[k[0]] && built.indexOf(k[1]) < 0) built.push(k[1]); });
    if (has('package.json')) {
      var pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun' : 'npm';
      needs.push(pm === 'bun' ? 'Bun' : 'Node.js'); if (pm === 'pnpm' || pm === 'yarn') needs.push(pm);
      install.push(pm + ' install');
      var go = s.dev ? 'dev' : s.start ? 'start' : s.serve ? 'serve' : '';
      if (go) run.push(pm === 'npm' ? (go === 'start' ? 'npm start' : 'npm run ' + go) : pm === 'bun' ? 'bun run ' + go : pm + ' ' + go);
    }
    if (has('pyproject.toml') || has('requirements.txt')) {
      needs.push('Python');
      if (has('uv.lock')) { needs.push('uv'); install.push('uv sync'); } else if (has('poetry.lock')) { needs.push('Poetry'); install.push('poetry install'); } else install.push(has('requirements.txt') ? 'pip install -r requirements.txt' : 'pip install -e .');
      if (has('manage.py')) { built.push('Django'); run.push('python manage.py migrate', 'python manage.py runserver'); }
    }
    if (has('go.mod')) { needs.push('Go'); if (has('main.go')) run.push('go run .'); }
    if (has('Cargo.toml')) { needs.push('Rust'); if (has('src/main.rs')) run.push('cargo run'); }
    if (has('pubspec.yaml')) { needs.push('Flutter'); install.push('flutter pub get'); run.push('flutter run'); }
    if (has('Gemfile')) { needs.push('Ruby'); install.push('bundle install'); if (has('bin/rails')) { built.push('Ruby on Rails'); run.push('bin/rails server'); } }
    if (has('composer.json')) { needs.push('PHP', 'Composer'); install.push('composer install'); if (has('artisan')) { built.push('Laravel'); run.push('php artisan serve'); } }
    if (!built.length && r.language) built.push(r.language);
    var spdx = r.license && r.license.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '';
    return {
      name: title(r.name), what: r.description || pkg.description || '', live: r.homepage || '', features: '', shot: '', needs: needs.join(', '), clone: r.clone_url || '',
      install: install.join('\n'), run: run.join('\n'), env: env ? names(env.text).join('\n') : '', envFile: deps.next ? '.env.local' : '.env',
      built: built.join(', '), license: spdx
    };
  }
  function title(n) { return (n || '').replace(/[-_]+/g, ' ').trim().replace(/^./, function (c) { return c.toUpperCase(); }); }

  // u: GitHub's answer for the person. repos: their repositories.
  function fromUser(u, repos) {
    var own = repos.filter(function (r) { return !r.fork && !r.archived && r.name.toLowerCase() !== u.login.toLowerCase(); }).sort(function (a, b) { return b.stargazers_count - a.stargazers_count || (a.pushed_at < b.pushed_at ? 1 : -1); });
    var langs = []; own.forEach(function (r) { if (r.language && langs.indexOf(r.language) < 0) langs.push(r.language); });
    return { name: one(u.name) || u.login, what: one(u.bio), now: '', skills: langs.slice(0, 8).join(', '), projects: own.slice(0, 4).map(function (r) { return r.html_url + (r.description ? ' ' + one(r.description) : ''); }).join('\n'), site: u.blog || '', linkedin: '', x: u.twitter_username || '', email: '' };
  }
  // A user name from an address or a short name. Null if it is neither.
  function user(typed) { var m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?@?([a-z\d](?:[a-z\d-]{0,38}))\/?$/i.exec((typed || '').trim()); return m && m[1]; }

  // The Markdown this file writes, as a tree for the page to draw: [tag, children or text, attributes]. Nothing is ever put on the page as HTML.
  function inline(text) {
    var out = [], re = /!\[([^\]]*)\]\(([^)\s]+)\)|\*\*\[([^\]]+)\]\(([^)\s]+)\)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g, at = 0, m;
    function a(t, u) { return /^(https?:|mailto:)/i.test(u) ? ['a', t, { href: u }] : t; }
    while ((m = re.exec(text))) {
      if (m.index > at) out.push(text.slice(at, m.index));
      out.push(m[2] ? ['pic', m[1]] : m[4] ? ['strong', [a(m[3], m[4])]] : m[6] ? a(m[5], m[6]) : m[7] ? ['strong', m[7]] : ['code', m[8]]);
      at = re.lastIndex;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }
  function blocks(md) {
    var out = [], lines = md.split('\n'), i = 0;
    while (i < lines.length) {
      var l = lines[i], h = /^(#{1,3}) (.*)$/.exec(l), body;
      if (/^```/.test(l)) { body = []; i++; while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]); i++; out.push(['pre', body.join('\n')]); }
      else if (h) { out.push(['h' + h[1].length, inline(h[2])]); i++; }
      else if (/^- /.test(l)) { body = []; while (/^- /.test(lines[i] || '')) body.push(['li', inline(lines[i++].slice(2))]); out.push(['ul', body]); }
      else { if (l.trim()) out.push(['p', inline(l)]); i++; }
    }
    return out;
  }

  var api = { project: project, profile: profile, fromRepo: fromRepo, fromUser: fromUser, user: user, blocks: blocks, names: names };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Readme = api;
})(this);
