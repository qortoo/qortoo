/** @typedef {import('./benchmark-types').BenchmarkPoint} BenchmarkPoint */
/** @typedef {import('./benchmark-types').BenchmarkView} BenchmarkView */
/** @typedef {import('./benchmark-types').BenchmarkTopic} BenchmarkTopic */
/** @typedef {import('./benchmark-types').BenchmarkLine} BenchmarkLine */

export function toRate(ns) {
  const rate = 1e9 / ns;
  if (!Number.isFinite(ns) || ns <= 0 || !Number.isFinite(rate)) throw new Error('Benchmark presentation: expected positive finite ns/op');
  return rate;
}
export const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const formatRate = value => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
export const compactRate = value => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
export const formatDate = value => new Date(value).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
export const shortDate = value => new Date(value).toISOString().slice(5, 16).replace('T', ' ').replace('-', '/');
export const payloadLabel = payload => ({ '64B': '64 B', '1024B': '1 KiB', '16384B': '16 KiB', '1MiB': '1 MiB' })[payload] ?? payload;
const operationsBySuite = {
  counter: ['IncreaseBy', 'GetValue', 'Transaction', 'ToJSON'],
  variable: ['Set', 'Get', 'Transaction', 'ToJSON'],
  map: ['Put', 'Get', 'Remove', 'Transaction', 'ToJSON'],
  list: ['Insert', 'InsertMany', 'Get', 'GetMany', 'Update', 'UpdateMany', 'Delete', 'DeleteMany', 'ToJSON'],
};
const retiredOperations = {
  counter: ['SyncLocal', 'BuildCounter'],
  variable: ['SyncLocal'],
  map: ['Insert', 'Overwrite'],
};

function operationOf(suiteId, scenario) {
  const operation = scenario.operation ?? scenario.scenario_id;
  if (suiteId === 'counter' && operation.startsWith('ToJSON-')) return 'ToJSON';
  return operation;
}

export const cpuLabel = cpu => cpu.replace(/^AMD /, '').replace(/ \d+-Core Processor$/, '');
/** @param {{ payload?: string, initialEntries?: number, mode?: string }} workload */
export function workloadLabel({ payload, initialEntries, mode }) {
  const size = initialEntries === undefined ? undefined : `${formatRate(initialEntries)} entries`;
  return [mode, size, payloadLabel(payload)].filter(Boolean).join(' · ');
}

/** @type {Record<string, string>} */
const operationDescriptions = {
  IncreaseBy: 'One counter increment through the public SDK API.',
  GetValue: 'One counter read through the public SDK API.',
  Set: 'One typed JSON write, including SDK serialization and previous-value handling.',
  Get: 'One typed JSON read, including SDK deserialization.',
  Transaction: 'One committed transaction containing ten writes. The whole transaction is one operation.',
  Put: 'One typed JSON write in a workload alternating new keys and replacements equally.',
  ToJSON: 'One read of the local value through JSON byte output.',
  Remove: 'One Map deletion returning the previous value.',
};

const listDescriptions = {
  ToJSON: 'Export the whole visible List as JSON bytes.',
  Insert: 'Insert one element.',
  InsertMany: 'Insert 16 elements in one call.',
  Get: 'Read one element without decoding the returned JSON.',
  GetMany: 'Read 16 elements in one call without decoding the returned JSON.',
  Update: 'Replace one element and collect its previous value.',
  UpdateMany: 'Replace 16 elements in one call and collect their previous values.',
  Delete: 'Remove one element and collect its value.',
  DeleteMany: 'Remove 16 elements in one call and collect their values.',
};

export function operationDescription(suiteId, operation) {
  const descriptions = suiteId === 'list' ? listDescriptions : operationDescriptions;
  return descriptions[operation] ?? operation;
}

function scenarioMode(suiteId, id) {
  if (suiteId === 'list' && !id.startsWith('ToJSON-')) {
    // Position workloads encode the position in the scenario ID.
    const position = id.split('-').at(-1);
    return { front: 'Front', middle: 'Middle', end: 'End' }[position] ?? id;
  }
  if (id === 'ToJSON-Ordinary') return 'Ordinary integer';
  if (id === 'ToJSON-MinInt64') return 'Minimum int64';
}

export function codeLinks(repository, suiteId, harnessSha, contractId = `${suiteId}/v1`) {
  const base = `https://github.com/${repository}/blob/${harnessSha}`;
  return Object.hasOwn(operationsBySuite, suiteId) ? {
    Rust: `${base}/harnesses/rust/src/bin/${suiteId}.rs`,
    Go: `${base}/harnesses/go/${suiteId}.go`,
    Contract: `${base}/contracts/${suiteId}${contractId === `${suiteId}/v2` ? '-v2' : ''}.json`,
  } : { Harness: `https://github.com/${repository}/tree/${harnessSha}` };
}

/** @returns {BenchmarkView} */
export function buildBenchmarkView(data, docSources) {
  const topics = new Map();
  for (const series of data.latest) {
    const { suite, summary, entry } = series;
    if (suite.suite_id === 'snapshot' || suite.suite_id === 'list-apply') continue;
    if (suite.metric.unit !== 'ns/op' || suite.metric.direction !== 'smaller') throw new Error('Benchmark presentation: unsupported metric');
    const definition = suite.series_definition;
    // A v2 summary can attest that specific workloads retain their v1 conditions.
    const previous = suite.scenarios.find(s => s.previous_contract_sha256)?.previous_contract_sha256;
    const key = JSON.stringify([suite.suite_id, previous ?? definition.contract_sha256, definition.protocol]);
    if (!topics.has(key)) topics.set(key, { id: `${suite.suite_id}-${topics.size}`, suiteId: suite.suite_id, groups: [], operations: [] });
    const topic = topics.get(key);
    const runs = series.points.map(point => {
      const measured = point.summary.suites.find(s => s.series_id === series.seriesId);
      const time = Date.parse(point.summary.completed_at_utc);
      if (!Number.isFinite(time)) throw new Error('Benchmark presentation: invalid measurement time');
      const scenarios = measured.scenarios.flatMap(s => {
        const operation = operationOf(suite.suite_id, s);
        if (retiredOperations[suite.suite_id]?.includes(operation)) return [];
        for (const sdk of ['rust', 'go']) toRate(s[sdk].median);
        const mode = scenarioMode(suite.suite_id, s.scenario_id);
        return [{ id: s.scenario_id, operation, mode, ...(s.payload ? { payload: s.payload } : {}),
          ...(s.initial_entries !== undefined ? { initialEntries: s.initial_entries } : {}),
          previousContractSha: s.previous_contract_sha256, outputBytes: s.output_bytes,
          budget: s.budget, rust: s.rust, go: s.go }];
      });
      return { id: point.entry.run_id, url: point.summary.run_url, time, sources: point.summary.sources,
        harnessSha: point.summary.harness_sha, summaryPath: point.entry.summary.path, scenarios };
    });
    if (!runs.some(run => run.id === entry.run_id)) throw new Error('Benchmark presentation: current result missing');
    topic.groups.push({ id: series.seriesId, label: cpuLabel(summary.environment.cpu),
      environment: summary.environment, currentRunId: entry.run_id, runs,
      revisionDifferences: Object.entries(summary.sources).filter(([id, source]) => docSources.find(d => d.id === id)?.sha !== source.sha).map(([id]) => id),
      conditions: { rustc: definition.rustc, go: definition.go, profile: definition.build_profile, features: definition.rust_features,
        contractId: suite.contract_id, contractSha: definition.contract_sha256, protocol: definition.protocol } });
    for (const scenario of suite.scenarios) {
      const operation = operationOf(suite.suite_id, scenario);
      if (!retiredOperations[suite.suite_id]?.includes(operation) && !topic.operations.includes(operation)) topic.operations.push(operation);
    }
  }
  for (const topic of topics.values()) {
    topic.groups.sort((a, b) => new Set(b.runs.map(r => r.id)).size - new Set(a.runs.map(r => r.id)).size
      || b.runs.find(r => r.id === b.currentRunId).time - a.runs.find(r => r.id === a.currentRunId).time || a.id.localeCompare(b.id));
    for (const group of topic.groups) if (topic.groups.filter(g => g.label === group.label).length > 1) group.label += ` / ${group.id.split('/').at(-1).slice(0, 12)}`;
    const ordered = operationsBySuite[topic.suiteId] ?? [];
    const position = operation => ordered.includes(operation) ? ordered.indexOf(operation) : ordered.length;
    topic.operations.sort((a, b) => position(a) - position(b) || a.localeCompare(b));
    for (const operation of topic.operations) runAxis(makeLines(topic, operation));
  }
  return { repository: data.repository, revision: data.revision, topics: [...topics.values()].filter(topic => topic.operations.length).sort((a, b) => {
    const order = Object.keys(operationsBySuite);
    return order.indexOf(a.suiteId) - order.indexOf(b.suiteId) || a.id.localeCompare(b.id);
  }) };
}

/** @param {BenchmarkTopic} topic @returns {BenchmarkLine[]} */
export function makeLines(topic, operation) {
  return topic.groups.flatMap((group, environmentIndex) => {
    const current = group.runs.find(r => r.id === group.currentRunId);
    const scenarios = current.scenarios.filter(s => s.operation === operation);
    return scenarios.flatMap((scenario, payloadIndex) => ['rust', 'go'].map(sdk => {
      const workload = workloadLabel(scenario);
      const name = `${group.label} · ${sdk === 'rust' ? 'Rust' : 'Go'}${workload ? ` · ${workload}` : ''}`;
      const points = group.runs.flatMap(run => {
        const measured = run.scenarios.find(s => s.id === scenario.id);
        return measured ? [{ name, sdk, rate: toRate(measured[sdk].median), stats: measured[sdk], scenario: measured, run, group, latest: run.id === group.currentRunId }] : [];
      });
      return { id: `${group.id}/${sdk}/${scenario.id}`, name, sdk, payload: scenario.payload, initialEntries: scenario.initialEntries, mode: scenario.mode, payloadIndex, environmentIndex,
        runCount: new Set(group.runs.map(r => r.id)).size, points };
    }));
  });
}

/** @param {BenchmarkLine[]} lines @returns {BenchmarkLine[]} */
export function makeChartLines(lines) {
  const environments = new Map();
  const trends = new Map();
  for (const line of lines) {
    const { group, scenario, run } = line.points[0];
    // Dependency revisions may change along a trend; original points retain their series and sources.
    const { contractId, contractSha, ...conditions } = group.conditions;
    const predecessor = scenario.previousContractSha;
    const comparisonContract = predecessor ? [contractId.replace(/\/v2$/, '/v1'), predecessor] : [contractId, contractSha];
    const environmentKey = JSON.stringify([Object.entries(group.environment).sort(), Object.entries(conditions).sort(),
      run.sources.rust.repository, run.sources.go.repository, comparisonContract]);
    if (!environments.has(environmentKey)) environments.set(environmentKey, environments.size);
    const key = JSON.stringify([environmentKey, line.sdk, scenario.id, line.payload, line.initialEntries, scenario.budget]);
    if (!trends.has(key)) {
      const workload = workloadLabel(line);
      trends.set(key, { ...line, name: `${cpuLabel(group.environment.cpu)} · ${line.sdk === 'rust' ? 'Rust' : 'Go'}${workload ? ` · ${workload}` : ''}`,
        environmentIndex: environments.get(environmentKey), points: [] });
    }
    trends.get(key).points.push(...line.points);
  }
  const result = [...trends.values()];
  for (const line of result) {
    if (line.points.some(point => point.scenario.previousContractSha)) {
      line.points = line.points.map(point => point.latest && !point.scenario.previousContractSha ? { ...point, latest: false } : point);
    }
  }
  return result.map(line => ({ ...line, runCount: new Set(line.points.map(point => point.run.id)).size,
    name: result.filter(other => other.name === line.name).length > 1
      ? `${line.name} / ${line.environmentIndex + 1} · ${line.points[0].scenario.budget} calls` : line.name }));
}

/** @param {BenchmarkLine[]} lines @returns {import('./benchmark-types').BenchmarkRun[]} */
export function runAxis(lines) {
  const runs = new Map();
  for (const point of lines.flatMap(l => l.points)) {
    const previous = runs.get(point.run.id);
    if (previous && ['rust', 'go'].some(sdk => previous.sources[sdk].sha !== point.run.sources[sdk].sha)) throw new Error('Benchmark presentation: conflicting revisions for one run');
    runs.set(point.run.id, point.run);
  }
  return [...runs.values()].sort((a, b) => {
    const [ai, aa] = a.id.split('-').map(BigInt), [bi, ba] = b.id.split('-').map(BigInt);
    return ai < bi ? -1 : ai > bi ? 1 : aa < ba ? -1 : aa > ba ? 1 : 0;
  });
}

/** @param {BenchmarkPoint[]} points */
export function currentByDate(points) {
  return points.filter(p => p.latest).sort((a, b) => b.run.time - a.run.time || b.run.id.localeCompare(a.run.id, 'en', { numeric: true }));
}

/** @param {BenchmarkLine[]} lines */
export function trendEnvironments(lines) {
  const latest = new Map();
  for (const line of lines) {
    const point = currentByDate(line.points)[0];
    const id = String(line.environmentIndex);
    if (!latest.has(id) || latest.get(id).run.time < point.run.time) latest.set(id, point);
  }
  const options = [...latest].map(([id, p]) => ({ id, cpu: cpuLabel(p.group.environment.cpu), time: p.run.time }));
  return options.sort((a, b) => b.time - a.time).map(({ id, cpu }) => ({
    id, label: options.some(o => o.id !== id && o.cpu === cpu) ? `${cpu} / ${Number(id) + 1}` : cpu,
  }));
}
