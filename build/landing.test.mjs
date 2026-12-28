// Tests for the free tools in src/landing. The ignore rules are checked against git itself.
// Usage: node --test build/landing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';

const load = f => { const module = { exports: {} }; vm.runInThisContext(`(function(module){${fs.readFileSync(new URL(`../src/landing/${f}`, import.meta.url), 'utf8')}\n})`)(module); return module.exports; };
const G = load('gitignore.js');
const all = G.STACKS.map(s => s.id);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitignore-'));
execFileSync('git', ['init', '-q', dir]);
test.after(() => fs.rmSync(dir, { recursive: true }));
const git = (text, files) => {
  fs.writeFileSync(path.join(dir, '.gitignore'), text);
  const r = spawnSync('git', ['-c', 'core.excludesFile=/dev/null', 'check-ignore', '--no-index', '--stdin', '-z'], { cwd: dir, input: files.join('\0') + '\0', encoding: 'utf8' });
  assert.ok(r.status === 0 || r.status === 1, r.stderr);
  return new Set(r.stdout.split('\0').filter(Boolean));
};

// Files people mean to commit. None of the choices, alone or together, may hide them.
const KEEP = ['README.md', 'LICENSE', '.gitignore', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'Cargo.toml', 'Cargo.lock', 'go.mod', 'go.sum', 'poetry.lock', 'uv.lock', 'composer.lock', 'Gemfile.lock', 'pubspec.lock',
  'src/index.ts', 'src/lib/utils.ts', 'lib/utils.ts', 'lib/main.dart', 'app/page.tsx', 'bin/cli.js', 'public/logo.png', 'data/cities.json', 'app/models/log.rb', 'src/env.ts', 'app/api/media/route.ts',
  '.env.example', '.env.sample', 'apps/web/.env.example', '.dev.vars.example', 'example.tfvars', '.terraform.lock.hcl', 'main.tf',
  'CLAUDE.md', 'AGENTS.md', '.claude/settings.json', '.claude/skills/deploy/SKILL.md', '.claude/agents/a.md', '.mcp.json', '.cursor/rules/style.mdc', '.aider.conf.yml', '.github/workflows/ci.yml', '.vscode/settings.json', '.vscode/extensions.json',
  'supabase/config.toml', 'supabase/migrations/1_init.sql', 'gradlew', 'gradle/wrapper/gradle-wrapper.jar', 'gradle/wrapper/gradle-wrapper.properties', 'Assets/Scenes/Main.unity', 'Assets/Scenes/Main.unity.meta', 'ProjectSettings/ProjectVersion.txt', 'App.xcodeproj/project.pbxproj', 'ios/Podfile', 'ios/Podfile.lock', 'vite.config.ts', 'vercel.json', 'log/.keep', '.yarn/releases/yarn-4.cjs'];
const DROP = ['.env', '.env.local', '.env.production', 'apps/web/.env', 'server.pem', 'my-service-account-1.json', 'app-firebase-adminsdk-x1.json', 'node_modules/a/index.js', 'apps/web/node_modules/a/b.js', '.next/cache/x', '.DS_Store', 'src/.DS_Store', 'app/__pycache__/a.cpython-313.pyc', '.venv/bin/python', '.claude/settings.local.json', '.claude/worktrees/x/a.ts', 'CLAUDE.local.md', 'terraform.tfstate', 'terraform.tfstate.backup', '.vercel/project.json', 'Library/x.asset', 'android/key.properties', 'android/local.properties', 'config/master.key'];

test('each choice, and all of them together, keep the files people commit', () => {
  for (const ids of [...all.map(i => [i]), all]) {
    const hidden = git(G.build(ids).text, KEEP);
    assert.deepEqual([...hidden], [], ids.length > 1 ? 'all together' : ids[0]);
  }
});
test('all together ignore what should not be committed', () => {
  const { text } = G.build(all), hidden = git(text, DROP);
  assert.deepEqual(DROP.filter(f => !hidden.has(f)), []);
});
test('the page reads the rules as git does', () => {
  const files = [...KEEP, ...DROP, 'dist/a.js', 'packages/x/dist/a.js', 'out/a', 'src/out/a', 'a/b/c.log', 'x.tfvars', '.vscode/a.json', '.yarn/cache/a.zip', 'a b/c d.txt', 'foo/bar/baz.txt', 'doc/a.txt', 'doc/x/a.txt', '#x', 'Bin/a.dll', 'obj/a'];
  const odd = ['doc/*.txt', '/foo/**\n!/foo/bar', 'foo/**/baz.txt', '**/x', 'a?b/', '*.txt\n!c d.txt', '\\#x', '[!a-d]oc', '*\n!*/\n!*.ts', 'dist\n!dist/a.js'];
  for (const text of [...all.map(i => G.build([i]).text), G.build(all).text, ...odd]) {
    const want = git(text, files), rs = G.rules(text);
    assert.deepEqual(files.filter(f => G.ignored(rs, f)), files.filter(f => want.has(f)), text);
  }
});
test('no line twice, and an unknown choice adds nothing', () => {
  const lines = G.build(all).text.split('\n').filter(l => l && l[0] !== '#');
  assert.equal(new Set(lines).size, lines.length);
  assert.equal(G.build(['nope']).text, '');
});
test('an existing file keeps the last word and nothing is repeated', () => {
  const kept = G.build(['nextjs'], { existing: 'node_modules\n.next\nout\n' }).text;
  assert.ok(!/node_modules\/|\.next\/|\/out/.test(kept));
  const existing = '# mine\nnode_modules/\n!.env.test\n';
  const { text } = G.build(['node', 'secrets'], { existing });
  assert.equal(text.match(/^node_modules\/$/gm).length, 1);
  assert.ok(text.endsWith('# Your .gitignore, as it was\n# mine\nnode_modules/\n!.env.test\n'));
  assert.deepEqual([...git(text, ['.env.test', '.env', 'node_modules/a'])].sort(), ['.env', 'node_modules/a']);
});
test('a folder the repository really uses is left out', () => {
  const r = G.build(['node', 'secrets'], { files: ['build/site.mjs', 'build/b.mjs', 'package.json', '.env'] });
  assert.deepEqual(r.left, [{ pattern: 'build/', files: 2 }]);
  assert.ok(!/^build\/$/m.test(r.text) && /^dist\/$/m.test(r.text) && /^\.env$/m.test(r.text));
});
test('repositories are recognised', () => {
  const d = (files, pkg) => G.detect(files, pkg).filter(i => !['macos', 'windows', 'secrets'].includes(i));
  assert.deepEqual(d(['package.json', 'app/page.tsx', 'supabase/config.toml', 'CLAUDE.md'], { dependencies: { next: '16' } }), ['nextjs', 'vercel', 'supabase', 'claude']);
  assert.deepEqual(d(['manage.py', 'shop/models.py']), ['django']);
  assert.deepEqual(d(['package.json', 'index.js']), ['node']);
  assert.deepEqual(d(['pubspec.yaml', 'lib/main.dart', 'android/app/src/main/AndroidManifest.xml', 'ios/Runner/AppDelegate.swift']), ['flutter']);
  assert.deepEqual(d(['node_modules/x/binding.cpp', 'tests/fixtures/go/go.mod', 'samples/a.py', 'a.txt']), []);
});
test('committed files are found, and the command to remove them is safe', () => {
  const c = G.committed(G.build(['node', 'secrets', 'macos']).text, ['.env', '.env.example', 'node_modules/a/b.js', 'node_modules/c.js', '.DS_Store', 'src/a.ts']);
  assert.deepEqual(c, { secrets: ['.env'], other: ['node_modules/', '.DS_Store'], total: 4 });
  assert.equal(G.untrack(['.env', "a';rm -rf ~;'.pem"]), "git rm -r --cached -- .env 'a'\\'';rm -rf ~;'\\''.pem'");
});
test('repository names', () => {
  for (const t of ['a/b', 'https://github.com/a/b', 'github.com/a/b.git', 'git@github.com:a/b.git', ' https://github.com/a/b/tree/main/src ']) assert.deepEqual(G.repo(t), { owner: 'a', name: 'b' }, t);
  for (const t of ['', 'a', 'https://gitlab.com/a/b', 'a/..', 'a/b c', '../a']) assert.equal(G.repo(t), null, t);
});

const R = load('readme.js');
test('a project README has only the parts that were filled in', () => {
  assert.equal(R.project({ name: 'Chai' }), '# Chai\n');
  const md = R.project({ name: 'Chai', what: 'Counts cups', features: '- Add a cup\n\nSee who', needs: 'Node.js, pnpm, Docker', clone: 'https://github.com/a/chai.git', install: 'pnpm install', run: 'pnpm dev', env: 'export KEY=secret-value\nKEY=x\n# note\nDATABASE_URL', built: 'Next.js', license: 'MIT', live: 'javascript:alert(1)' });
  assert.match(md, /- Add a cup\n- See who\n/); assert.match(md, /You need Node\.js, pnpm and Docker\./); assert.match(md, /cd chai\npnpm install/); assert.match(md, /```bash\nKEY=\nDATABASE_URL=\n```/);
  assert.ok(!/secret-value|javascript|undefined/.test(md));
});
test('a profile README', () => {
  const md = R.profile({ name: 'Asha', projects: 'https://github.com/a/chai Counts cups\nan offline thing', linkedin: 'asha', x: '@asha', site: 'asha.dev', email: 'a@b.in' });
  assert.match(md, /- \[chai\]\(https:\/\/github\.com\/a\/chai\): Counts cups\n- an offline thing/);
  assert.match(md, /\[asha\.dev\]\(https:\/\/asha\.dev\) · \[LinkedIn\]\(https:\/\/www\.linkedin\.com\/in\/asha\) · \[X\]\(https:\/\/x\.com\/asha\) · \[a@b\.in\]/);
});
test('a repository fills in the commands it really has', () => {
  const r = { name: 'chai-counter', clone_url: 'https://github.com/a/chai-counter.git', license: { spdx_id: 'MIT' } };
  const d = R.fromRepo(r, ['package.json', 'pnpm-lock.yaml'], { scripts: { dev: 'next dev' }, dependencies: { next: '1', react: '1' } }, { text: 'A=1' });
  assert.deepEqual([d.name, d.install, d.run, d.needs, d.built, d.env, d.envFile, d.license], ['Chai counter', 'pnpm install', 'pnpm dev', 'Node.js, pnpm', 'Next.js, React', 'A', '.env.local', 'MIT']);
  assert.equal(R.fromRepo(r, ['package.json'], { scripts: { start: 'x' } }).run, 'npm start');
  assert.equal(R.fromRepo(r, ['package.json'], { scripts: {} }).run, '');
  assert.equal(R.fromRepo(r, ['requirements.txt', 'manage.py'], null).install, 'pip install -r requirements.txt');
});
test('a person fills in their own projects', () => {
  const repo = (name, n, more) => ({ name, stargazers_count: n, html_url: `https://github.com/a/${name}`, language: 'Go', pushed_at: '1', ...more });
  const d = R.fromUser({ login: 'a', name: null, bio: 'Hi' }, [repo('a', 9), repo('x', 1), repo('f', 99, { fork: true }), repo('y', 5, { description: 'Y' })]);
  assert.equal(d.name, 'a'); assert.equal(d.skills, 'Go'); assert.equal(d.projects, 'https://github.com/a/y Y\nhttps://github.com/a/x');
  assert.equal(R.user('https://github.com/a-b/'), 'a-b'); assert.equal(R.user('a/b'), null);
});
test('the preview links only to web and mail addresses', () => {
  assert.deepEqual(R.blocks('# A\n\n[x](javascript:alert)\n\n- **b** `c`'), [['h1', ['A']], ['p', ['x']], ['ul', [['li', [['strong', 'b'], ' ', ['code', 'c']]]]]]);
});
test('only names come out of a .env file', () => {
  assert.deepEqual(R.names('A="x\nMIIEsecret\nabc=\n"\nB=-----BEGIN KEY-----\nMIIEsecret\nabcd=\n-----END KEY-----\nPORT\nDATABASE_URL\n#C=1\nMIIEabcdef0123\nd = 1'), ['A', 'B', 'PORT', 'DATABASE_URL', 'd']);
});

// Which Claude skills fit a project (src/landing/skills-fit.js), with the real list.
const Fit = load('skills-fit.js');
const SKILLS = JSON.parse(fs.readFileSync(new URL('../src/landing/claude-skills.json', import.meta.url), 'utf8')).skills;
const uses = files => Fit.uses(Object.keys(files), Object.fromEntries(Fit.toRead(Object.keys(files)).map(p => [p, files[p]])));
const pkg = (...deps) => JSON.stringify({ dependencies: Object.fromEntries(deps.map(d => [d, '1'])) });

test('a project is read for what it is built with', () => {
  assert.deepEqual(uses({ 'package.json': pkg('next', 'react', '@supabase/supabase-js', 'stripe') }), ['next', 'react', 'supabase', 'postgres', 'stripe', 'frontend']);
  assert.deepEqual(uses({ 'package.json': pkg('expo', 'react', 'react-native'), 'ios/App/AppDelegate.swift': '' }), ['expo', 'react-native']);
  assert.deepEqual(uses({ 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n  firebase_core: ^3\n', 'android/app/src/main/AndroidManifest.xml': '' }), ['firebase', 'flutter']);
  assert.deepEqual(uses({ 'requirements.txt': '# stripe later\nDjango==5.1\npsycopg2-binary\n' }), ['postgres', 'django', 'python']);
  assert.deepEqual(uses({ 'pyproject.toml': '[project]\ndependencies = ["anthropic>=0.40", "fastmcp"]\n' }), ['claude-api', 'mcp', 'python']);
  assert.deepEqual(uses({ 'go.mod': 'module example.com/a\n\nrequire (\n\tgithub.com/jackc/pgx/v5 v5.7.1\n\tgithub.com/stripe/stripe-go/v81 v81.0.0\n)\n' }), ['postgres', 'stripe', 'go']);
  // Examples and tests are not the project, and a broken file stops nothing.
  assert.deepEqual(uses({ 'package.json': '{ not json', 'examples/shop/package.json': pkg('stripe'), 'test/fixtures/Dockerfile': '' }), []);
});

test('the skills that fit are spread over what the project uses, and never more than asked', () => {
  const titles = (ids, most = 12) => Fit.fit(SKILLS, ids, most).map(s => s.title);
  const shop = titles(['next', 'react', 'supabase', 'stripe', 'clerk', 'docker', 'frontend']);
  for (const t of ['React best practices', 'Supabase', 'Stripe best practices', 'Clerk setup', 'Clerk with Next.js', 'Dockerfiles', 'Frontend design']) assert.ok(shop.includes(t), t);
  assert.ok(!titles(['clerk']).includes('Clerk with Next.js'));
  assert.equal(titles(['go', 'python', 'android', 'swift', 'firebase', 'flutter']).length, 12);
  assert.deepEqual(titles([]), []);
  assert.equal(new Set(shop).size, shop.length);
});

test('everything the page can detect has a skill, and every skill names something it can detect', () => {
  const known = Fit.TECH.map(t => t.id), used = new Set(SKILLS.flatMap(s => (s.uses ?? '').split('+')).filter(Boolean));
  assert.deepEqual([...used].filter(u => !known.includes(u)), []);
  for (const id of known) assert.ok(used.has(id), id);
});

test('a repository is read from what people type', () => {
  for (const t of ['github.com/acme/shop', 'https://github.com/acme/shop.git', 'acme/shop', ' https://www.github.com/acme/shop/tree/main/src ', 'git@github.com:acme/shop.git']) assert.deepEqual(Fit.repo(t), { owner: 'acme', name: 'shop' }, t);
  for (const t of ['', 'shop', 'example.com/shop', 'https://gitlab.com/a/b']) assert.equal(Fit.repo(t), null, t);
  assert.deepEqual(Fit.has(['.claude/skills/pdf/SKILL.md', '.agents/skills/stripe/SKILL.md', 'src/SKILL.md']), ['pdf', 'stripe']);
});
