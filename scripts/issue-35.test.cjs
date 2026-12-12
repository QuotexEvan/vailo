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
