# Knolo Recall Check

**Did the sentence you needed reach the agent?** This small regression test runs real Knolo searches against two editions of a publishing handbook. All 27 receipts verify. After two ordinary edits, the same search settings deliver only one of three required passages.

Download [viewer.html](viewer.html) and open it offline. Select **2 hits**, then switch between **411** and **412** bytes. Watch the final period appear. Select **receipt export** and switch back to one hit to see a different failure.

## Reproduce it

Use Node.js 22.13+ and npm. Only dependency installation needs network access. No API keys, model, account or running server are required.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
npm run tune -- --pack proof/after --checks checks.json --hits 2 --bytes 512
```

The tests include 4,096 comparisons against a brute-force search. Verification rebuilds both V5 images byte for byte with Knolo Box 0.1.2, mounts each over MCP 0.2.4 on stdio and checks the CLI 6.2.11 verification and citation output against fresh searches. The viewer displays saved results and is checked for drift.

## What changed

The [original handbook](handbook/) has five short pages. The [edits](changes/) add a competing export guide and lengthen the introduction to the freshness guide. The citation page acts as a control.

| Pack and evidence | Max hits | Bytes per hit | Export advice | Freshness command | Citation caveat |
| --- | ---: | ---: | --- | --- | --- |
| [Original](proof/original/results.json) | 1 | 256 | Hit 1 | Hit 1 | Hit 1 |
| [Revised](proof/revised/results.json) | 1 | 256 | Page absent | Clipped | Hit 1 |
| [More hits](proof/more-hits/results.json) | 2 | 256 | Hit 2 | Clipped | Hit 1 |
| [More bytes](proof/more-bytes/results.json) | 1 | 512 | Page absent | Hit 1 | Hit 1 |
| [Both](proof/both/results.json) | 2 | 512 | Hit 2 | Hit 1 | Hit 1 |
| [Below both limits](proof/below-both/results.json) | 1 | 411 | Page absent | Clipped | Hit 1 |
| [One byte short](proof/short/results.json) | 2 | 411 | Hit 2 | Clipped | Hit 1 |
| [One hit short](proof/narrow/results.json) | 1 | 412 | Page absent | Hit 1 | Hit 1 |
| [Smallest passing pair](proof/tuned/results.json) | 2 | 412 | Hit 2 | Hit 1 | Hit 1 |

A check requires the exact sentence in the returned body of its specified page. The full stop matters because the [checks](checks.json) require it. A receipt establishes search integrity. It cannot establish truth, authorship or whether an agent used the passage correctly.

## Inspect one receipt

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/tuned/freshness.receipt.json --pack proof/after/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/tuned/freshness.receipt.json --pack proof/after/files.v5
```

The [portable bundle](proof/tuned/freshness.receipt.json) and [CLI output](proof/tuned/results.json) travel with the pack. See [the usage notes](USAGE.md) to test your own pack, find suitable limits or record new receipts.

## Image pins

```text
proof/before/files.v5
sha256     a6ab47d6823011d21afa086f6c5e19b811e2582d8e7a7f78e6c84cf136456abc
stateRoot  sha256-19f23f9eb44b5a0e63ac55bd20c580a734ce93072081d35595543f37ed226016

proof/after/files.v5
sha256     16a4aa2671c97aa4a74d239c595d8c394951cc8ac1c9ed463a65042d9a482c37
stateRoot  sha256-d2afb2d22f750e25266a84c2225f0fb50652322487a9f1b413cbf6d5d67ebb28
```

## License and provenance

[Apache-2.0](LICENSE) covers the code, original handbook, images and example evidence. OpenAI Codex generated and tested this project for [Knolo challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). The handbook explains behavior documented in the upstream [Box README](https://github.com/HiveForensics-AI/knolo-core/blob/4040c3b710ed545d93dd2cea8d6ebaf9521fc684/packages/box/README.md), [pack and mount guide](https://github.com/HiveForensics-AI/knolo-core/blob/4040c3b710ed545d93dd2cea8d6ebaf9521fc684/docs/guides/pack-share-mount.md), [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/4040c3b710ed545d93dd2cea8d6ebaf9521fc684/docs/guides/receipt-bundle.md) and [verified answer guide](https://github.com/HiveForensics-AI/knolo-core/blob/4040c3b710ed545d93dd2cea8d6ebaf9521fc684/docs/guides/verified-answer.md).
