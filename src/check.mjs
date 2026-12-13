import { parseArgs } from 'node:util';
import { json } from './knolo.mjs';
import { passed, run } from './run.mjs';

const usage = 'node src/check.mjs --pack DIRECTORY --checks FILE [--hits 1] [--bytes 256] [--record NEW_DIRECTORY | --replay DIRECTORY]';
try {
  const { values } = parseArgs({
    options: {
      pack: { type: 'string' }, checks: { type: 'string' },
      hits: { type: 'string', default: '1' }, bytes: { type: 'string', default: '256' },
      record: { type: 'string' }, replay: { type: 'string' }, help: { type: 'boolean' }
    }
  });
  if (values.help) {
    console.log(usage);
  } else {
    if (!values.pack || !values.checks) throw new Error(usage);
    const result = await run({
      ...values, checks: json(values.checks), hits: Number(values.hits), bytes: Number(values.bytes)
    });
    // Default console output deliberately omits excerpt text.
    const results = result.results.map(({ id, status, rank }) => ({ id, status, rank }));
    console.log(JSON.stringify({ ...result, results }, null, 2));
    process.exitCode = passed(result) ? 0 : 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
