import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build, json, root, temporary } from './knolo.mjs';
import { line, run } from './run.mjs';
import { plans } from './profiles.mjs';

const checks = json(join(root, 'checks.json'));
const total = checks.length * plans.length;

function buildEditions(out) {
  return temporary(async scratch => {
    for (const edition of ['before', 'after']) {
      const dir = join(scratch, edition);
      const pages = join(dir, 'handbook');
      mkdirSync(pages, { recursive: true });
      const folders = edition === 'before' ? ['handbook'] : ['handbook', 'changes'];
      for (const folder of folders) {
        const from = join(root, folder);
        for (const entry of readdirSync(from, { withFileTypes: true })) {
          assert.ok(entry.isFile() && entry.name.endsWith('.md'), 'Expected only guide pages');
          copyFileSync(join(from, entry.name), join(pages, entry.name));
        }
      }
      build(dir, join(out, edition));
    }
  });
}

async function demo(tmp) {
  const { values } = parseArgs({
    options: { record: { type: 'string' }, verify: { type: 'boolean' } }
  });
  const { record, verify } = values;
  assert.ok(!(record && verify), 'Choose --record or --verify');
  const archive = record ? resolve(record) : join(root, 'proof');
  if (record) mkdirSync(archive);
  await buildEditions(record ? archive : tmp);
  if (!record) {
    for (const pack of ['before', 'after']) {
      for (const file of ['files.v5', 'pin.json', 'policy.json', 'export-report.json']) {
        const actual = readFileSync(join(tmp, pack, file));
        assert.ok(actual.equals(readFileSync(join(archive, pack, file))), pack + '/' + file + ' changed');
      }
    }
    console.log('Both images rebuilt byte for byte.');
  }
  console.log('                hits   bytes   ' + checks.map(c => c.id.padEnd(16)).join('   ').trimEnd());
  for (const [name, edition, hits, bytes, expected] of plans) {
    const dir = join(archive, name);
    const report = await run({
      pack: join(archive, edition), checks, hits, bytes,
      record: record && dir, replay: verify && dir
    });
    console.log(name.padEnd(15), line(report));
    assert.deepEqual(report.results.map(row => row.status), expected, name);
    if (hits === 2) assert.equal(report.results[0].rank, 2);
  }
  console.log('All ' + total + ' searches verified. Both limits matter.');
  if (verify) console.log('Saved CLI verification and citation output matched all ' + total + ' fresh replays.');
}

await temporary(demo);
