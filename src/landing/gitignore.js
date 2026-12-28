// The rules behind livemap.in/gitignore-generator: what each choice ignores, how a repository is recognised,
// and which committed files the new rules match. No page code here, so build/landing.test.mjs can run it in Node.
(function (root) {
  // id, label, group, patterns. Kept short on purpose: only what the tool really writes.
  // Never add a name people use for their own source folders (lib, bin, data, public).
  var STACKS = [
    ['node', 'Node.js', 'Languages', ['node_modules/', 'dist/', 'build/', 'coverage/', '*.log', '.npm/', '.eslintcache', '*.tsbuildinfo', '.pnp.*', '.yarn/*', '!.yarn/patches', '!.yarn/plugins', '!.yarn/releases', '!.yarn/sdks', '!.yarn/versions']],
    ['python', 'Python', 'Languages', ['__pycache__/', '*.py[cod]', '.venv/', 'venv/', '*.egg-info/', 'dist/', 'build/', '.pytest_cache/', '.mypy_cache/', '.ruff_cache/', '.coverage', 'htmlcov/', '.tox/', '.ipynb_checkpoints/']],
    ['java', 'Java', 'Languages', ['*.class', 'target/', '.gradle/', 'build/', '!gradle/wrapper/gradle-wrapper.jar', 'hs_err_pid*']],
    ['go', 'Go', 'Languages', ['*.exe', '*.test', '*.out', 'go.work', 'go.work.sum']],
    ['rust', 'Rust', 'Languages', ['target/', '**/*.rs.bk', '*.pdb']],
    ['php', 'PHP', 'Languages', ['/vendor/', '.phpunit.cache/', '.phpunit.result.cache', '.php-cs-fixer.cache']],
    ['ruby', 'Ruby', 'Languages', ['.bundle/', '/vendor/bundle/', '*.gem', '/log/*', '/tmp/*', '!/log/.keep', '!/tmp/.keep', '/config/master.key']],
    ['dotnet', 'C# and .NET', 'Languages', ['**/[Bb]in/[Dd]ebug/', '**/[Bb]in/[Rr]elease/', '[Oo]bj/', '.vs/', '*.user', '*.suo', 'TestResults/']],
    ['cpp', 'C and C++', 'Languages', ['*.o', '*.obj', '*.so', '*.dylib', '*.dll', '*.a', '*.exe', '*.out', 'build/', 'CMakeFiles/', 'CMakeCache.txt', 'cmake_install.cmake']],

    ['nextjs', 'Next.js', 'Frameworks', ['node_modules/', '.next/', '/out/', 'build/', 'coverage/', '*.log', '*.tsbuildinfo', 'next-env.d.ts']],
    ['vite', 'React or Vue with Vite', 'Frameworks', ['node_modules/', 'dist/', 'dist-ssr/', '*.local', '*.log', '*.tsbuildinfo', 'vite.config.*.timestamp-*']],
    ['nuxt', 'Nuxt', 'Frameworks', ['node_modules/', '.nuxt/', '.output/', '.data/', '.nitro/', '.cache/', 'dist/', '*.log']],
    ['svelte', 'SvelteKit', 'Frameworks', ['node_modules/', '.svelte-kit/', '.output/', '/build/', 'vite.config.*.timestamp-*']],
    ['astro', 'Astro', 'Frameworks', ['node_modules/', 'dist/', '.astro/', '*.log']],
    ['angular', 'Angular', 'Frameworks', ['node_modules/', '/dist/', '/tmp/', '/out-tsc/', '.angular/cache/', '/coverage/', '*.log']],
    ['django', 'Django', 'Frameworks', ['__pycache__/', '*.py[cod]', '.venv/', 'venv/', 'db.sqlite3', 'db.sqlite3-journal', 'local_settings.py', '/media/', '/staticfiles/', '*.log']],
    ['laravel', 'Laravel', 'Frameworks', ['/vendor/', 'node_modules/', '/public/build/', '/public/hot', '/public/storage', '/storage/*.key', '/storage/pail/', '.phpunit.cache/', '/auth.json', '*.log']],

    ['expo', 'React Native and Expo', 'Mobile and games', ['node_modules/', '.expo/', 'dist/', 'web-build/', 'expo-env.d.ts', '.kotlin/', '*.jks', '*.p8', '*.p12', '*.mobileprovision', '.metro-health-check*', '*.log']],
    ['flutter', 'Flutter', 'Mobile and games', ['.dart_tool/', '.flutter-plugins-dependencies', '.pub-cache/', '.pub/', '/build/', '/coverage/', 'app.*.symbols', 'app.*.map.json', '**/android/key.properties', '**/android/local.properties', '**/ios/Pods/']],
    ['android', 'Android', 'Mobile and games', ['.gradle/', 'build/', 'local.properties', '.cxx/', '.externalNativeBuild/', 'captures/', '*.apk', '*.aab', '*.jks', '*.keystore', '.kotlin/']],
    ['ios', 'iOS and Swift', 'Mobile and games', ['xcuserdata/', '*.xcuserstate', 'DerivedData/', '.build/', '.swiftpm/', 'Pods/', '*.ipa', '*.dSYM.zip', '*.dSYM']],
    ['unity', 'Unity', 'Mobile and games', ['/[Ll]ibrary/', '/[Tt]emp/', '/[Oo]bj/', '/[Bb]uild/', '/[Bb]uilds/', '/[Ll]ogs/', '/[Uu]ser[Ss]ettings/', '*.csproj', '*.sln', '*.pidb', '*.apk', '*.aab', '*.unitypackage']],

    ['vercel', 'Vercel', 'Services', ['.vercel']],
    ['supabase', 'Supabase', 'Services', ['supabase/.branches/', 'supabase/.temp/']],
    ['firebase', 'Firebase', 'Services', ['.firebase/', 'firebase-debug.log*', 'firestore-debug.log*', '.runtimeconfig.json']],
    ['cloudflare', 'Cloudflare', 'Services', ['.wrangler/', '.dev.vars*', '!.dev.vars.example']],
    ['netlify', 'Netlify', 'Services', ['.netlify/']],
    ['terraform', 'Terraform', 'Services', ['.terraform/', '*.tfstate', '*.tfstate.*', 'crash.log', '*.tfvars', '*.tfvars.json', '!example.tfvars']],
    ['playwright', 'Playwright', 'Services', ['test-results/', 'playwright-report/', 'blob-report/', 'playwright/.cache/', 'playwright/.auth/']],

    ['claude', 'Claude Code', 'AI tools and editors', ['.claude/settings.local.json', '.claude/worktrees/', '.claude/agent-memory-local/', 'CLAUDE.local.md']],
    ['aider', 'Aider', 'AI tools and editors', ['.aider*', '!.aider.conf.yml', '!.aiderignore']],
    ['vscode', 'VS Code and Cursor', 'AI tools and editors', ['.vscode/*', '!.vscode/settings.json', '!.vscode/extensions.json', '!.vscode/launch.json', '!.vscode/tasks.json', '*.code-workspace']],
    ['jetbrains', 'JetBrains', 'AI tools and editors', ['.idea/', '*.iml']],

    ['macos', 'macOS', 'Your computer', ['.DS_Store', '._*']],
    ['windows', 'Windows', 'Your computer', ['Thumbs.db', 'Desktop.ini', '$RECYCLE.BIN/']],
    ['linux', 'Linux', 'Your computer', ['*~', '.directory', '.Trash-*']],

    // Last, so that nothing after it can hide .env.example again.
    ['secrets', 'Passwords and keys', 'Always a good idea', ['.env', '.env.*', '!.env.example', '!.env.sample', '!.env.template', '*.pem', '*.key', '*.pfx', '*.p12', '*service-account*.json', '*-firebase-adminsdk-*.json']]
  ].map(function (s) { return { id: s[0], label: s[1], group: s[2], patterns: s[3] }; });
  var IDS = STACKS.map(function (s) { return s.id; });

  // Build output: some projects keep real files in folders with these names, so these lines go if they would hide any.
  var OUTPUT = /^\/?(dist|build|out|target|coverage|captures|tmp|media|staticfiles|vendor|\[Oo\]bj|\[Bb\]uilds?|\[Ll\]ogs|\[Tt\]emp|\[Ll\]ibrary|log\/\*|tmp\/\*|web-build|\.data|\.cache)\/?$/;
  // Settings that some teams commit deliberately.
  var CHOICE = /^(\*\.tfvars(\.json)?|\*\.local|\*\.code-workspace|\*\.(csproj|sln|a|so|dll|dylib|exe|out|o|obj|test|pdb|apk|aab|key|log|gem|user|suo|jks|keystore|unitypackage)|go\.work(\.sum)?|next-env\.d\.ts|\.idea\/|\.swiftpm\/|Pods\/|\*\*\/ios\/Pods\/|\.yarn\/\*|db\.sqlite3)$/;

  // One pattern as git reads it: { not, dirOnly, re }.
  function compile(line) {
    var p = line, not = false;
    if (p[0] === '!') { not = true; p = p.slice(1); }
    if (p[0] === '\\') p = p.slice(1);
    var dirOnly = /\/$/.test(p); if (dirOnly) p = p.replace(/\/+$/, '');
    var anchored = p.indexOf('/') >= 0; if (p[0] === '/') p = p.slice(1);
    var re = '';
    for (var i = 0; i < p.length; i++) {
      var c = p[i];
      if (c === '*' && p[i + 1] === '*') {
        if (p[i + 2] === '/' && (i === 0 || p[i - 1] === '/')) { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i++; while (p[i + 1] === '*') i++; }
      } else if (c === '*') re += '[^/]*';
      else if (c === '?') re += '[^/]';
      else if (c === '[' && p.indexOf(']', i + 2) > 0) { var e = p.indexOf(']', i + 2); re += '[' + p.slice(i + 1, e).replace(/^!/, '^').replace(/\\/g, '\\\\') + ']'; i = e; }
      else if (c === '\\' && i + 1 < p.length) re += p[++i].replace(/[^\w]/g, '\\$&');
      else re += c.replace(/[^\w]/g, '\\$&');
    }
    try { return { not: not, dirOnly: dirOnly, re: new RegExp('^' + (anchored ? '' : '(?:.*/)?') + re + '$') }; } catch (x) { return null; }
  }
  function rules(text) {
    return text.split(/\r?\n/).map(function (l) { return l.replace(/([^\\])\s+$/, '$1'); }).filter(function (l) { return l.trim() && l[0] !== '#'; }).map(compile).filter(Boolean);
  }
  // Would git ignore this file? As in git, a file inside an ignored folder cannot be brought back.
  function ignored(rs, file) {
    var parts = file.split('/');
    for (var n = 1; n <= parts.length; n++) {
      var at = parts.slice(0, n).join('/'), dir = n < parts.length, hit = false;
      for (var i = rs.length - 1; i >= 0; i--) if ((dir || !rs[i].dirOnly) && rs[i].re.test(at)) { hit = !rs[i].not; break; }
      if (hit) return true;
    }
    return false;
  }

  // Which choices fit a repository, from its file names and its package.json.
  function detect(files, pkg) {
    var deps = {}; ['dependencies', 'devDependencies'].forEach(function (k) { for (var d in (pkg && pkg[k]) || {}) deps[d] = 1; });
    var own = files.filter(function (f) { return !/(^|\/)(node_modules|vendor|Pods|\.venv|venv|tests?|__tests__|fixtures?|testdata|examples?|samples?|bench(marks)?|templates?)\//i.test(f); });
    function has(re) { return own.some(function (f) { return re.test(f); }); }
    var on = {
      nextjs: deps.next || has(/(^|\/)next\.config\.\w+$/), nuxt: deps.nuxt || has(/(^|\/)nuxt\.config\.\w+$/), svelte: deps['@sveltejs/kit'] || has(/(^|\/)svelte\.config\.\w+$/),
      astro: deps.astro || has(/(^|\/)astro\.config\.\w+$/), angular: has(/(^|\/)angular\.json$/), expo: deps.expo || deps['react-native'],
      django: has(/(^|\/)manage\.py$/), laravel: has(/^artisan$/), python: has(/\.(py|ipynb)$|(^|\/)(requirements\.txt|pyproject\.toml)$/),
      java: has(/(^|\/)pom\.xml$|\.java$/), go: has(/(^|\/)go\.mod$/), rust: has(/(^|\/)Cargo\.toml$/), php: has(/(^|\/)composer\.json$/), ruby: has(/(^|\/)Gemfile$/),
      dotnet: has(/\.(csproj|fsproj)$/), cpp: has(/(^|\/)CMakeLists\.txt$|\.(cpp|cc|cxx)$/), flutter: has(/(^|\/)pubspec\.yaml$/), android: has(/(^|\/)AndroidManifest\.xml$/),
      ios: has(/\.xcodeproj\/|\.swift$/), unity: has(/(^|\/)ProjectSettings\/ProjectVersion\.txt$/), vercel: deps.next || has(/^vercel\.json$/), supabase: deps['@supabase/supabase-js'] || has(/(^|\/)supabase\/config\.toml$/),
      firebase: deps.firebase || deps['firebase-admin'] || has(/(^|\/)firebase\.json$/), cloudflare: has(/(^|\/)wrangler\.(toml|jsonc?)$/), netlify: has(/(^|\/)netlify\.toml$/),
      terraform: has(/\.tf$/), playwright: deps['@playwright/test'] || has(/(^|\/)playwright\.config\.\w+$/), claude: has(/(^|\/)CLAUDE(\.local)?\.md$|^\.claude\//), aider: has(/^\.aider/),
      vscode: has(/^\.(vscode|cursor)\/|^\.cursorrules$/), jetbrains: has(/^\.idea\//)
    };
    on.vite = !on.svelte && !on.astro && !on.nuxt && (deps.vite || has(/(^|\/)vite\.config\.\w+$/));
    if (on.django) on.python = false;
    if (on.laravel) on.php = false;
    if (on.unity) on.dotnet = false;
    if (on.expo || on.flutter) { on.java = false; on.android = false; on.ios = false; on.cpp = false; }
    if (on.android) on.java = false;
    on.node = has(/(^|\/)package\.json$/) && !['nextjs', 'vite', 'nuxt', 'svelte', 'astro', 'angular', 'expo', 'laravel'].some(function (k) { return on[k]; });
    on.macos = on.windows = on.secrets = true;
    return IDS.filter(function (id) { return on[id]; });
  }

  // dist, dist/ and /dist/ say the same thing for a line that comes later.
  function key(p) { return p.trim().replace(/\/$/, ''); }
  function known(seen, p) { return seen[key(p)] || seen[key(p).replace(/^\//, '')]; }

  // The file. opts.files: the repository's committed files. opts.existing: its .gitignore, kept as it is, below the new lines so that it still has the last word.
  function build(ids, opts) {
    opts = opts || {};
    var seen = {}, left = [], out = [], count = 0;
    (opts.existing || '').split(/\r?\n/).forEach(function (l) { if (l.trim() && l[0] !== '#') seen[key(l)] = 1; });
    STACKS.forEach(function (s) {
      if (ids.indexOf(s.id) < 0) return;
      var lines = s.patterns.filter(function (p) {
        if (known(seen, p)) return false;
        seen[key(p)] = 1;
        if (opts.files && (OUTPUT.test(p) || CHOICE.test(p))) {
          var r = rules(p), n = opts.files.filter(function (f) { return ignored(r, f); }).length;
          if (n) { left.push({ pattern: p, files: n }); return false; }
        }
        return true;
      });
      // An exception is no use without the line it is an exception to.
      if (!lines.some(function (p) { return p[0] !== '!'; })) return;
      count += lines.length;
      out.push('# ' + s.label + '\n' + lines.join('\n'));
    });
    var text = out.length ? '# Made with https://www.livemap.in/gitignore-generator\n\n' + out.join('\n\n') + '\n' : '';
    var old = (opts.existing || '').replace(/^# Made with https:\/\/www\.livemap\.in\/gitignore-generator\s*/, '').replace(/\s+$/, '');
    if (old) text = text ? text + '\n# Your .gitignore, as it was\n' + old + '\n' : old + '\n';
    return { text: text, count: count, left: left };
  }

  // Committed files that the finished .gitignore matches: git keeps tracking those until they are removed.
  var SECRET = /(^|\/)(\.env(\.[^/]*)?|\.dev\.vars[^/]*|[^/]*\.(pem|key|pfx|p12|p8|jks|keystore|tfstate|tfvars)|[^/]*service-account[^/]*\.json|[^/]*-firebase-adminsdk-[^/]*\.json|master\.key|auth\.json|key\.properties)$/;
  function committed(text, files) {
    var rs = rules(text), hit = files.filter(function (f) { return ignored(rs, f); });
    var folders = {}, rest = [];
    hit.forEach(function (f) {
      var m = /^(.*?(?:^|\/)(?:node_modules|__pycache__|\.venv|venv|\.next|\.nuxt|\.gradle|\.vs|\.idea|dist|build|target|DerivedData|Pods))\//.exec(f);
      if (m && !SECRET.test(f)) folders[m[1]] = 1; else rest.push(f);
    });
    return { secrets: rest.filter(function (f) { return SECRET.test(f); }), other: Object.keys(folders).map(function (f) { return f + '/'; }).concat(rest.filter(function (f) { return !SECRET.test(f); })), total: hit.length };
  }

  // Safe to paste into a shell, whatever the file is called.
  function quote(f) { return /^[\w./@+-]+$/.test(f) && f[0] !== '-' ? f : "'" + f.replace(/'/g, "'\\''") + "'"; }
  function untrack(paths) { return 'git rm -r --cached -- ' + paths.map(function (p) { return quote(p.replace(/\/$/, '')); }).join(' '); }

  // "owner/name" from an address or a short name. Null if it is neither.
  function repo(typed) {
    var m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)?([a-z\d](?:[a-z\d-]{0,38}))\/([\w.-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/i.exec((typed || '').trim());
    return m && !/^\.+$/.test(m[2]) ? { owner: m[1], name: m[2] } : null;
  }

  var api = { STACKS: STACKS, build: build, detect: detect, committed: committed, untrack: untrack, repo: repo, rules: rules, ignored: ignored };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Gitignore = api;
})(this);
