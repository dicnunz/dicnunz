import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mountKnowledgeImageV5, verifyKnowledgeImageV5 } from '@knolo/core';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const json = file => JSON.parse(readFileSync(file, 'utf8'));
export const writeJson = (file, value) =>
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
export const sha256 = data => createHash('sha256').update(data).digest('hex');

const bin = (pkg, exe) => join(root, 'node_modules', '@knolo', pkg, 'bin', exe + '.mjs');
const cli = bin('cli', 'knolo');
const box = bin('box', 'knolo-box');
const mcp = bin('mcp', 'knolo-mcp');

export async function temporary(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'knolo recall '));
  try { return await fn(dir); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

// Do not discover skills, tokens or audit logs from the operator's home.
function env(dir) {
  const result = { HOME: dir, USERPROFILE: dir, TMPDIR: dir, TEMP: dir, TMP: dir };
  for (const key of ['PATH', 'SystemRoot', 'WINDIR']) {
    if (process.env[key]) result[key] = process.env[key];
  }
  return result;
}

function run(dir, script, args) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: dir, env: env(dir), encoding: 'utf8', timeout: 30_000,
    stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024
  });
}

export function inspect(file) {
  const bytes = readFileSync(file);
  verifyKnowledgeImageV5(bytes);
  const image = mountKnowledgeImageV5(bytes);
  const pin = { sha256: sha256(bytes), stateRoot: image.stateRoot };
  return { bytes, image, pin };
}

export function build(dir, out) {
  const output = join(dir, 'built');
  const config = join(dir, 'box.json');
  writeJson(config, {
    output, grokHome: dir, agents: ['reader'], agentId: 'reader',
    scopes: {
      files: { roots: [join(dir, 'handbook')] },
      skills: { roots: [] }, memory: { roots: [] }, transcripts: { roots: [] }
    }
  });
  run(dir, box, ['build', '--config', config]);
  const pins = json(join(output, 'pins.json'));
  assert.deepEqual(pins.skipped, [], 'Box skipped a source');
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  const exported = join(dir, 'export');
  run(dir, box, ['export', '--config', config, '--scope', 'files',
    '--out', exported, '--license', 'Apache-2.0']);
  const report = json(join(exported, 'export-report.json'));
  assert.ok(report.ok && !report.findings.length && !report.overrides.length);
  assert.equal(report.images.length, 1);
  mkdirSync(out);
  // The original export report embeds a machine-local absolute path.
  report.images[0].path = 'files.v5';
  writeJson(join(out, 'export-report.json'), report);
  copyFileSync(join(exported, 'files.v5'), join(out, 'files.v5'));
  const { pin } = inspect(join(out, 'files.v5'));
  const { sha256, stateRoot } = pins.scopes.files;
  assert.deepEqual(pin, { sha256, stateRoot });
  writeJson(join(out, 'pin.json'), pin);
  writeJson(join(out, 'policy.json'), json(join(output, 'policy.json')));
}

// A mount has one image, one reader, no sources, and no automatic rebuild.
export async function searchAll(dir, pack, pin, budget, checks) {
  const config = join(dir, 'mcp.json');
  const auditDir = join(dir, 'audit');
  writeJson(config, {
    agentId: 'reader', auditDir, maxHits: budget.hits, maxExcerptBytes: budget.bytes,
    mounts: [{
      id: 'files', path: join(pack, 'files.v5'), policyPath: join(pack, 'policy.json'),
      ...pin, agents: ['reader'], principal: 'box:reader'
    }]
  });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [mcp, '--config', config], cwd: dir, env: env(dir)
  });
  const client = new Client({ name: 'knolo-recall-check', version: '1.0.0' });
  const results = [];
  try {
    await client.connect(transport, { timeout: 15_000 });
    for (const check of checks) {
      const response = await client.callTool({
        name: 'knolo_search', arguments: { query: check.query, limit: budget.hits }
      }, { timeout: 15_000 });
      if (response.isError) throw new Error(response.content[0].text);
      const result = response.structuredContent ?? JSON.parse(response.content[0].text);
      assert.equal(result.receipts.length, 1, 'Need exactly one query receipt');
      const id = result.receipts[0].receiptId;
      assert.match(id, /^qr_[0-9a-f]{24}$/);
      results.push({ id, hits: result.hits, audit: json(join(auditDir, id + '.json')) });
    }
  } finally {
    await client.close();
  }
  return results;
}

export function exportReceipt(dir, id, bundle) {
  run(dir, cli, ['receipt', 'export', id, '--config', join(dir, 'mcp.json'),
    '--redact', '--out', bundle]);
}

export function verifyAndCite(dir, bundle, file) {
  const call = action => JSON.parse(run(dir, cli, ['receipt', action, bundle, '--pack', file]));
  return { verify: call('verify'), cite: call('cite') };
}
