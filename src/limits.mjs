import assert from 'node:assert/strict';

// A row can have more than one matching chunk. A later hit may put the
// sentence closer to the beginning of a chunk and use fewer bytes.
export function choices(row, check) {
  assert.equal(row.id, check.id);
  return row.excerpts.filter(hit => hit.visible).map(({ rank, excerpt }) => {
    const start = excerpt.indexOf(check.passage, excerpt.indexOf('\n\n') + 2);
    assert.ok(start >= 0);
    const bytes = Buffer.byteLength(excerpt.slice(0, start + check.passage.length));
    return { hits: rank, bytes };
  });
}

// Sweep the ranks. At a given rank each query can use its shortest prefix
// so far. Their maximum is the smallest common byte limit at that rank.
// Keep a higher hit limit only when it reduces that common limit.
export function frontier(rows) {
  assert.ok(rows.length > 0);
  const events = new Map();
  rows.forEach((row, index) => {
    for (const { hits, bytes } of row) {
      if (!events.has(hits)) events.set(hits, []);
      events.get(hits).push({ index, bytes });
    }
  });
  const needs = rows.map(() => Infinity);
  const options = [];
  let best = Infinity;
  for (const hits of [...events.keys()].sort((a, b) => a - b)) {
    for (const { index, bytes } of events.get(hits)) {
      needs[index] = Math.min(needs[index], bytes);
    }
    const bytes = needs.reduce((a, b) => Math.max(a, b));
    if (bytes < best) {
      options.push({ hits, bytes });
      best = bytes;
    }
  }
  return options;
}

export function estimate(report, checks) {
  const rows = report.results.map((row, i) => choices(row, checks[i]));
  const options = frontier(rows);
  // Minimize the worst-case excerpt bytes per query, breaking ties by rank.
  const selected = options.reduce((best, o) =>
    !best || o.hits * o.bytes < best.hits * best.bytes ? o : best, null);
  const missing = checks.filter((_, i) => !rows[i].length).map(c => c.id);
  return { options, selected, missing };
}
