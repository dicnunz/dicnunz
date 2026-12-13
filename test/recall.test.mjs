import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { json, root, temporary, sha256 } from '../src/knolo.mjs';
import { bind, grade, validateSuite, budget } from '../src/recall.mjs';
import { run, passed } from '../src/run.mjs';
import { plans } from '../src/profiles.mjs';

const source = 'handbook/notes.md';
const check = { id: 'example', source, query: 'alpha', passage: 'the answer' };
function chunk(text, path = source, n = Infinity) {
  const bytes = Buffer.from('source: ' + path + '\nlocator: lines 1-2\n\n' + text);
  const end = Math.min(n, bytes.length);
  const objectId = sha256(bytes);
  return {
    item: { kind: 'chunk', bytes, meta: { path, locator: 'lines 1-2' } },
    hit: { objectId, start: 0, end, excerpt: bytes.subarray(0, end).toString() }
  };
}
function score(...chunks) {
  const objects = new Map(chunks.map(c => [c.hit.objectId, c.item]));
  return grade(check, chunks.map(c => c.hit), objects);
}

test('a valid source and a visible sentence must occur in the same result', () => {
  const other = chunk('the answer', 'handbook/other.md');
  assert.equal(score(other).status, 'source-missing');
  assert.equal(score(other, chunk('different')).status, 'passage-missing');
  assert.equal(score(other, chunk('the answer')).rank, 2);
  assert.equal(score().status, 'source-missing');
});
test('a later visible occurrence wins over a clipped occurrence', () => {
  const clipped = chunk('x'.repeat(150) + ' the answer', source, 80);
  assert.equal(score(clipped).status, 'clipped');
  assert.equal(score(clipped, chunk('the answer')).rank, 2);
});
test('a header alone cannot satisfy a required passage', () => {
  const { item, hit } = chunk('unrelated');
  const change = { ...check, passage: source };
  assert.equal(grade(change, [hit], new Map([[hit.objectId, item]])).status, 'passage-missing');
});
test('the visible boundary is measured in UTF-8 bytes including the header', () => {
  const text = 'café 🌍 / the answer';
  const full = chunk(text);
  const size = full.item.bytes.length;
  assert.equal(score(chunk(text, source, size - 1)).status, 'clipped');
  assert.equal(score(chunk(text, source, size)).status, 'visible');
  const split = full.item.bytes.indexOf(Buffer.from('🌍')) + 1;
  assert.throws(() => score(chunk(text, source, split)), /encoded data/i);
});
test('a live excerpt must equal its byte slice', () => {
  const bad = chunk('a different answer');
  bad.hit.excerpt = 'the answer';
  assert.throws(() => score(bad), /excerpt mismatch/);
  bad.hit.end += 1;
  assert.throws(() => score(bad), /Invalid search span/);
});
test('reject vacuous, duplicate, unnormalized and unsafe cases', () => {
  assert.throws(() => validateSuite([]));
  assert.throws(() => validateSuite([check, check]), /Duplicate/);
  for (const edit of [{ query: ' x ' }, { passage: '' }, { id: '../../x' },
    { source: ' ' }, { minimum: 2 }, { id: 'x/y' }, { id: 'con' }, { id: 'lpt2' }]) {
    assert.throws(() => validateSuite([{ ...check, ...edit }]));
  }
  assert.deepEqual(validateSuite([check]), [check]);
});
test('excerpt and result limits cannot silently widen', () => {
  for (const pair of [[0, 120], [1, 0], [1.1, 10], [1001, 4], [2, 65537], [NaN, 2]]) {
    assert.throws(() => budget(...pair));
  }
  assert.deepEqual(budget(1, 256), { hits: 1, bytes: 256 });
});

const archive = join(root, 'proof');
const fixture = join(archive, 'after');
const example = json(join(archive, 'both', 'handoff.receipt.json'));
const image = readFileSync(join(fixture, 'files.v5'));
const checks = json(join(root, 'checks.json'));
const live = { audit: example.receipt, hits: example.receipt.returned };

test('recorded receipts verify with the matching edition only', () => {
  assert.equal(verifyKnoloReceiptBundleV1(example, image).ok, true);
  const before = readFileSync(join(archive, 'before', 'files.v5'));
  assert.throws(() => verifyKnoloReceiptBundleV1(example, before), /digest mismatch/);
  const edited = Buffer.from(image);
  edited[edited.length - 1] ^= 1;
  assert.throws(() => verifyKnoloReceiptBundleV1(example, edited), /digest mismatch/);
});
test('reject the wrong case even when its receipt verifies', () => {
  assert.throws(() => bind(example, image, live, checks[1]), /Wrong query/);
});
test('reject a different returned range or rank order from the fresh run', () => {
  for (const edit of [r => r.pop(), r => r.reverse(), r => { r[0].end--; }]) {
    const altered = structuredClone(live.audit);
    edit(altered.returned);
    assert.throws(() => bind(example, image, { ...live, audit: altered }, checks[0]), /Live returned/);
  }
});
test('replaying an intact same-query receipt at another limit fails', () => {
  const smaller = json(join(archive, 'revised', 'handoff.receipt.json'));
  assert.throws(() => bind(smaller, image, live, checks[0]), /Live queryResult/);
});
test('every saved citation refers to the exact file and omits caller details', () => {
  for (const [profile] of plans) {
    const results = json(join(archive, profile, 'results.json'));
    assert.deepEqual(results.results.map(r => r.id), checks.map(c => c.id));
    for (const row of results.results) {
      const bundle = readFileSync(join(archive, profile, row.id + '.receipt.json'));
      const data = JSON.parse(bundle);
      assert.equal(row.cite.bundleSha256, 'sha256-' + sha256(bundle));
      assert.equal(data.redacted.caller, true);
      assert.ok(!('caller' in data.receipt));
      assert.equal(row.cite.pack.byteSha256, results.pin.sha256);
      assert.equal(row.cite.pack.stateRoot, results.pin.stateRoot);
    }
  }
});
test('refuse to replace an existing evidence directory', async () => {
  await temporary(async dir => {
    const file = join(dir, 'untouched');
    writeFileSync(file, 'original');
    assert.throws(() => run({ pack: fixture, checks, hits: 2, bytes: 512, record: dir }), /EEXIST/);
    assert.equal(readFileSync(file, 'utf8'), 'original');
  });
});
test('reject an unexpected input pin before opening a server', async () => {
  await temporary(async dir => {
    cpSync(fixture, dir, { recursive: true });
    writeFileSync(join(dir, 'pin.json'), '{}');
    assert.throws(() => run({ pack: dir, checks, hits: 1, bytes: 256 }), /Unexpected image pin/);
  });
});
test('the same image changes from miss to pass over real MCP stdio', async () => {
  const misses = await run({ pack: fixture, checks, hits: 1, bytes: 256 });
  assert.equal(passed(misses), false);
  assert.deepEqual(misses.results.map(r => r.status), ['source-missing', 'clipped', 'visible']);
  const full = await run({ pack: fixture, checks, hits: 2, bytes: 512 });
  assert.equal(passed(full), true);
  assert.deepEqual(full.results.map(r => r.rank), [2, 1, 1]);
  assert.deepEqual(full.pin, misses.pin);
});
test('an empty search can have a valid receipt and still fail the recall check', async () => {
  await temporary(async dir => {
    const options = {
      pack: fixture, hits: 1, bytes: 256,
      checks: [{ ...checks[0], query: 'quokka' }]
    };
    const record = join(dir, 'saved evidence');
    const report = await run({ ...options, record });
    assert.equal(report.results[0].verify.ok, true);
    assert.equal(report.results[0].status, 'source-missing');
    assert.deepEqual(report.results[0].excerpts, []);
    assert.equal(passed(report), false);
    assert.deepEqual(await run({ ...options, replay: record }), report);
    report.results[0].status = 'visible';
    writeFileSync(join(record, 'results.json'), JSON.stringify(report));
    await assert.rejects(run({ ...options, replay: record }), /saved report differs/);
  });
});
