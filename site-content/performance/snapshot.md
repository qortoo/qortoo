### December 2026 snapshot study

This Rust SDK study compares Bitcode with and without Zstd level 1. All data comes from release builds on one Apple M4 Pro running macOS 27.2.1 and Rust 1.97.1. The download includes raw samples, summaries, exact revisions, and commands. It also includes the full Bitcode and Postcard matrix with one and four concurrent readers. [Download the December 5, 2026 study](/generated/benchmarks/snapshot-2026-12-05.zip) · [Measurement guide](https://github.com/qortoo/qortoo-bench/blob/604e9c90afd870de697a51c997534d5d3a8da379/docs/snapshot-measurement.md)

#### New subscription

The study starts each Map with 20,000 keys and deletes half. Both cases have the same 10,000 live keys. A read-only subscriber that has yet to report progress keeps the 10,000 deletion records (tombstones) in the server's snapshot. In the other case, the subscriber reports its progress and the server's garbage collector removes the records before timing begins.

- **Deletion records make new subscriptions slower.** Without compression, keeping 10,000 deletion records increased the Map frame size by about 11%. Median sync time was 4.15–4.48 ms after collection and 7.84–8.30 ms with the records still present.
- **Compression savings depend on the payload.** After collection, Zstd1 reduced the Map frame by about 99% for repeated JSON and 29% for pseudorandom JSON. For pseudorandom JSON, the median local sync time rose from 4.15–4.33 ms to 6.48–6.56 ms.
- **The Counter frame grew with compression.** Zstd1 increased it from 33 to 46 bytes in this SDK revision.

<details>
<summary>All new subscription results</summary>

One reader calls `sync()` through in-process `LocalConnectivity`. The timing includes server snapshot creation and client restoration. There is no network transfer. Each case ran in two separate processes with one warmup and ten measured subscriptions per process. The table shows the range of observed frame sizes and per-process latency medians. Variable holds 1 MiB of JSON. The download includes process peak RSS, which covers fixture setup, verification, and frame-size probes. [SDK revision](https://github.com/qortoo/qortoo-rs/commit/9361c4ab4adf0b8c1e0ac0184f9e9da8df98797e) · [Harness revision](https://github.com/qortoo/qortoo-bench/commit/604e9c90afd870de697a51c997534d5d3a8da379)

| Fixture | Compression | Frame (B) | Median sync (ms) |
| --- | --- | ---: | ---: |
| Counter, wide value | None | 33 | 0.023 |
| Counter, wide value | Zstd1 | 46 | 0.028–0.033 |
| Variable, repeated JSON | None | 1,048,625 | 0.246–0.247 |
| Variable, repeated JSON | Zstd1 | 114 | 0.432–0.437 |
| Variable, pseudorandom JSON | None | 1,048,625 | 0.241–0.293 |
| Variable, pseudorandom JSON | Zstd1 | 782,638–782,640 | 1.581–1.660 |
| Map, repeated JSON, 10,000 deletion records | None | 1,577,839 | 8.185–8.301 |
| Map, repeated JSON, 10,000 deletion records | Zstd1 | 22,156–22,161 | 8.780–9.666 |
| Map, repeated JSON, 0 deletion records | None | 1,423,840 | 4.352–4.477 |
| Map, repeated JSON, 0 deletion records | Zstd1 | 11,195–11,198 | 4.766–4.834 |
| Map, pseudorandom JSON, 10,000 deletion records | None | 1,577,839 | 7.837–8.037 |
| Map, pseudorandom JSON, 10,000 deletion records | Zstd1 | 1,024,524 | 10.320–10.539 |
| Map, pseudorandom JSON, 0 deletion records | None | 1,423,840 | 4.147–4.325 |
| Map, pseudorandom JSON, 0 deletion records | Zstd1 | 1,013,192–1,013,193 | 6.477–6.555 |

</details>

#### Snapshot creation and decoding

In the uncompressed pseudorandom Map case, frame creation took 0.90–1.40 ms and decoding and rebuilding the Map took 3.75–7.80 ms. The lower values are from the Map with zero deletion records.

<details>
<summary>Creation, decoding, and allocation measurements</summary>

This probe measures frame creation from prepared state and decoding through validation and reconstruction of the datatype. Values are medians of 40 samples per case after eight warmup rounds. The allocation pass includes native Zstd allocation requests. Each memory peak is the largest increase in requested bytes still allocated since the start of that phase on the benchmark thread. [SDK revision](https://github.com/qortoo/qortoo-rs/commit/ea8e2aa2bf6cd03b9186b5a2cd0d17381b429e56) · [Lifecycle probe guide](https://github.com/qortoo/qortoo-bench/blob/604e9c90afd870de697a51c997534d5d3a8da379/docs/snapshot-measurement.md#measure-lifecycle-phases)

| Fixture | Compression | Create (µs) | Decode and rebuild (µs) | Create peak (KiB) | Decode peak (KiB) |
| --- | --- | ---: | ---: | ---: | ---: |
| Counter, wide value | None | 0.29 | 0.04 | 0.0 | 0.0 |
| Counter, wide value | Zstd1 | 1.17 | 0.54 | 25.7 | 93.7 |
| Variable, repeated JSON | None | 119.02 | 101.54 | 2,048.1 | 1,024.0 |
| Variable, repeated JSON | Zstd1 | 217.46 | 189.96 | 2,621.1 | 2,048.1 |
| Variable, pseudorandom JSON | None | 119.38 | 101.65 | 2,048.1 | 1,024.0 |
| Variable, pseudorandom JSON | Zstd1 | 714.00 | 892.25 | 2,816.3 | 2,048.1 |
| Map, repeated JSON, 10,000 deletion records | None | 1,401.98 | 7,810.85 | 3,828.9 | 4,765.7 |
| Map, repeated JSON, 10,000 deletion records | Zstd1 | 1,927.75 | 7,984.56 | 4,403.9 | 6,306.5 |
| Map, repeated JSON, 0 deletion records | None | 894.92 | 3,786.75 | 3,678.5 | 3,125.0 |
| Map, repeated JSON, 0 deletion records | Zstd1 | 1,265.31 | 3,961.79 | 4,252.9 | 4,515.5 |
| Map, pseudorandom JSON, 10,000 deletion records | None | 1,398.56 | 7,801.92 | 3,828.9 | 4,765.7 |
| Map, pseudorandom JSON, 10,000 deletion records | Zstd1 | 2,762.42 | 8,875.33 | 4,835.4 | 6,306.5 |
| Map, pseudorandom JSON, 0 deletion records | None | 902.58 | 3,750.60 | 3,678.5 | 3,125.0 |
| Map, pseudorandom JSON, 0 deletion records | Zstd1 | 2,124.77 | 4,768.77 | 4,673.3 | 4,515.5 |

</details>
