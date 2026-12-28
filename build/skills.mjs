// The skills on livemap.in/claude-skills. src/landing/claude-skills.json lists them, with our own words for what each one does.
// node build/skills.mjs         writes the list into src/landing/claude-skills.html
// node build/skills.mjs check   first downloads every repository in the list and looks each skill up in it: its name, files,
//                               scripts, license and branch. It stops when a skill is gone or has hidden text, and dates the check.
// A skill's "uses" says which projects it fits, with the ids in src/landing/skills-fit.js ("a+b" needs both).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const listFile = path.join(root, 'src/landing/claude-skills.json');
const pageFile = path.join(root, 'src/landing/claude-skills.html');
const { TECH } = createRequire(import.meta.url)('../src/landing/skills-fit.js');
const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));

// The same file types LiveMap's own Skills page calls scripts (src/skills/scan.ts in livemap-cloud).
const SCRIPT = /\.(py|sh|bash|zsh|js|mjs|cjs|ts|tsx|rb|pl|php|ps1|bat|cmd|exe|bin|go|rs|swift|lua|jar)$/i;
/** How many of a skill's file names the page lists. */
const SHOWN = 8;
const LICENSES = [[/Apache License/, 'Apache 2.0'], [/MIT License|Permission is hereby granted, free of charge/, 'MIT'], [/Mozilla Public License/, 'MPL 2.0'], [/Attribution-ShareAlike 4\.0/, 'CC BY-SA 4.0'], [/Attribution 4\.0/, 'CC BY 4.0'], [/Redistributions in binary form/, 'BSD'], [/GNU General Public License/i, 'GPL']];
const LICENSE_NAMES = [[/^MIT/i, 'MIT'], [/^Apache/i, 'Apache 2.0'], [/^MPL-2\.0/i, 'MPL 2.0'], [/^CC-BY-SA-4\.0/i, 'CC BY-SA 4.0'], [/^CC-BY-4\.0/i, 'CC BY 4.0'], [/^BSD-[23]/i, 'BSD'], [/^GPL-[23]/i, 'GPL']];
// Characters people can't see but an AI reads: text direction switches, tag characters and zero-width spaces.
const HIDDEN = /[\u200B\u2060\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u;
// Read by hand on 2026-12-28: it shows such a character as an example of a trick to look out for.
const HIDDEN_OK = ['getsentry/skills/skills/skill-scanner/references/prompt-injection-patterns.md'];
const read = (...at) => { try { return fs.readFileSync(path.join(...at), 'utf8'); } catch { return ''; } };
const named = t => LICENSE_NAMES.find(([re]) => re.test(t ?? ''))?.[1] ?? null;
const licenseFile = dir => {
  const files = fs.readdirSync(dir).filter(f => /^(licen[sc]e|copying)([-.][\w-]+)*$/i.test(f));
  return files.length ? files.map(f => LICENSES.find(([re]) => re.test(read(dir, f)))?.[1]).find(Boolean) ?? null : undefined;
};
// The same order as src/skills/license.ts in livemap-cloud: a skill's own license file decides alone.
const licenseOf = (dir, said, repo) => {
  const own = licenseFile(dir), root = licenseFile(repo);
  if (own !== undefined) return own;
  if (said && (named(said) || !/licen[sc]e/i.test(said))) return named(said);
  if (root !== undefined) return root;
  let pkg; try { pkg = JSON.parse(read(repo, 'package.json')).license; } catch { /* has none */ }
  return named(pkg) ?? named(/^#+ Licen[sc]e\s*\n+\s*([^\n]+)/im.exec(read(repo, 'README.md'))?.[1]);
};
// Claude refuses a skill with a longer description.
const LONGEST = 1024;

if (process.argv[2] === 'check') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
  const repos = {}, problems = [];
  const waiting = Object.keys(list.makers);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let repo; (repo = waiting.shift());) {
      const dir = path.join(tmp, repo.replace('/', '__'));
      try {
        await run('git', ['clone', '-q', '--depth', '1', `https://github.com/${repo}`, dir], { env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', GIT_TERMINAL_PROMPT: '0' } });
      } catch { problems.push(`${repo} could not be downloaded`); continue; }
      repos[repo] = { dir, branch: (await run('git', ['-C', dir, 'branch', '--show-current'])).stdout.trim() };
    }
  }));
  for (const s of list.skills) {
    const r = repos[s.repo];
    if (!r) { if (!list.makers[s.repo]) problems.push(`${s.repo} has no maker`); continue; }
    const dir = path.join(r.dir, s.path), md = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(md)) { problems.push(`${s.repo}: no ${s.path}/SKILL.md`); continue; }
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(md, 'utf8'))?.[1] ?? '';
    const field = key => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(head)?.[1].trim().replace(/^["']|["']$/g, '');
    const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join('/')).sort((a, b) => (b === 'SKILL.md') - (a === 'SKILL.md') || a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
    for (const f of files) if (/\.(md|txt)$/i.test(f) && !HIDDEN_OK.includes(`${s.repo}/${s.path}/${f}`) && HIDDEN.test(fs.readFileSync(path.join(dir, f), 'utf8'))) problems.push(`${s.repo}: ${s.path}/${f} has hidden characters`);
    s.name = field('name');
    if (!s.name) problems.push(`${s.repo}: ${s.path} has no name`);
    s.branch = r.branch;
    s.files = files.length;
    s.inside = files.slice(0, SHOWN);
    s.scripts = files.filter(f => SCRIPT.test(f)).length;
    s.license = licenseOf(dir, field('license'), r.dir);
    const about = /^description:[ \t]*([\s\S]*?)(?=^[\w-]+:|(?![\s\S]))/m.exec(head)?.[1].replace(/^[>|][-+]?\s*/, '').replace(/\s+/g, ' ').trim() ?? '';
    // What the app's "Add to Claude" file leaves out: no license to pass it on under, or a description Claude won't take.
    if (!s.license || about.length > LONGEST) s.file = false; else delete s.file;
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  list.checked = new Date().toISOString().slice(0, 10);
  const { skills, ...rest } = list;
  fs.writeFileSync(listFile, `${JSON.stringify(rest, null, 2).slice(0, -2)},\n  "skills": [\n${skills.map(s => `    ${JSON.stringify(s)}`).join(',\n')}\n  ]\n}\n`);
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const source = s => `https://github.com/${s.repo}/tree/${s.branch}/${s.path}`;
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const names = Object.fromEntries(TECH.map(t => [t.id, t.name]));
for (const s of list.skills) for (const u of s.uses?.split('+') ?? []) if (!names[u]) throw new Error(`${s.title}: skills-fit.js does not know ${u}`);
const card = s => `<li class="skill" data-from="${source(s)}"${s.file === false ? ' data-file="no"' : ''}${s.uses ? ` data-uses="${s.uses}"` : ''} data-find="${esc([s.title, s.name, list.makers[s.repo], s.text, ...(s.uses?.split('+') ?? []).map(u => names[u])].join(' ').toLowerCase())}">
          <h4>${esc(s.title)}</h4>
          <p class="by">by ${esc(list.makers[s.repo])}</p>
          <p class="what">${esc(s.text)}</p>
          <details><summary>${count(s.files, 'file')}${s.scripts ? `, ${count(s.scripts, 'script')}` : ''}</summary><ul>${s.inside.map(f => `<li>${esc(f)}</li>`).join('')}</ul><p>${s.files > s.inside.length ? `And ${s.files - s.inside.length} more. ` : ''}${s.license ? `License: ${s.license}. ` : 'No license stated. '}<a href="${source(s)}">Its home on GitHub</a></p></details>${s.file === false ? `
          <p class="fine">Only for a project or by command. ${s.license ? 'Its description is too long for Claude’s upload.' : 'Its maker states no license, so we can’t put it in a file.'}</p>` : ''}
          <div class="do"><a class="btn line" href="https://app.livemap.in/add-skill?from=${encodeURIComponent(source(s))}">${s.file === false ? 'Add to a project' : 'Add to Claude'}<span class="hide">: ${esc(s.title)}</span></a></div>
        </li>`;
const topics = list.topics.map(t => ({ ...t, skills: list.skills.filter(s => s.topic === t.id) }));
const lost = list.skills.filter(s => !list.topics.some(t => t.id === s.topic));
if (lost.length || topics.some(t => !t.skills.length)) throw new Error('a skill without a topic, or a topic without skills');

const parts = {
  topics: `<button type="button" class="chip" aria-pressed="true" data-topic="">All</button>${topics.map(t => `<button type="button" class="chip" aria-pressed="false" data-topic="${t.id}">${t.name}</button>`).join('')}`,
  list: topics.map(t => `
      <section class="topic" id="${t.id}" aria-labelledby="t-${t.id}">
        <h3 id="t-${t.id}">${t.name}</h3>
        <ul>
        ${t.skills.map(card).join('\n        ')}
        </ul>
      </section>`).join('') + '\n      ',
  count: String(list.skills.length),
  scripts: String(list.skills.filter(s => s.scripts).length),
  makers: String(new Set(Object.values(list.makers)).size),
  infile: String(list.skills.filter(s => s.file !== false).length),
  nolicense: String(list.skills.filter(s => !s.license).length),
};
let page = fs.readFileSync(pageFile, 'utf8');
for (const [key, value] of Object.entries(parts)) {
  const re = new RegExp(`(<!-- ${key} -->)[\\s\\S]*?(<!-- /${key} -->)`, 'g');
  if (!re.test(page)) throw new Error(`claude-skills.html has no ${key}`);
  page = page.replace(re, (_, a, b) => a + value + b);
}
page = page.replace(/^updated: .*$/m, `updated: ${list.checked}`);
fs.writeFileSync(pageFile, page);
console.log(`skills: ${list.skills.length} ${parts.scripts} with scripts, checked ${list.checked}`);
