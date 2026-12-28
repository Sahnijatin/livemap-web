// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSchema, toMermaid } from '../src/landing/er-diagram/schema.js';
import { arrange, cards, file } from '../src/landing/er-diagram/draw.js';
import { EXAMPLES } from '../src/landing/er-diagram/examples.js';

const t = (s, key) => s.tables.find(x => x.key === key);
const cols = (s, key) => t(s, key).columns.map(c => c.name);
const col = (s, key, name) => t(s, key).columns.find(c => c.name === name);
const link = (s, from, to) => s.links.find(l => l.from === from && l.to === to);

test('PostgreSQL: columns, types, keys and links', () => {
  const s = readSchema(`create table users (id uuid primary key default gen_random_uuid(), email varchar(255) not null unique, tags text[] default '{}', price numeric(10,2));
  create table if not exists orders (id bigserial primary key, user_id uuid not null references users(id) on delete cascade, coupon_id int references users, check (id > 0), note text default 'a, b) -- no');`);
  assert.equal(s.kind, 'sql');
  assert.deepEqual(cols(s, 'users'), ['id', 'email', 'tags', 'price']);
  assert.deepEqual(cols(s, 'orders'), ['id', 'user_id', 'coupon_id', 'note']);
  assert.deepEqual(t(s, 'users').columns.map(c => c.type), ['uuid', 'varchar(255)', 'text[]', 'numeric(10,2)']);
  assert.equal(col(s, 'users', 'email').unique, true);
  assert.equal(s.links.length, 2);
  assert.deepEqual(s.links.map(l => l.optional), [false, true]);
  assert.deepEqual(s.links[1].toCols, ['id']);
});

test('pg_dump: keys added later, COPY rows, psql commands, functions', () => {
  const s = readSchema(`\\restrict abc'def
SET statement_timeout = 0;
CREATE FUNCTION public.f() RETURNS trigger LANGUAGE plpgsql AS $$ begin create table nope (a int); -- don't
end $$;
CREATE TABLE public.users (
    id integer NOT NULL,
    name character varying(80) DEFAULT 'x'::character varying,
    at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.posts (id integer NOT NULL, author integer);
COPY public.users (id, name) FROM stdin;
1\tit's; create table bad (x int);
\\.
CREATE TABLE public.last (id integer);
ALTER TABLE ONLY public.users ADD CONSTRAINT users_pkey PRIMARY KEY (id);
CREATE UNIQUE INDEX one_post ON public.posts USING btree (author);
ALTER TABLE ONLY public.posts
    ADD CONSTRAINT posts_author_fkey FOREIGN KEY (author) REFERENCES public.users(id) ON DELETE SET NULL;`);
  assert.deepEqual(s.tables.map(x => x.key), ['users', 'posts', 'last']);
  assert.deepEqual(t(s, 'users').columns.map(c => c.type), ['integer', 'varchar(80)', 'timestamptz']);
  assert.equal(col(s, 'users', 'id').pk, true);
  assert.deepEqual({ ...link(s, 'posts', 'users') }, { from: 'posts', fromCols: ['author'], to: 'users', toCols: ['id'], one: true, optional: true, both: false });
});

test('MySQL: backticks, KEY lines, enum, comments, phpMyAdmin keys', () => {
  const s = readSchema("# a comment, it's fine\nCREATE TABLE `shop`.`items` (\n `id` int(11) unsigned NOT NULL AUTO_INCREMENT,\n `state` enum('a','b)') DEFAULT 'a' COMMENT 'it\\'s, ok',\n `key` varchar(20),\n `owner` int,\n PRIMARY KEY (`id`),\n UNIQUE KEY `u` (`key`(10)),\n KEY `by_owner` (`owner`) USING BTREE,\n CONSTRAINT `fk` FOREIGN KEY (`owner`) REFERENCES `shop`.`people` (`id`)\n) ENGINE=InnoDB;\nCREATE TABLE `shop`.`people` (`id` int NOT NULL);\nALTER TABLE `shop`.`people` ADD PRIMARY KEY (`id`), ADD KEY `x` (`id`);\nALTER TABLE `shop`.`people` MODIFY `id` int NOT NULL AUTO_INCREMENT;");
  assert.deepEqual(cols(s, 'shop.items'), ['id', 'state', 'key', 'owner']);
  assert.deepEqual(t(s, 'shop.items').columns.map(c => c.type), ['int(11) unsigned', 'enum', 'varchar(20)', 'int']);
  assert.equal(col(s, 'shop.items', 'key').unique, true);
  assert.equal(col(s, 'shop.people', 'id').pk, true);
  assert.deepEqual(cols(s, 'shop.people'), ['id']);
  assert.ok(link(s, 'shop.items', 'shop.people'));
});

test('unquoted columns called key, index and check stay columns', () => {
  const s = readSchema('create table a (key varchar(10) primary key, index int, period int, value text)');
  assert.deepEqual(cols(readSchema("create table b (key text not null check (key ~ '^[0-9]$'), index int check (index > 0))"), 'b'), ['key', 'index']);
  assert.deepEqual(cols(s, 'a'), ['key', 'index', 'period', 'value']);
});

test('SQL Server: brackets, GO, clustered keys, WITH CHECK, no semicolons', () => {
  const s = readSchema(`CREATE TABLE [dbo].[Users]([Id] [int] IDENTITY(1,1) NOT NULL, [Name] [nvarchar](max) NULL, CONSTRAINT [PK_U] PRIMARY KEY CLUSTERED ([Id] ASC) WITH (PAD_INDEX = OFF) ON [PRIMARY]) ON [PRIMARY]
GO
CREATE TABLE [dbo].[Orders]([Id] int NOT NULL PRIMARY KEY, [UserId] int NOT NULL)
CREATE TABLE Extra (Id int)
ALTER TABLE [dbo].[Orders]  WITH CHECK ADD  CONSTRAINT [FK_O] FOREIGN KEY([UserId])
REFERENCES [dbo].[Users] ([Id])
GO`);
  assert.deepEqual(s.tables.map(x => x.name), ['Users', 'Orders', 'Extra']);
  assert.deepEqual(t(s, 'users').columns.map(c => c.type), ['int', 'nvarchar(max)']);
  assert.equal(col(s, 'users', 'Id').pk, true);
  assert.equal(link(s, 'orders', 'users').one, false);
});

test('Supabase: a table in another schema is shown as missing, not mixed up', () => {
  const s = readSchema(`create table public.users (id uuid primary key references auth.users on delete cascade, name text);
  create table notes (id int, user_id uuid references public.users(id));`);
  assert.equal(t(s, 'auth.users').missing, true);
  assert.equal(link(s, 'users', 'auth.users').one, true);
  assert.ok(link(s, 'notes', 'users'));
});

test('migrations: add, drop, rename, alter, drop table', () => {
  const s = readSchema(`create table a (id int primary key, x int, y int); create table b (id int primary key, a_id int references a(id)); create table gone (id int);
  alter table a add column z text not null, add column if not exists w int references b(id), drop column x;
  alter table a rename column y to yy; alter table a rename to aa;
  alter table b alter column a_id set not null; alter table b drop constraint b_a_id_fkey;
  drop table if exists gone cascade; create table if not exists b (other int);`);
  assert.deepEqual(s.tables.map(x => x.key).sort(), ['aa', 'b']);
  assert.deepEqual(cols(s, 'aa'), ['id', 'yy', 'z', 'w']);
  assert.equal(col(s, 'b', 'a_id').required, true);
  assert.equal(link(s, 'b', 'aa'), undefined);
  assert.ok(link(s, 'aa', 'b'));
});

test('composite keys and junction tables', () => {
  const s = readSchema(`create table a (id int primary key); create table b (id int primary key);
  create table ab (a_id int references a(id), b_id int references b(id), primary key (a_id, b_id));
  create table c (a_id int, b_id int, foreign key (a_id, b_id) references ab(a_id, b_id));`);
  assert.equal(link(s, 'ab', 'a').one, false);
  assert.equal(link(s, 'ab', 'a').optional, false);
  assert.deepEqual(link(s, 'c', 'ab').fromCols, ['a_id', 'b_id']);
});

test('broken or unrelated text never throws', () => {
  for (const x of ['', 'select * from users;', 'create table', 'create table a (', 'create table a (id int, create table b (id int);', "create table a (x text default 'oops", 'alter table a add', '$$', '[', '"', 'hello']) {
    assert.doesNotThrow(() => readSchema(x), x);
  }
  const s = readSchema('create table a (id int,\ncreate table b (id int);');
  assert.deepEqual(s.tables.map(x => x.key), ['a', 'b']);
  assert.equal(s.notes.length, 1);
  assert.equal(readSchema('select 1').kind, 'none');
});

test('Prisma: keys, enums, one to one, many to many', () => {
  const s = readSchema(`datasource db { provider = "postgresql" url = "https://x" }
enum Role { USER ADMIN }
model User {
  id    Int    @id @default(autoincrement()) // the id
  email String @unique
  role  Role   @default(USER)
  posts Post[]
  profile Profile?
}
model Profile {
  id Int @id
  user User @relation(fields: [userId], references: [id])
  userId Int @unique
}
model Post {
  id Int @id
  author User? @relation(fields: [authorId], references: [id])
  authorId Int?
  tags Tag[]
}
model Tag {
  a Int
  b Int
  posts Post[]
  @@id([a, b])
}`);
  assert.equal(s.kind, 'prisma');
  assert.deepEqual(cols(s, 'user'), ['id', 'email', 'role']);
  assert.equal(link(s, 'profile', 'user').one, true);
  assert.equal(link(s, 'post', 'user').optional, true);
  assert.equal(link(s, 'post', 'tag').both, true);
  assert.equal(s.links.length, 3);
  assert.equal(col(s, 'tag', 'b').pk, true);
});

test('Mermaid', () => {
  const m = toMermaid(readSchema('create table u (id int primary key, p numeric(10,2)); create table "my o" (id int primary key, u_id int not null references u(id));'));
  assert.equal(m, 'erDiagram\n  u ||--o{ "my o" : "u_id"\n  u {\n    int id PK\n    numeric(10_2) p\n  }\n  "my o" {\n    int id PK\n    int u_id FK\n  }\n');
});

test('layout: no two tables overlap, whatever the links', () => {
  const chain = n => Array.from({ length: n }, (_, i) => `create table t${i} (id int primary key, a int references t${(i * 7 + 1) % n}(id), b int references t${Math.floor(i / 9)}(id), c int);`).join('');
  for (const sql of [...EXAMPLES.map(e => e[1]), chain(1), chain(3), chain(60), 'create table a (id int); create table b (id int); create table c (id int);']) {
    for (const down of [false, true]) {
      const s = readSchema(sql), card = cards(s.tables), placed = arrange(card, s.links, 1.5, down);
      const boxes = s.tables.map(x => ({ ...placed.pos.get(x.key), w: card.get(x.key).w, h: card.get(x.key).h }));
      boxes.forEach((p, i) => boxes.slice(i + 1).forEach(q => assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${JSON.stringify(p)} over ${JSON.stringify(q)}`)));
      assert.doesNotMatch(file(s, card, placed).svg, /NaN|undefined|Infinity/);
    }
  }
});

test('names from the SQL cannot become markup', () => {
  const s = readSchema('create table "<img src=x onerror=alert(1)>" ("<b>" int, "a""b" "<i>");');
  const card = cards(s.tables);
  assert.doesNotMatch(file(s, card, arrange(card, s.links)).svg, /<img|<b>|<i>/);
});
