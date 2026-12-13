# Run a recall check on a local pack

## Set up the inputs

Use a Knolo Box `files` export with text chunks. The [after directory](proof/after/) shows the required layout.

- `files.v5` holds the exported image.
- `pin.json` contains only its trusted `sha256` and `stateRoot`. Compare them with the publisher's pins before running. An adjacent pin file alone cannot authenticate a publisher.
- `policy.json` must permit the principal `box:reader` to query and read the relevant chunks. Use a pack you are allowed to read. Keep the publisher's access policy intact.

Copy [checks.json](checks.json) and replace the examples. Each entry supplies one normalized query, the exact source path stored in a Box chunk and a nonempty literal passage. Use unique lower-case IDs like `handoff-2`. Do not split a required passage across chunks.

```json
[
  {
    "id": "handoff",
    "query": "receipt export",
    "source": "handbook/handoff.md",
    "passage": "The query stays in the bundle."
  }
]
```

## Run it in a build

```sh
node src/check.mjs --pack proof/after --checks checks.json --hits 2 --bytes 412
```

Use the direct Node command for JSON on stdout. The MCP server logs to stderr. Defaults are one hit and 256 bytes per hit. The checker inspects the UTF-8 byte range in each verified result, excluding source and locator headers from the match. It never follows paths named in a chunk.

| Status | Meaning |
| --- | --- |
| `visible` | The sentence occurs in the returned body of the right page. Rank starts at one. |
| `source-missing` | No result belongs to the required page. The query may have returned zero hits. |
| `clipped` | A returned chunk contains the sentence beyond the displayed prefix. |
| `passage-missing` | The page appeared, but none of its returned chunks contain the sentence, even in the omitted suffix. |

Exit code **0** means every passage was visible. **1** means at least one was missing. **2** indicates a configuration, execution or integrity error. Change the example from 412 to 411 bytes to exercise exit code 1.

## Choose limits

```sh
node src/tune.mjs --pack proof/after --checks checks.json --hits 2 --bytes 512
```

Here the two options are upper bounds on an exploratory search. The default bounds are 8 hits and 4,096 bytes. The tuner measures the shortest prefix ending at the first complete match on each matching hit, including header bytes. A later hit can need fewer bytes. For each possible rank it takes the smallest available requirement per query, then the maximum across queries. It reports the pairs for which neither limit can be reduced without increasing the other.

The tuner chooses the smallest product of hits and bytes, preferring fewer hits on ties. This product bounds excerpt bytes per query. It excludes metadata, protocol overhead and tokenizer effects. The tuner reruns the selected settings on MCP, then lowers each limit by one independently to confirm the boundary. It exits 2 if the observed checks disagree with that prediction. It relies on stable ranked prefixes for a given image, query and policy. The estimates apply only within the exploratory bounds. If a sentence is already missing at the caps, it lists the affected IDs and exits 1.

## Save and replay evidence

Choose a new output directory. The following commands exercise all three CLI receipt operations.

```sh
node src/check.mjs --pack proof/after --checks checks.json --hits 2 --bytes 412 --record my-run
node src/check.mjs --pack proof/after --checks checks.json --hits 2 --bytes 412 --replay my-run
```

Recording uses `knolo receipt export --redact`, then `knolo receipt verify` and `knolo receipt cite` against the supplied image. Each bundle and the combined `results.json` are written locally. **Redaction removes caller details. Queries, principal, pins and excerpt text can still be sensitive.** Review the whole directory before sharing it. The default check prints just the pins, limits, IDs, statuses and ranks on success.

Replay verifies the recorded bundles, compares each plan, authorization decision, rank order and byte range with a fresh search, and matches the CLI output and recomputed grades to the saved report. New receipt IDs, times and durations can differ. A verified search can still return zero useful results.

## Rebuild the example

- `npm run demo` rebuilds the two images and checks fresh receipts against the nine expected outcomes.
- `npm run demo -- --record new-proof` creates a separate evidence tree with new receipt IDs. It will refuse an existing target directory.
- `npm run viewer` rebuilds the offline viewer from the example reports. It does not contact a server.
- `npm run verify` checks the committed images, export reports, policies, receipt bundles, search results, CLI output and viewer.

The builder copies only the Markdown files in `handbook/` and, for the second edition, the overlay in `changes/`. The build and server use temporary homes. Private scopes are empty. Box exports only the files scope. The single local path in each export report is stored relative to its image directory for portability.
