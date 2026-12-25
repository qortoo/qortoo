import { buildBenchmarkView, codeLinks } from '../../src/lib/benchmark-view.mjs';

const text = value => String(value).replace(/[&<>"'{}|`\[\]\\*_]/g, c => `&#${c.charCodeAt(0)};`).replace(/[\r\n]/g, ' ');

const suiteDescriptions = {
  list: 'List benchmarks measure local SDK calls. Position workloads start with 4,096 elements and process 256 elements at the front, middle or end. Each Many call handles 16 elements and counts as one operation. ToJSON in List v2 exports the whole array and varies the length or the encoded size of each value.',
  counter: 'Local Counter operations and JSON output.',
  variable: 'Typed JSON operations by serialized payload size.',
  map: 'Map operations by initial entry count. Put alternates inserts and overwrites in equal proportion.',
};

export function renderBenchmarkPage(data, docSources) {
  const view = buildBenchmarkView(data, docSources);
  const lines = ['---', 'title: Performance', 'description: Explore Rust and Go SDK performance across operations, revisions, and environments.', '---',
    'These benchmarks measure public SDK calls, including serialization, FFI, and runtime work. Server and network performance are excluded.', '',
    '**Higher op/sec is better.** Rates are converted from measured latency medians. All environments are shown by default; use the legend to toggle individual lines.', '',
    `Data snapshot: [${data.revision.slice(0, 7)}](https://github.com/${data.repository}/tree/${data.revision}).`, '', '<PerformanceOverview />', '', '## SDK main request status', '',
    'Latest registered main requests are separate from measured results. Failed, incompatible, or cancelled requests retain previous successful results and their measurement dates.', '',
    '| SDK | Requested revision | Status | Execution |', '| --- | --- | --- | --- |'];
  for (const id of ['rust', 'go']) {
    const request = data.requests.filter(r => r.component === id).sort((a, b) => Number(b.attempt.split('-')[0]) - Number(a.attempt.split('-')[0]) || Number(b.attempt.split('-')[1]) - Number(a.attempt.split('-')[1]))[0];
    lines.push(request ? `| ${id} | ${text(request.sha.slice(0, 7))} | ${text(request.status)} | [Run](${request.runUrl}) |` : `| ${id} | — | No registered measurement | — |`);
  }
  if (!view.topics.length) lines.push('', '## Results', '', 'No official measurements are available. PR candidates, smoke runs, and dirty local runs are excluded.');
  for (const suiteId of [...new Set(view.topics.map(t => t.suiteId))]) {
    const topics = view.topics.filter(t => t.suiteId === suiteId);
    const title = suiteId.charAt(0).toUpperCase() + suiteId.slice(1);
    lines.push('', `## ${text(title)}`, '', suiteDescriptions[suiteId] ?? '', '');
    for (const topic of topics) {
      const group = topic.groups.find(g => g.conditions.contractId === `${suiteId}/v2`) ?? topic.groups[0];
      const current = group.runs.find(r => r.id === group.currentRunId);
      if (topics.length > 1) lines.push(`### Contract ${text(group.conditions.contractId)} · ${group.conditions.contractSha.slice(0, 8)}`, '');
      const links = Object.entries(codeLinks(data.repository, suiteId, current.harnessSha, group.conditions.contractId)).map(([label, url]) => `[${label === 'Contract' ? 'Measurement contract' : label + ' workload'}](${url})`).join(' · ');
      lines.push(`Benchmark code for the selected result (harness [${current.harnessSha.slice(0, 7)}](https://github.com/${data.repository}/commit/${current.harnessSha})): ${links}. Each measurement's details link to its own measured code.`, '');
      const differences = topic.groups.filter(g => g.revisionDifferences.length);
      if (differences.length) lines.push(`**Revision difference:** Some measured SDK revisions differ from the documentation in this build. Each result identifies its measured Rust and Go commits.`, '');
      lines.push(`<PerformanceTopic topicId="${topic.id}" />`, '');
    }
  }
  lines.push('## How to read these results', '',
    '- **Rates:** op/sec = 1,000,000,000 / latency median in ns/op, computed before rounding. This is not a concurrent-load capacity test or a median of per-round throughput values.',
    '- **One operation:** Transaction includes ten writes and a commit. ToJSON includes serialization to JSON bytes. Variable payload sizes are serialized JSON bytes.',
    '- **Variation:** Original statistics describe ten measured round means; warmup is excluded. Standard deviation stays in ns/op in the details. It is not a confidence interval or per-request tail latency.',
    '- **History:** Labels show short UTC measurement dates and measured Rust/Go revisions. Equal spacing follows run identity, not elapsed time. Expand the range slider to inspect dense labels. Exact run IDs remain in hover and details.',
    '- **Comparison:** Every environment, compiler, build, and SDK path retains a separate line. Lines connect matching workloads across gaps and dependency revisions; tables and details retain the original experiment series. Equivalent workloads can share a trend across contract versions. Small changes or differences between environments alone do not establish a regression.',
    '- **Current values:** Larger points mark publisher-selected eligible results for each original experiment series. SDK ancestry determines current values; the last completed run does not necessarily replace them.', '',
    '## Provenance', '', `[Snapshot and immutable bundles](https://github.com/${data.repository}/tree/${data.revision}) · [Published data manifest](/generated/benchmarks.json). Raw samples, execution logs, measurement conditions, and pinned workload sources remain available in measurement details.`, '');
  return { markdown: lines.join('\n') + '\n', assets: [{ file: 'benchmarks/view.json', content: JSON.stringify(view).replaceAll('<', '\\u003c') + '\n' }] };
}

const snapshotWorkloads = {
  'Counter-wide': 'Counter, wide value, uncompressed',
  'Variable-1MiB': 'Variable, 1 MiB of pseudorandom JSON',
  'Map-0-deletions': 'Map, 0 deletion records',
  'Map-10000-deletions': 'Map, 10,000 deletion records',
};

export function renderSnapshotResults(data) {
  const series = data.latest.filter(({ suite }) => suite.suite_id === 'snapshot');
  if (!series.length) return '';
  const lines = ['### Official new subscription results', '',
    'One Rust SDK reader subscribes through in-process LocalConnectivity. Median sync time includes server snapshot creation and client restoration. The frame size is the complete encoded snapshot in bytes. Map cases both contain 10,000 live keys. Bitcode is used throughout, with Zstd1 enabled for Variable and Map.', ''];
  const formatBytes = new Intl.NumberFormat('en-US');
  const resultRow = result => `${text(snapshotWorkloads[result.scenario_id] ?? result.scenario_id)} | ${(result.rust.median / 1e6).toFixed(3)} | ${formatBytes.format(result.frame_bytes)}`;
  for (const { seriesId, suite, summary, entry, points } of series) {
    const base = `https://github.com/${data.repository}/blob/${data.revision}`;
    lines.push(`<section data-benchmark-series="${seriesId}" data-benchmark-run="${entry.run_id}">`, '',
      `#### ${text(summary.environment.cpu)} · ${text(summary.environment.id ?? summary.environment.runner)} · ${seriesId.split('/').at(-1).slice(0, 8)}`, '',
      `Measured on ${summary.completed_at_utc.slice(0, 10)} UTC with Rust SDK \`${summary.sources.rust.sha.slice(0, 7)}\`. [Run](${entry.run_url}) · [Summary](${base}/${entry.summary.path}) · [Raw samples](${base}/runs/${entry.run_id}/raw.tar.gz) · [Contract](https://github.com/${data.repository}/blob/${summary.harness_sha}/contracts/snapshot.json)`, '',
      '| Fixture | Median sync (ms) | Frame (B) |', '| --- | ---: | ---: |',
      ...suite.scenarios.map(result => `| ${resultRow(result)} |`), '');
    const history = points.filter(point => point.entry.run_id !== entry.run_id).toReversed();
    if (history.length) {
      lines.push('<details>', '<summary>Earlier runs in this series</summary>', '',
        '| Run | Rust SDK | Fixture | Median sync (ms) | Frame (B) |', '| --- | --- | --- | ---: | ---: |');
      for (const point of history) {
        const previous = point.summary.suites.find(item => item.series_id === suite.series_id);
        for (const result of previous.scenarios) {
          lines.push(`| [${point.summary.completed_at_utc.slice(0, 10)}](${point.entry.run_url}) | ${point.summary.sources.rust.sha.slice(0, 7)} | ${resultRow(result)} |`);
        }
      }
      lines.push('', '</details>', '');
    }
    lines.push('</section>', '');
  }
  return lines.join('\n') + '\n';
}
