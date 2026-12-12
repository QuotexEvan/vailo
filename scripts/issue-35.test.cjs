// node --test scripts/issue-35.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Exercise the actual TS helpers without a Metro server or a live Supabase project.
function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  Function('exports', 'require', js)(exports, (name) => {
    assert.ok(imports[name], 'Unexpected dependency ' + name);
    return imports[name];
  });
  return exports;
}

const format = load('src/lib/format.ts');
const { describeEdit, reconfirmHoursLeft } = load('src/lib/event.ts', { './format': format });
const { fetchCover } = load('supabase/functions/share/cover.ts');
const project = 'https://treks.example';
const cover = project + '/storage/v1/object/public/covers/00000000-0000-4000-8000-000000000001/12345.jpg';

test('Nepal midnight changes both clock and calendar day', () => {
  assert.equal(format.nepalDay(new Date('2026-12-11T18:14:59.999Z')), '2026-12-11');
  assert.equal(format.nepalDay(new Date('2026-12-11T18:15:00Z')), '2026-12-12');
  assert.equal(format.clock('2026-12-11T18:15:00Z'), '12:00 AM');
});

test('departure and the 24-hour limit are independent cutoffs', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-11T18:15:00Z'));
  assert.equal(reconfirmHoursLeft('2026-12-11T18:10:00Z', '2026-12-12'), 0);
  assert.equal(reconfirmHoursLeft('2026-12-10T18:15:00Z', '2026-12-20'), 0);
  assert.equal(reconfirmHoursLeft('2026-12-10T19:15:00Z', '2026-12-20'), 1);
});

test('the warning compares each active member with their last accepted cost', () => {
  const member = { user_id: 'first', status: 'going', agreed_budget_usd: 100 };
  const later = { user_id: 'second', status: 'going', agreed_budget_usd: 110 };
  const plan = { host_id: 'host', budget_usd: 100, memberships: [member] };
  assert.equal(describeEdit(plan, { ...plan, budget_usd: 110 }).big.length, 0);
  const edited = { ...plan, budget_usd: 110, memberships: [member, later] };
  assert.equal(describeEdit(edited, { ...edited, budget_usd: 121 }).big.length, 1);
  assert.equal(describeEdit({ ...edited, memberships: [later, { ...member, status: 'left' }] },
    { ...edited, budget_usd: 121 }).big.length, 0);
});

test('share covers outside the configured bucket never call fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network request'));
  for (const value of [cover.replace(project, 'https://other.example'), cover + '?download=1',
    cover.replace('/covers/', '/posts/'), cover.replace('.jpg', '.svg'), project + '/other']) {
    assert.equal(await fetchCover(value, project), null);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('share covers require both image headers and bytes and cap chunked bodies', async (t) => {
  let body = new Uint8Array([255, 216, 255, 224]);
  let type = 'image/jpeg';
  t.mock.method(globalThis, 'fetch', (_url, options) => {
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal);
    return new Response(body, { headers: { 'content-type': type } });
  });
  assert.deepEqual((await fetchCover(cover, project)).bytes, body);
  type = 'text/html';
  assert.equal(await fetchCover(cover, project), null);
  type = 'image/jpeg';
  body = new Uint8Array([60, 104, 49, 62]);
  assert.equal(await fetchCover(cover, project), null);
  body = new Uint8Array(5 * 1024 * 1024 + 1);
  body.set([255, 216, 255]);
  assert.equal(await fetchCover(cover, project), null);
});

// Chats load the newest page and step back on request (QA report: messages after 500).
const messages = load('src/lib/messages.ts');
const PAGE = messages.MESSAGE_PAGE;
function thread(n, stamp = (i) => new Date(Date.UTC(2026, 11, 1) + i * 1000).toISOString()) {
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, user_id: 'qa', body: 'Line ' + (i + 1), created_at: stamp(i) }));
}
// Behaves like the PostgREST query: created_at <= at, newest first by time then id, limited.
function server(rows) {
  const calls = [];
  const page = async (at, limit) => {
    calls.push({ at, limit });
    return rows.filter((m) => at == null || m.created_at <= at).sort((a, b) => -messages.byTime(a, b)).slice(0, limit);
  };
  return { page, calls };
}
async function readAll(rows) {
  const { page } = server(rows);
  let shown = await messages.latestMessages(page, undefined);
  let more = shown.length >= PAGE;
  // A page that only returns messages already shown would never finish; fail instead of hanging.
  for (let pages = 0; more; pages++) {
    assert.ok(pages < Math.ceil(rows.length / PAGE) + 2, 'Earlier pages stopped making progress');
    ({ messages: shown, more } = await messages.olderMessages(page, shown));
  }
  return shown;
}

test('a fresh load shows the newest page of a 750-message chat, oldest first', async () => {
  const { page, calls } = server(thread(750));
  const shown = await messages.latestMessages(page, undefined);
  assert.equal(shown.length, PAGE);
  assert.deepEqual([shown[0].id, shown.at(-1).id], [551, 750]);
  assert.deepEqual(calls, [{ at: null, limit: PAGE }]);
});

test('loading earlier pages reaches the first message with no gaps or repeats', async () => {
  for (const n of [PAGE - 1, PAGE, PAGE + 1, 750]) {
    assert.deepEqual((await readAll(thread(n))).map((m) => m.id), thread(n).map((m) => m.id), n + ' messages');
  }
});

test('messages sharing a timestamp across a page boundary are neither lost nor repeated', async () => {
  // Groups of seven share a second, and 300 in the middle share one timestamp.
  const second = (i) => (i < 200 ? Math.floor(i / 7) : i < 500 ? 29 : 30 + Math.floor((i - 500) / 7));
  const stamp = (i) => new Date(Date.UTC(2026, 11, 1) + second(i) * 1000).toISOString();
  const rows = thread(750, stamp);
  assert.deepEqual((await readAll(rows)).map((m) => m.id), rows.map((m) => m.id));
});

test('a refresh keeps earlier pages and adds new messages; after a long gap only the newest page stays', async () => {
  const rows = thread(750);
  const first = server(rows);
  const loaded = (await messages.olderMessages(first.page, await messages.latestMessages(first.page, undefined))).messages;
  assert.equal(loaded[0].id, 351);
  const later = [...rows, ...thread(760).slice(750)];
  const refreshed = await messages.latestMessages(server(later).page, loaded);
  assert.deepEqual([refreshed[0].id, refreshed.at(-1).id, refreshed.length], [351, 760, 410]);
  const muchLater = [...rows, ...thread(1200).slice(750)];
  const reset = await messages.latestMessages(server(muchLater).page, loaded);
  assert.deepEqual([reset[0].id, reset.at(-1).id], [1001, 1200]);
});

test('a message still sending stays at the end while earlier pages load', async () => {
  const { page } = server(thread(750));
  const shown = await messages.latestMessages(page, undefined);
  const pending = { id: -1, user_id: 'qa', body: 'sending', created_at: new Date().toISOString(), pending: true };
  const { messages: next } = await messages.olderMessages(page, [...shown, pending]);
  assert.equal(next.at(-1), pending);
  assert.equal(next.length, 2 * PAGE + 1);
});
