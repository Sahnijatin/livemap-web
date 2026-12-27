// The skills on livemap.in/claude-skills. src/landing/claude-skills.json lists them, with our own words for what each one does.
// node build/skills.mjs         writes the list into src/landing/claude-skills.html
// node build/skills.mjs check   first downloads every repository in the list and looks each skill up in it: its name, files,
//                               scripts, license and branch. It stops when a skill is gone, and dates the check.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const listFile = path.join(root, 'src/landing/claude-skills.json');
const pageFile = path.join(root, 'src/landing/claude-skills.html');
const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));

// The same file types LiveMap's own Skills page calls scripts (src/skills/scan.ts in livemap-cloud).
const SCRIPT = /\.(py|sh|bash|zsh|js|mjs|cjs|ts|tsx|rb|pl|php|ps1|bat|cmd|exe|bin|go|rs|swift|lua|jar)$/i;
const LICENSES = [[/Apache License/, 'Apache 2.0'], [/MIT License|Permission is hereby granted, free of charge/, 'MIT'], [/Mozilla Public License/, 'MPL 2.0'], [/Attribution-ShareAlike 4\.0/, 'CC BY-SA 4.0'], [/Redistributions in binary form/, 'BSD']];
const licenseIn = dir => {
  const file = fs.readdirSync(dir).find(f => /^licen[sc]e/i.test(f));
  const text = file ? fs.readFileSync(path.join(dir, file), 'utf8') : '';
  return LICENSES.find(([re]) => re.test(text))?.[1];
};

if (process.argv[2] === 'check') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
  const repos = {}, problems = [];
  for (const repo of Object.keys(list.makers)) {
    const dir = path.join(tmp, repo.replace('/', '__'));
    try {
      execFileSync('git', ['clone', '-q', '--depth', '1', `https://github.com/${repo}`, dir], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', GIT_TERMINAL_PROMPT: '0' } });
    } catch { problems.push(`${repo} could not be downloaded`); continue; }
    repos[repo] = { dir, branch: execFileSync('git', ['-C', dir, 'branch', '--show-current'], { encoding: 'utf8' }).trim() };
  }
  for (const s of list.skills) {
    const r = repos[s.repo];
    if (!r) { if (!list.makers[s.repo]) problems.push(`${s.repo} has no maker`); continue; }
    const dir = path.join(r.dir, s.path), md = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(md)) { problems.push(`${s.repo}: no ${s.path}/SKILL.md`); continue; }
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(md, 'utf8'))?.[1] ?? '';
    const field = key => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(head)?.[1].trim().replace(/^["']|["']$/g, '');
    const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => f.name);
    s.name = field('name');
    if (!s.name) problems.push(`${s.repo}: ${s.path} has no name`);
    s.branch = r.branch;
    s.files = files.length;
    s.scripts = files.some(f => SCRIPT.test(f));
    s.license = licenseIn(dir) ?? licenseIn(r.dir) ?? (/^(MIT|MPL-2\.0|Apache-2\.0)$/.exec(field('license') ?? '')?.[1].replace('-', ' ') ?? null);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  list.checked = new Date().toISOString().slice(0, 10);
  const { skills, ...rest } = list;
  fs.writeFileSync(listFile, `${JSON.stringify(rest, null, 2).slice(0, -2)},\n  "skills": [\n${skills.map(s => `    ${JSON.stringify(s)}`).join(',\n')}\n  ]\n}\n`);
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const source = s => `https://github.com/${s.repo}/tree/${s.branch}/${s.path}`;
const card = s => `<li class="skill" data-find="${esc([s.title, s.name, list.makers[s.repo], s.text].join(' ').toLowerCase())}">
          <h4>${esc(s.title)}</h4>
          <p class="by">by ${esc(list.makers[s.repo])}</p>
          <p class="what">${esc(s.text)}</p>
          <p class="facts"><a href="${source(s)}">Read it on GitHub</a>${s.scripts ? '<span>Includes scripts</span>' : ''}</p>
          <div class="do"><a class="btn solid" href="https://app.livemap.in/add-skill?from=${encodeURIComponent(source(s))}" aria-label="Add to project: ${esc(s.title)}">Add to project</a><button class="btn quiet" type="button" data-copy="npx skills add ${s.repo} --skill ${s.name}" aria-label="Copy command: ${esc(s.title)}">Copy command</button></div>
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
