import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { json } from './knolo.mjs';
import { estimate } from './limits.mjs';
import { passed, run } from './run.mjs';

const usage = 'node src/tune.mjs --pack DIRECTORY --checks FILE [--hits 8] [--bytes 4096]';
try {
  const { values } = parseArgs({
    options: {
      pack: { type: 'string' }, checks: { type: 'string' }, help: { type: 'boolean' },
      hits: { type: 'string', default: '8' }, bytes: { type: 'string', default: '4096' }
    }
  });
  if (values.help) {
    console.log(usage);
  } else {
    if (!values.pack || !values.checks) throw new Error(usage);
    const inputs = { pack: values.pack, checks: json(values.checks) };
    const probe = await run({ ...inputs, hits: Number(values.hits), bytes: Number(values.bytes) });
    const estimateResult = estimate(probe, inputs.checks);
    const { selected } = estimateResult;
    const trials = [];
    if (selected) {
      async function confirm(limits, shouldPass) {
        const report = await run({ ...inputs, ...limits });
        assert.deepEqual(report.pin, probe.pin, 'Pack changed during tuning');
        assert.equal(passed(report), shouldPass, 'Observed results disagree with the prefix estimate');
        const misses = report.results.filter(row => !row.rank).map(row => row.id);
        trials.push({ ...limits, misses });
      }
      await confirm(selected, true);
      if (selected.hits > 1) await confirm({ ...selected, hits: selected.hits - 1 }, false);
      if (selected.bytes > 1) await confirm({ ...selected, bytes: selected.bytes - 1 }, false);
    }
    console.log(JSON.stringify({ pin: probe.pin, caps: probe.limits, ...estimateResult, trials }, null, 2));
    process.exitCode = selected ? 0 : 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
