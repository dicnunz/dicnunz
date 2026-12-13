import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { exportReceipt, inspect, json, searchAll, temporary, verifyAndCite, writeJson } from './knolo.mjs';
import { bind, grade, validateSuite, budget } from './recall.mjs';

export function run({ pack, checks, hits, bytes, record, replay }) {
  validateSuite(checks);
  const limits = budget(hits, bytes);
  assert.ok(!(record && replay), 'Choose either record or replay');
  pack = resolve(pack);
  const file = join(pack, 'files.v5');
  const data = inspect(file);
  assert.deepEqual(json(join(pack, 'pin.json')), data.pin, 'Unexpected image pin');
  const objects = new Map(data.image.objects.map(item => [item.id, item]));
  const directory = record || replay;
  if (record) mkdirSync(record, { mode: 0o700 });

  return temporary(async dir => {
    const searches = await searchAll(dir, pack, data.pin, limits, checks);
    const results = searches.map((live, index) => {
      const check = checks[index];
      const path = resolve(directory || dir, check.id + '.receipt.json');
      if (!replay) exportReceipt(dir, live.id, path);
      const bundle = json(path);
      const verified = bind(bundle, data.bytes, live, check);
      assert.ok(live.hits.length <= limits.hits, 'Server exceeded result limit');
      assert.ok(live.hits.every(hit => hit.end - hit.start <= limits.bytes),
        'Server exceeded excerpt limit');
      const result = grade(check, live.hits, objects);
      if (!directory) return result;
      const output = verifyAndCite(dir, path, file);
      assert.deepEqual(output.verify, verified, 'CLI and core disagree on the receipt');
      return { ...result, ...output };
    });
    const report = { pin: data.pin, limits, results };
    if (record) writeJson(join(record, 'results.json'), report);
    if (replay) assert.deepEqual(json(join(replay, 'results.json')), report,
      'The saved report differs from the replay');
    return report;
  });
}

export function passed(report) {
  return report.results.every(result => result.status === 'visible');
}

export function line({ limits, results }) {
  return [String(limits.hits).padStart(4), String(limits.bytes).padStart(5),
    ...results.map(row => (row.rank ? 'visible #' + row.rank : row.status).padEnd(16))].join('   ').trimEnd();
}
