// Compile an offline inspection aid from the same files the CLI replays.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { json, root } from './knolo.mjs';
import { plans } from './profiles.mjs';

const contents = file => readFileSync(join(root, file), 'utf8');
const profiles = plans.map(([name]) => name);
const checks = json(join(root, 'checks.json'));
const runs = profiles.map(name => json(join(root, 'proof', name, 'results.json')));
const template = contents('src/viewer.html');
const data = JSON.stringify({ checks, runs }).replaceAll('<', '\\u003c');
const output = template.replace('<!--evidence-->', () => data);
if (process.argv.includes('--check')) {
  assert.ok(contents('viewer.html') === output, 'Viewer is stale. Run npm run viewer.');
  console.log('Offline report matches all saved results.');
} else {
  writeFileSync(join(root, 'viewer.html'), output);
}
