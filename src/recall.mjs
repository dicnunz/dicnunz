import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';

export function validateSuite(checks) {
  assert.ok(Array.isArray(checks) && checks.length, 'Need at least one check');
  const ids = new Set();
  for (const check of checks) {
    assert.deepEqual(Object.keys(check).sort(), ['id', 'passage', 'query', 'source']);
    assert.match(check.id, /^[a-z][a-z0-9-]{0,63}$/, 'Use a short lower-case check ID');
    assert.doesNotMatch(check.id, /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/, 'Reserved file name');
    assert.ok(!ids.has(check.id), 'Duplicate check ID: ' + check.id);
    ids.add(check.id);
    for (const key of ['query', 'source', 'passage']) {
      assert.ok(typeof check[key] === 'string' && check[key].trim(), 'Empty ' + key);
    }
    assert.equal(check.query, check.query.normalize('NFKC').trim().replace(/\s+/gu, ' '),
      'Use the normalized query so it matches the receipt verbatim');
  }
  return checks;
}

export function budget(hits, bytes) {
  assert.ok(Number.isSafeInteger(hits) && hits >= 1 && hits <= 1000, 'Expected 1–1000 hits');
  assert.ok(Number.isSafeInteger(bytes) && bytes >= 1 && bytes <= 65536, 'Expected 1–65536 bytes');
  return { hits, bytes };
}

// Resolve the actual byte range returned by the server. A match in an omitted
// suffix, a citation header, or a different page must never pass this check.
export function grade(check, hits, objects) {
  const excerpts = hits.map(({ objectId, start, end, excerpt }, index) => {
    const item = objects.get(objectId);
    assert.equal(item?.kind, 'chunk', 'Unknown returned chunk');
    assert.ok(Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
      start === 0 && end > 0 && end <= item.bytes.length, 'Invalid search span');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    assert.equal(excerpt, decoder.decode(item.bytes.subarray(start, end)), 'Live excerpt mismatch');
    const full = decoder.decode(item.bytes);
    const headerEnd = full.indexOf('\n\n');
    assert.ok(headerEnd >= 0 && full.startsWith('source: ' + item.meta.path + '\n'),
      'Expected a Knolo Box files chunk with a source header');
    const { path: source, locator } = item.meta;
    const matchingSource = source === check.source;
    const bodyOffset = headerEnd + 2;
    const visible = matchingSource && excerpt.slice(bodyOffset).includes(check.passage);
    const clipped = matchingSource && !visible && full.slice(bodyOffset).includes(check.passage);
    return { rank: index + 1, source, locator, start, end, excerpt, visible, clipped };
  });
  const visible = excerpts.find(hit => hit.visible);
  const status = visible ? 'visible'
    : excerpts.some(hit => hit.clipped) ? 'clipped'
    : excerpts.some(hit => hit.source === check.source) ? 'passage-missing'
    : 'source-missing';
  return { id: check.id, status, rank: visible?.rank ?? null, excerpts };
}

// The CLI verifies the recorded search plan against the pack. Tie that proof
// to THIS test by checking its query, principal and spans against a fresh run.
// A receipt ID, timestamp and elapsed time naturally change on each replay.
export function bind(bundle, bytes, live, check) {
  const verified = verifyKnoloReceiptBundleV1(bundle, bytes);
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.principal, 'box:reader');
  assert.equal(verified.redactedCaller, true);
  assert.equal(bundle.receipt.query, check.query, 'Wrong query for ' + check.id);
  for (const key of ['imageId', 'query', 'queryResult', 'authorization', 'returned', 'hitCount', 'match']) {
    assert.ok(isDeepStrictEqual(bundle.receipt[key], live.audit[key]),
      'Live ' + key + ' disagrees with saved evidence for ' + check.id);
  }
  const spans = live.hits.map(({ objectId, start, end }) => ({ objectId, start, end }));
  assert.deepEqual(spans, bundle.receipt.returned, 'Search result differs from receipt');
  return verified;
}
