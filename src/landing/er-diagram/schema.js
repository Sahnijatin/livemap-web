// Reads tables, columns and foreign keys from SQL (PostgreSQL, MySQL, SQLite, SQL Server) or a Prisma schema.
// Runs in the visitor's browser. It never throws: what it can't read is left out, and `notes` says so.
//
// readSchema(text) -> { kind: 'sql' | 'prisma' | 'none', tables, links, notes }
//   table: { key, name, columns: [{ name, type, pk, required, unique, fk }], missing }   missing: only referenced, never defined
//   link:  { from, fromCols, to, toCols, one, optional, both }   from: the table that holds the foreign key
//          one: at most one row per parent. optional: the key can be empty. both: many to many (Prisma lists)

const DEFAULT_SCHEMAS = new Set(['public', 'dbo', 'main']);
const lower = s => s.toLowerCase();

export function readSchema(text) {
  const prisma = /^[ \t]*model\s+\w+\s*\{/m.test(text) && !/\bcreate\s+table\b/i.test(text);
  const out = prisma ? readPrisma(text) : readSql(text);
  return { kind: out.tables.length ? (prisma ? 'prisma' : 'sql') : 'none', ...out };
}

/* ---------- SQL ---------- */

/** Tokens: { t: 'w' word | 'q' quoted name | 's' string | 'n' number | 'p' punctuation, v, line: first on its line }. */
function tokenize(sql) {
  const mysql = /`|\bengine\s*=/i.test(sql);
  const out = [];
  const n = sql.length;
  let i = 0, first = true, start = 0;
  const push = (t, v) => { out.push({ t, v, line: first }); first = false; };
  const until = (end, from) => { const e = sql.indexOf(end, from); return e < 0 ? n : e + end.length; };
  /** The end of a quoted run that starts at `i`; a doubled quote is a quote. */
  const quoted = (q, slash) => {
    let j = i + 1;
    for (; j < n; j++) {
      if (slash && sql[j] === '\\') { j++; continue; }
      if (sql[j] !== q) continue;
      if (sql[j + 1] === q) { j++; continue; }
      break;
    }
    return Math.min(j, n);
  };
  while (i < n) {
    const c = sql[i];
    if (c === '\n') { first = true; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') { i = until('\n', i) - 1; if (sql[i] !== '\n') i = n; continue; }
    if (c === '#' && /[\s#!-]/.test(sql[i + 1] ?? ' ')) { i = until('\n', i) - 1; if (sql[i] !== '\n') i = n; continue; }
    if (c === '/' && sql[i + 1] === '*') { i = until('*/', i + 2); continue; }
    if (c === '\\' && first) { i = until('\n', i); continue; } // a psql command, as in pg_dump files
    if (c === "'") {
      const escaped = mysql || (out.at(-1)?.t === 'w' && lower(out.at(-1).v) === 'e' && sql[i - 1] !== ' ');
      const e = quoted("'", escaped); push('s', sql.slice(i + 1, e)); i = e + 1; continue;
    }
    if (c === '"' || c === '`') { const e = quoted(c, false); push('q', sql.slice(i + 1, e).replaceAll(c + c, c)); i = e + 1; continue; }
    if (c === '[' && /[A-Za-z_]/.test(sql[i + 1] ?? '')) { const e = quoted(']', false); push('q', sql.slice(i + 1, e)); i = e + 1; continue; }
    if (c === '$') {
      const tag = /^\$(?:[A-Za-z_]\w*)?\$/.exec(sql.slice(i, i + 70));
      if (tag) { i = until(tag[0], i + tag[0].length); push('s', ''); continue; }
    }
    const word = /^[\p{L}_][\p{L}\p{N}_$]*/u.exec(sql.slice(i, i + 200));
    if (word) {
      if (first && /^go$/i.test(word[0]) && /^[ \t]*(\r?\n|$)/.test(sql.slice(i + 2, i + 40))) push('p', ';');
      else push('w', word[0]);
      i += word[0].length;
      continue;
    }
    const num = /^\d[\w.]*/.exec(sql.slice(i, i + 60));
    if (num) { push('n', num[0]); i += num[0].length; continue; }
    push('p', c);
    i++;
    if (c === ';') {
      // The rows of a pg_dump data dump: COPY t (a, b) FROM stdin; ... \.
      const st = out.slice(start);
      if (st[0]?.t === 'w' && lower(st[0].v) === 'copy' && st.some(k => k.t === 'w' && lower(k.v) === 'stdin')) { i = until('\n\\.', i); first = false; }
      start = out.length;
    }
  }
  return out;
}

const is = (k, ...words) => !!k && k.t === 'w' && words.includes(lower(k.v));
const punct = (k, v) => !!k && k.t === 'p' && k.v === v;
const isName = k => !!k && (k.t === 'w' || k.t === 'q');

/** Statements as token lists. A semicolon ends one; so does the start of the next, for SQL Server scripts and forgotten semicolons. */
function statements(tokens) {
  const out = [];
  let cur = [], depth = 0;
  const end = () => { if (cur.length) out.push(cur); cur = []; depth = 0; };
  tokens.forEach((k, i) => {
    const next = tokens[i + 1];
    const opens = is(k, 'create') || (is(k, 'alter', 'drop') && is(next, 'table')) || (is(k, 'insert') && is(next, 'into'));
    if (opens && (depth === 0 || (k.line && is(next, 'table')))) end();
    if (punct(k, ';') && depth <= 0) { end(); return; }
    if (punct(k, '(')) depth++;
    if (punct(k, ')')) depth--;
    cur.push(k);
  });
  end();
  return out;
}

/** The index just past the group that opens at `i`. */
function closeOf(ks, i) {
  let depth = 0;
  for (let j = i; j < ks.length; j++) {
    if (punct(ks[j], '(')) depth++;
    else if (punct(ks[j], ')') && --depth === 0) return j + 1;
  }
  return ks.length + 1;
}

/** Splits at commas outside parentheses. */
function parts(ks) {
  const out = [[]];
  let depth = 0;
  for (const k of ks) {
    if (punct(k, '(')) depth++;
    if (punct(k, ')')) depth--;
    if (punct(k, ',') && depth === 0) out.push([]);
    else out.at(-1).push(k);
  }
  return out.filter(p => p.length);
}

/** A possibly qualified name at `i`: { schema, name, next }. */
function qname(ks, i) {
  if (!isName(ks[i])) return null;
  const all = [ks[i].v];
  let j = i + 1;
  while (punct(ks[j], '.') && isName(ks[j + 1])) { all.push(ks[j + 1].v); j += 2; }
  const schema = all.length > 1 ? all.at(-2) : '';
  return { schema: DEFAULT_SCHEMAS.has(lower(schema)) ? '' : schema, name: all.at(-1), next: j };
}
const keyOf = q => lower(q.schema ? `${q.schema}.${q.name}` : q.name);

/** Column names in the parentheses at `i`; null for an expression such as lower(email). */
function columnList(ks, i) {
  if (!punct(ks[i], '(')) return null;
  const end = closeOf(ks, i);
  const cols = parts(ks.slice(i + 1, end - 1));
  if (!cols.every(c => isName(c[0]) && (!punct(c[1], '(') || c[2]?.t === 'n'))) return null;
  return { cols: cols.map(c => c[0].v), next: end };
}

const AFTER_TYPE = ['constraint', 'not', 'null', 'primary', 'unique', 'references', 'default', 'check', 'generated', 'collate',
  'auto_increment', 'autoincrement', 'identity', 'comment', 'on', 'as', 'key', 'encode', 'invisible', 'visible', 'sparse', 'rowguidcol', 'using', 'first', 'after', 'virtual', 'stored'];
const SHORT = [[/^character varying/, 'varchar'], [/^timestamp(\(\d+\))? with time zone/, 'timestamptz'], [/^timestamp(\(\d+\))? without time zone/, 'timestamp'],
  [/^time(\(\d+\))? without time zone/, 'time'], [/^time(\(\d+\))? with time zone/, 'timetz'], [/^double precision/, 'double'], [/^character(?=\(|$)/, 'char']];

function readType(ks) {
  let type = '', i = 0;
  for (; i < ks.length; i++) {
    const k = ks[i];
    if (is(k, ...AFTER_TYPE) || (is(k, 'character') && is(ks[i + 1], 'set')) || is(k, 'charset')) break;
    if (punct(k, '(')) {
      const end = closeOf(ks, i);
      const inner = ks.slice(i + 1, end - 1);
      // varchar(255) and numeric(10,2) keep their size; enum('a','b') does not list its values.
      if (inner.length <= 3 && inner.every(x => x.t === 'n' || punct(x, ',') || is(x, 'max'))) type += `(${inner.map(x => x.v).join('')})`;
      i = end - 1;
    } else if (punct(k, '.')) type = '';
    else if (punct(k, '[') || punct(k, ']')) type += k.v;
    else if (isName(k)) type += (type ? ' ' : '') + k.v;
    else if (k.t !== 'n') break;
  }
  type = lower(type);
  for (const [from, to] of SHORT) type = type.replace(from, to);
  return { type, next: i };
}

/** A foreign key's target at `references`: { ref, cols, next }. */
function readReference(ks, i) {
  const ref = qname(ks, i + 1);
  if (!ref) return null;
  const list = columnList(ks, ref.next);
  return { ref, cols: list?.cols ?? [], next: list?.next ?? ref.next };
}

class Table {
  constructor(q) { this.schema = q.schema; this.name = q.name; this.columns = []; this.pk = []; this.uniques = []; this.fks = []; }
  col(name) { return this.columns.find(c => lower(c.name) === lower(name)); }
  put(c) { const old = this.col(c.name); if (old) Object.assign(old, { type: c.type || old.type, required: c.required || old.required }); else this.columns.push(c); }
  drop(name) {
    const has = cols => cols.some(c => lower(c) === lower(name));
    this.columns = this.columns.filter(c => lower(c.name) !== lower(name));
    this.fks = this.fks.filter(f => !has(f.cols));
    this.uniques = this.uniques.filter(u => !has(u));
    this.pk = this.pk.filter(c => lower(c) !== lower(name));
  }
  rename(a, b) {
    const swap = cols => cols.map(c => (lower(c) === lower(a) ? b : c));
    const c = this.col(a);
    if (c) c.name = b;
    this.pk = swap(this.pk); this.uniques = this.uniques.map(swap); this.fks.forEach(f => { f.cols = swap(f.cols); });
  }
}

/** Adds the column that `ks` defines to `t`. */
function readColumn(t, ks) {
  if (!isName(ks[0])) return;
  const name = ks[0].v;
  const { type, next } = readType(ks.slice(1));
  const c = { name, type, required: false };
  let constraint = '';
  for (let i = next + 1; i < ks.length; i++) {
    const k = ks[i];
    if (punct(k, '(')) { i = closeOf(ks, i) - 1; continue; }
    if (is(k, 'constraint') && isName(ks[i + 1])) { constraint = ks[++i].v; continue; }
    if (is(k, 'not') && is(ks[i + 1], 'null')) c.required = true;
    else if (is(k, 'primary')) t.pk = [name];
    else if (is(k, 'unique')) t.uniques.push([name]);
    else if (is(k, 'references')) {
      const r = readReference(ks, i);
      if (r) { t.fks.push({ name: constraint || `${t.name}_${name}_fkey`, cols: [name], ref: r.ref, refCols: r.cols }); i = r.next - 1; }
    }
  }
  t.put(c);
}

/** Reads a table constraint or index into `t`. False when `ks` is a column instead (`key text`, `"check" int`). */
function readConstraint(t, ks) {
  let i = 0, name = '';
  if (is(ks[0], 'constraint')) {
    if (is(ks[1], 'primary', 'foreign', 'unique', 'check') && !isName(ks[2])) i = 1;
    else if (is(ks[1], 'primary', 'foreign') && is(ks[2], 'key')) i = 1;
    else { name = ks[1]?.v ?? ''; i = 2; }
  }
  const k = ks[i];
  /** The first column list after `from`, past words such as CLUSTERED, USING BTREE or an index name. */
  const list = from => {
    let j = from;
    while (j < ks.length && !punct(ks[j], '(')) j++;
    return j < ks.length ? columnList(ks, j) : null;
  };
  if (is(k, 'primary') && is(ks[i + 1], 'key')) { const l = list(i + 2); if (l) t.pk = l.cols; return true; }
  if (is(k, 'foreign') && is(ks[i + 1], 'key')) {
    const l = list(i + 2);
    const at = ks.findIndex((x, j) => j > i && is(x, 'references'));
    const r = at > 0 ? readReference(ks, at) : null;
    if (l && r) t.fks.push({ name: name || `${t.name}_${l.cols[0]}_fkey`, cols: l.cols, ref: r.ref, refCols: r.cols });
    return true;
  }
  if (name || i) { if (is(k, 'unique')) { const l = list(i + 1); if (l) t.uniques.push(l.cols); } return true; }
  if (is(k, 'like', 'exclude') || (is(k, 'check') && punct(ks[1], '(')) || (is(k, 'period') && is(ks[1], 'for'))) return true;
  if (is(k, 'unique', 'key', 'index', 'fulltext', 'spatial')) {
    // MySQL's `KEY by_email (email)`, not a column called key: `key varchar(20)`, `key text check (...)`, `index int`.
    let j = is(k, 'key', 'index') ? 1 : is(ks[1], 'key', 'index') ? 2 : 1;
    if (is(ks[j], 'clustered', 'nonclustered')) j++;
    if (isName(ks[j]) && !is(ks[j], 'using')) j++;
    if (is(ks[j], 'using')) j += 2;
    if (!punct(ks[j], '(') || ks[j + 1]?.t === 'n') return false;
    if (is(k, 'unique')) { const l = list(1); if (l) t.uniques.push(l.cols); }
    return true;
  }
  return false;
}

function readSql(sql) {
  const tables = new Map();
  const notes = [];
  const find = q => tables.get(keyOf(q));
  for (const ks of statements(tokenize(sql))) {
    let i = 1;
    if (is(ks[0], 'create')) {
      let unique = false, temp = false;
      while (i < ks.length && !is(ks[i], 'table', 'index', 'view', 'function', 'procedure', 'trigger', 'type', 'policy') && i < 7) {
        if (is(ks[i], 'unique')) unique = true;
        if (is(ks[i], 'temp', 'temporary')) temp = true;
        i++;
      }
      if (is(ks[i], 'index') && unique) {
        const on = ks.findIndex((k, j) => j > i && is(k, 'on'));
        const q = on > 0 ? qname(ks, is(ks[on + 1], 'only') ? on + 2 : on + 1) : null;
        const t = q && find(q);
        const open = q ? ks.findIndex((k, j) => j >= q.next && punct(k, '(')) : -1;
        const l = open > 0 ? columnList(ks, open) : null;
        // A partial index (WHERE ...) does not make every row unique.
        if (t && l && !ks.slice(l.next).some(k => is(k, 'where'))) t.uniques.push(l.cols);
        continue;
      }
      if (!is(ks[i], 'table') || temp) continue;
      i++;
      if (is(ks[i], 'if')) i += 3;
      const q = qname(ks, i);
      if (!q || !punct(ks[q.next], '(')) continue; // PARTITION OF, AS SELECT
      const end = closeOf(ks, q.next);
      if (end > ks.length) notes.push(`${q.name} has no closing bracket, so some of its columns may be wrong.`);
      const t = new Table(q);
      for (const p of parts(ks.slice(q.next + 1, end - 1))) if (!readConstraint(t, p)) readColumn(t, p);
      if (t.columns.length && !(tables.has(keyOf(q)) && ks.slice(1, i).some(k => is(k, 'if')))) tables.set(keyOf(q), t);
    } else if (is(ks[0], 'drop') && is(ks[1], 'table')) {
      i = is(ks[2], 'if') ? 4 : 2;
      for (const p of parts(ks.slice(i))) { const q = qname(p, 0); if (q) tables.delete(keyOf(q)); }
    } else if (is(ks[0], 'alter') && is(ks[1], 'table')) {
      i = 2;
      if (is(ks[i], 'if')) i += 2;
      if (is(ks[i], 'only')) i++;
      const q = qname(ks, i);
      if (!q) continue;
      let t = find(q);
      let adding = false;
      i = q.next;
      if (is(ks[i], 'with') && is(ks[i + 1], 'check', 'nocheck')) i += 2; // SQL Server
      for (const p of parts(ks.slice(i))) {
        const verb = p[0]?.t === 'w' ? lower(p[0].v) : '';
        if (verb === 'add' || (adding && !['drop', 'alter', 'rename', 'modify', 'change'].includes(verb))) {
          adding = true;
          let a = verb === 'add' ? p.slice(1) : p;
          if (is(a[0], 'column')) a = a.slice(1);
          if (is(a[0], 'if')) a = a.slice(3);
          if (!t) { t = new Table(q); tables.set(keyOf(q), t); }
          const defs = punct(a[0], '(') ? parts(a.slice(1, closeOf(a, 0) - 1)) : [a];
          for (const d of defs) if (!readConstraint(t, d)) readColumn(t, d);
          continue;
        }
        adding = false;
        if (!t) continue;
        const at = n => (is(p[n], 'column') ? n + 1 : n);
        if (verb === 'drop') {
          let j = at(1);
          const constraint = is(p[1], 'constraint') || (is(p[1], 'foreign') && is(p[2], 'key'));
          if (is(p[1], 'foreign')) j = 3; else if (constraint) j = 2;
          if (is(p[j], 'if')) j += 2;
          if (constraint) t.fks = t.fks.filter(f => lower(f.name) !== lower(p[j]?.v ?? ''));
          else if (isName(p[j]) && !(is(p[1], 'primary', 'index', 'key', 'check'))) t.drop(p[j].v);
        } else if (verb === 'rename') {
          if (is(p[1], 'to', 'as')) { const to = qname(p, 2); if (to) { tables.delete(keyOf(t)); for (const o of tables.values()) o.fks.forEach(f => { if (keyOf(f.ref) === keyOf(t)) f.ref = { ...f.ref, name: to.name }; }); t.name = to.name; tables.set(keyOf(t), t); } }
          else if (!is(p[1], 'constraint', 'index', 'key')) { const j = at(1); if (isName(p[j]) && is(p[j + 1], 'to')) t.rename(p[j].v, p[j + 2].v); }
        } else if (verb === 'modify') readColumn(t, p.slice(at(1)));
        else if (verb === 'change') { const j = at(1); if (isName(p[j + 1])) { t.rename(p[j].v, p[j + 1].v); readColumn(t, p.slice(j + 1)); } }
        else if (verb === 'alter') {
          const j = at(1), c = isName(p[j]) ? t.col(p[j].v) : null;
          if (!c) continue;
          const rest = p.slice(j + 1);
          const type = rest.findIndex(k => is(k, 'type'));
          if (type >= 0) c.type = readType(rest.slice(type + 1)).type || c.type;
          const nn = rest.findIndex((k, x) => is(k, 'not') && is(rest[x + 1], 'null'));
          if (nn >= 0) c.required = !is(rest[0], 'drop');
        }
      }
    }
  }
  for (const [k, t] of tables) if (!t.columns.length) tables.delete(k);
  return { ...finish([...tables.values()], notes) };
}

/** Tables and links in their final shape, with each foreign key matched to its table. */
function finish(list, notes) {
  const out = list.map(t => ({ key: keyOf(t), name: t.schema ? `${t.schema}.${t.name}` : t.name, columns: t.columns, missing: false }));
  const byKey = new Map(out.map(t => [t.key, t]));
  const src = new Map(list.map(t => [keyOf(t), t]));
  const links = [];
  const same = (a, b) => a.length === b.length && a.every(x => b.some(y => lower(x) === lower(y)));
  for (const t of list) {
    const key = keyOf(t);
    const cols = names => names.map(n => t.col(n)).filter(Boolean);
    cols(t.pk).forEach(c => { c.pk = true; c.required = true; });
    t.uniques.forEach(u => { if (u.length === 1) cols(u).forEach(c => { c.unique = true; }); });
    for (const f of t.fks) {
      const own = cols(f.cols);
      if (!own.length) continue;
      let to = keyOf(f.ref);
      if (!byKey.has(to) && !f.ref.schema) {
        // Named without its schema: the one table of that name, wherever it is.
        const only = list.filter(x => lower(x.name) === lower(f.ref.name));
        if (only.length === 1) to = keyOf(only[0]);
      }
      const known = src.get(to);
      const refCols = f.refCols.length ? f.refCols : known?.pk.length === f.cols.length ? known.pk : ['id'];
      if (!byKey.has(to)) {
        const missing = { key: to, name: f.ref.schema ? `${f.ref.schema}.${f.ref.name}` : f.ref.name, columns: [], missing: true };
        byKey.set(to, missing); out.push(missing);
      }
      const target = byKey.get(to);
      if (target.missing) for (const c of refCols) if (!target.columns.some(x => lower(x.name) === lower(c))) target.columns.push({ name: c, type: '', pk: true, required: true });
      own.forEach(c => { c.fk = target.name; });
      if (links.some(l => l.from === key && l.to === to && same(l.fromCols, f.cols))) continue;
      links.push({ from: key, fromCols: own.map(c => c.name), to, toCols: refCols, one: same(f.cols, t.pk) || t.uniques.some(u => same(u, f.cols)), optional: own.some(c => !c.required), both: false });
    }
  }
  return { tables: out, links, notes };
}

/* ---------- Prisma ---------- */

function readPrisma(text) {
  // Comments go; a // inside a string (a url) stays.
  const src = text.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*/g, m => (m[0] === '"' ? m : ''));
  const models = [...src.matchAll(/^[ \t]*(?:model|view)\s+(\w+)\s*\{([\s\S]*?)^[ \t]*\}/gm)].map(m => ({ name: m[1], body: m[2] }));
  const names = new Set(models.map(m => m.name));
  const words = s => (s ?? '').split(',').map(x => x.trim().replace(/\W.*$/, '')).filter(Boolean);
  const lists = [], singles = new Set();
  const tables = models.map(({ name, body }) => {
    const t = new Table({ schema: '', name });
    for (const raw of body.split('\n')) {
      const line = raw.trim();
      const block = /^@@(id|unique)\s*\(\s*(?:fields\s*:\s*)?\[([^\]]*)\]/.exec(line);
      if (block) { if (block[1] === 'id') t.pk = words(block[2]); else t.uniques.push(words(block[2])); continue; }
      const f = /^(\w+)\s+(\w+)(?:\([^)]*\))?(\[\])?(\?)?(.*)$/.exec(line);
      if (!f) continue;
      const [, field, type, many, optional, rest] = f;
      if (names.has(type)) {
        if (many) { lists.push([name, type]); continue; }
        singles.add(`${name} ${type}`);
        const own = /\bfields\s*:\s*\[([^\]]*)\]/.exec(rest), ref = /\breferences\s*:\s*\[([^\]]*)\]/.exec(rest);
        if (own) t.fks.push({ name: field, cols: words(own[1]), ref: { schema: '', name: type }, refCols: words(ref?.[1]) });
        continue;
      }
      t.put({ name: field, type: type + (many ?? ''), required: !optional });
      if (/@id\b/.test(rest)) t.pk = [field];
      if (/@unique\b/.test(rest)) t.uniques.push([field]);
    }
    return t;
  });
  const out = finish(tables, []);
  // Lists on both sides with no key between them: Prisma keeps the pairs in a table of its own.
  const seen = new Set();
  for (const [a, b] of lists) {
    const id = [a, b].sort().join(' ');
    if (seen.has(id) || singles.has(`${b} ${a}`) || singles.has(`${a} ${b}`) || !lists.some(([x, y]) => x === b && y === a)) continue;
    seen.add(id);
    out.links.push({ from: lower(a), fromCols: [], to: lower(b), toCols: [], one: false, optional: true, both: true });
  }
  return out;
}

/* ---------- Mermaid ---------- */

/** The schema as a Mermaid erDiagram, which GitHub draws in any README. */
export function toMermaid({ tables, links }) {
  const id = s => (/^[A-Za-z_][\w-]*$/.test(s) ? s : `"${s.replaceAll('"', '')}"`);
  const word = s => s.replace(/[^\p{L}\p{N}_()[\]]+/gu, '_').replace(/^(?=[^\p{L}_])/u, '_') || 'any';
  const name = new Map(tables.map(t => [t.key, t.name]));
  const out = ['erDiagram'];
  for (const l of links) {
    const ends = l.both ? '}o--o{' : `${l.optional ? '|o' : '||'}--${l.one ? 'o|' : 'o{'}`;
    out.push(`  ${id(name.get(l.to))} ${ends} ${id(name.get(l.from))} : "${l.fromCols.join(', ').replaceAll('"', '')}"`);
  }
  for (const t of tables) {
    if (!t.columns.length) { out.push(`  ${id(t.name)}`); continue; }
    out.push(`  ${id(t.name)} {`);
    for (const c of t.columns) {
      const keys = [c.pk && 'PK', c.fk && 'FK', c.unique && !c.pk && 'UK'].filter(Boolean).join(', ');
      out.push(`    ${word(c.type.replace(/\((\d+),(\d+)\)/, '($1_$2)') || 'any')} ${word(c.name).replace(/[()]/g, '_')}${keys ? ` ${keys}` : ''}`);
    }
    out.push('  }');
  }
  return `${out.join('\n')}\n`;
}
