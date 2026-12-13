import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { choices, estimate, frontier } from '../src/limits.mjs';
import { json, root } from '../src/knolo.mjs';
import { run } from '../src/run.mjs';

const checks = json(join(root, 'checks.json'));
const saved = profile => json(join(root, 'proof', profile, 'results.json'));

test('a prefix includes the whole UTF-8 sentence, ignores the header and any later repetition', () => {
  const passage = 'café';
  const header = 'source: café\nlocator: lines 1-2\n\n';
  const prefix = header + '🌏 ' + passage;
  const row = { id: 'a', excerpts: [
    { rank: 1, visible: false, excerpt: passage },
    { rank: 2, visible: true, excerpt: prefix + ' and café' }
  ] };
  assert.deepEqual(choices(row, { id: 'a', passage }), [{ hits: 2, bytes: Buffer.byteLength(prefix) }]);
});

test('the rank sweep matches an exhaustive search over 4,096 pairs of result lists', () => {
  function decode(code) {
    const rows = [];
    for (let hits = 1; hits <= 3; hits++) {
      const bytes = code % 4;
      if (bytes) rows.push({ hits, bytes });
      code = Math.floor(code / 4);
    }
    return rows;
  }
  for (let n = 0; n < 4096; n++) {
    const rows = [decode(n), decode(Math.floor(n / 64))];
    const want = [];
    for (let hits = 1; hits <= 3; hits++) {
      for (let bytes = 1; bytes <= 3; bytes++) {
        const fits = item => item.hits <= hits && item.bytes <= bytes;
        if (rows.every(row => row.some(fits)) && !want.some(fits)) want.push({ hits, bytes });
      }
    }
    assert.deepEqual(frontier(rows), want);
  }
});

test('a missing passage prevents a recommendation within the search caps', () => {
  assert.deepEqual(estimate(saved('revised'), checks),
    { options: [], selected: null, missing: ['handoff', 'freshness'] });
  assert.deepEqual(estimate(saved('original'), checks).selected, { hits: 1, bytes: 192 });
});

test('the estimated limit passes on real MCP and each smaller neighbor loses a different page', async () => {
  const { selected } = estimate(saved('both'), checks);
  assert.deepEqual(selected, { hits: 2, bytes: 412 });
  async function missing(limits) {
    const report = await run({ pack: join(root, 'proof', 'after'), checks, ...limits });
    return report.results.filter(row => !row.rank).map(row => row.id);
  }
  assert.deepEqual(await missing(selected), []);
  assert.deepEqual(await missing({ hits: 1, bytes: 412 }), ['handoff']);
  assert.deepEqual(await missing({ hits: 2, bytes: 411 }), ['freshness']);
});
