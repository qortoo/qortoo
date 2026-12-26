'use client';

import { PerformanceAnalysis } from './performance-analysis';
import dynamic from 'next/dynamic';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { cpuLabel, currentByDate, trendEnvironments, codeLinks, formatDate, formatRate, makeChartLines, makeLines, operationDescription, runAxis, workloadLabel } from '@/lib/benchmark-view.mjs';
import type { BenchmarkPoint, BenchmarkTopic } from '@/lib/benchmark-types';

const PerformanceChart = dynamic(() => import('./performance-chart'), { ssr: false, loading: () => <div className="performance-chart" role="status">Loading interactive chart…</div> });
const number = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

export function PerformanceTopicClient({ topic, repository, revision }: { topic: BenchmarkTopic; repository: string; revision: string }) {
  const [latency, setLatency] = useState(false);
  const [trend, setTrend] = useState(false);
  const [operation, setOperation] = useState(topic.operations[0]);
  const [chosenEnvironment, setEnvironment] = useState<string>();
  const [visibility, setVisibility] = useState<Record<string, boolean>>({});
  const [point, setPoint] = useState<BenchmarkPoint>();
  const [inspectLineId, setInspectLineId] = useState('');
  const [inspectRunId, setInspectRunId] = useState('');
  const lines = useMemo(() => makeLines(topic, operation), [topic, operation]);
  const allLines = useMemo(() => makeChartLines(lines), [lines]);
  const environments = useMemo(() => trendEnvironments(allLines), [allLines]);
  const environment = chosenEnvironment ?? environments[0].id;
  const chartLines = useMemo(() => trend && environment
    ? allLines.filter(line => String(line.environmentIndex) === environment)
    : allLines, [trend, environment, allLines]);
  const selected = useMemo(() => {
    const ordinary = chartLines.some(l => l.points[0].scenario.id === 'ToJSON-Ordinary');
    return Object.fromEntries(chartLines.map(line => [line.name,
      visibility[line.name] ?? !(ordinary && line.points[0].scenario.id === 'ToJSON-MinInt64')]));
  }, [chartLines, visibility]);
  const visible = chartLines.filter(line => selected[line.name]);
  const focus = visible.length === 1 ? visible[0] : undefined;
  const runs = useMemo(() => runAxis(focus ? [focus] : chartLines), [focus, chartLines]);
  const values = focus ? new Map(focus.points.map(p => [p.run.id, latency ? p.stats.median : p.rate])) : undefined;
  const last = values?.get(runs.at(-1)!.id);
  const previous = runs.length > 1 ? values?.get(runs.at(-2)!.id) : undefined;
  const metric = latency ? 'ns/op' : 'op/sec';
  const inspectLine = chartLines.find(line => line.id === inspectLineId) ?? chartLines[0];
  const inspection = inspectLine.points.find(p => p.run.id === inspectRunId) ?? currentByDate(inspectLine.points)[0];
  const panelId = `${topic.id}-panel`;

  function activate(value: string) {
    setOperation(value);
    selectEnvironment(undefined);
  }
  function selectEnvironment(value: string | undefined) {
    setEnvironment(value);
    setVisibility({});
    setPoint(undefined);
    setInspectLineId('');
    setInspectRunId('');
  }
  function tabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % topic.operations.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + topic.operations.length) % topic.operations.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = topic.operations.length - 1;
    else return;
    event.preventDefault();
    event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role=tab]')[next].focus();
    activate(topic.operations[next]);
  }

  const workloadColumn = topic.suiteId === 'list' && operation === 'ToJSON' ? 'Length and value size'
    : topic.suiteId === 'list' ? 'Position'
    : topic.suiteId === 'map' ? 'Initial entries'
    : lines.some(line => line.payload) ? 'Payload' : lines.some(line => line.mode) ? 'Value' : undefined;
  const currentPoints = new Set(chartLines.flatMap(line => line.points.filter(point => point.latest)));
  const resultLines = lines.filter(line => line.sdk === 'rust' && line.points.some(point => currentPoints.has(point)));
  return <div className="performance">
    <div className="performance-tabs" role="tablist" aria-label={`${topic.suiteId} operations`}>
      {topic.operations.map((value, index) => <button key={value} type="button" role="tab" id={`${topic.id}-tab-${index}`}
        aria-controls={panelId} aria-selected={value === operation} tabIndex={value === operation ? 0 : -1}
        onClick={() => activate(value)} onKeyDown={event => tabKey(event, index)}>{value}</button>)}
    </div>
    <div id={panelId} role="tabpanel" aria-labelledby={`${topic.id}-tab-${topic.operations.indexOf(operation)}`} tabIndex={0}>
      <div className="performance-tabs" role="group" aria-label={topic.suiteId + ' view'}>
        {['Analysis', 'Trend'].map(mode => <button type="button" key={mode} aria-pressed={trend === (mode === 'Trend')}
          onClick={() => { setTrend(mode === 'Trend'); setPoint(undefined); }}>{mode}</button>)}
      </div>
      <strong>{operationDescription(topic.suiteId, operation)}{workloadColumn && ` Compare by ${workloadColumn.toLowerCase()}.`}</strong>
      {!trend ? <PerformanceAnalysis key={operation} points={[...currentPoints]} inspect={setPoint} /> :
      <div className="performance-chart-card">
        <div className="remote-controls">
          <label>Environment<select value={environment} onChange={e => selectEnvironment(e.target.value)}>
            {environments.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            <option value="">All environments</option>
          </select></label>
          <label>Focus<select value={focus?.id ?? ''} onChange={e => {
            const id = e.target.value;
            setVisibility(id ? Object.fromEntries(chartLines.map(line => [line.name, line.id === id])) : {});
            setPoint(undefined);
          }}>
            <option value="">Compare lines</option>
            {chartLines.map(line => <option key={line.id} value={line.id}>{line.name}</option>)}
          </select></label>
          <label>Metric<select value={metric} onChange={e => setLatency(e.target.value === 'ns/op')}><option>op/sec</option><option>ns/op</option></select></label>
        </div>
        <p className="performance-note">{latency ? 'Lower' : 'Higher'} is better. Toggle lines in the legend or focus on one series. Dates are UTC.</p>
        {last !== undefined && <strong>Last run · {number(last)} {metric}
          {previous !== undefined && ` · Previous ${number(previous)} · Change ${number(100 * (last / previous - 1))}%`}</strong>}
        {runs.length === 1 && <p>First measurement. Changes will appear after another comparable run.</p>}
        <p className="performance-note">Lines connect measurements with matching environment, toolchain, build settings, and workload across contract and dependency revisions. Each point retains its original series.</p>
        <PerformanceChart key={operation + environment} latency={latency} lines={chartLines} runs={runs} selected={selected} onPoint={setPoint} onVisibility={setVisibility} />
        <div className="performance-chart-hint"><span>Hover for a preview; click for details. R = Rust SHA · G = Go SHA.</span><span>■ Rust · ● Go · Larger points show current eligible results</span></div>
      </div>}
      <details className="performance-results">
        <summary><strong>Current eligible results</strong> <span>({resultLines.length} rows)</span></summary>
        <p className="performance-note">Per experiment series · measured revisions may differ.</p>
        <div className="performance-table-scroll" role="region" aria-label={`${topic.suiteId} current results`} tabIndex={0}>
          <table><caption>{operation} · Converted from latency median</caption>
            <thead><tr><th>Environment / CPU</th>{workloadColumn && <th>{workloadColumn}</th>}<th className="number">Rust · op/sec ↑</th><th className="number">Go · op/sec ↑</th><th>Measured at · UTC</th><th>Inspect</th></tr></thead>
            <tbody>{resultLines.map(rust => {
              const r = rust.points.find(p => p.latest)!;
              const go = lines.find(line => line.sdk === 'go' && line.points[0].group.id === r.group.id && line.points[0].scenario.id === r.scenario.id)!;
              const g = go.points.find(p => p.latest)!;
              return <tr key={rust.id} data-series-id={r.group.id} data-run-id={r.run.id}>
                <td>{cpuLabel(r.group.environment.cpu)}<span className="performance-tag">{rust.environmentIndex === 0 ? 'Most runs' : 'Reference'}</span><small>{r.group.environment.id} · {rust.runCount} retained {rust.runCount === 1 ? 'run' : 'runs'}</small></td>
                {workloadColumn && <td>{workloadLabel(rust)}</td>}
                <td className="number">{formatRate(r.rate)}<small>{r.run.sources.rust.sha.slice(0, 7)}</small></td>
                <td className="number">{formatRate(g.rate)}<small>{g.run.sources.go.sha.slice(0, 7)}</small></td>
                <td>{formatDate(r.run.time).replace(' UTC', '')}</td>
                <td><button type="button" onClick={() => setPoint(r)} aria-label={`Inspect ${rust.name}`}>Rust</button> <button type="button" onClick={() => setPoint(g)} aria-label={`Inspect ${go.name}`}>Go</button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </details>
      {trend && <details className="performance-history"><summary>Keyboard controls & measurement history</summary>
        <p>Toggle individual lines, or select any retained measurement to inspect its statistics and sources.</p>
        <div className="performance-visibility">{chartLines.map(line => <label key={line.id}><input type="checkbox" checked={selected[line.name]} onChange={event => setVisibility(previous => ({ ...previous, [line.name]: event.target.checked }))} />{line.name}</label>)}</div>
        <div className="performance-inspection">
          <label>Environment / SDK{workloadColumn && ` / ${workloadColumn.toLowerCase()}`}<select aria-label={`${topic.id} measurement line`} value={inspectLine.id} onChange={event => {
            const line = chartLines.find(line => line.id === event.target.value)!;
            setInspectLineId(line.id); setInspectRunId(''); setPoint(currentByDate(line.points)[0]);
          }}>{chartLines.map(line => <option key={line.id} value={line.id}>{line.name}</option>)}</select></label>
          <label>Measurement<select aria-label={`${topic.id} measurement run`} value={inspection.run.id} onChange={event => {
            setInspectRunId(event.target.value); setPoint(inspectLine.points.find(p => p.run.id === event.target.value));
          }}>{inspectLine.points.map(p => <option key={p.run.id} value={p.run.id}>{formatDate(p.run.time)} · {p.run.id}{p.latest ? ' · current' : ''}</option>)}</select></label>
        </div>
        <p>Spacing follows run identity, not elapsed time. Current values follow SDK ancestry and can differ from the last completed run.</p>
      </details>}
      {point && <section className="performance-detail" aria-label="Selected measurement" aria-live="polite">
        <div className="performance-detail-title"><strong>{point.name} · {formatRate(point.rate)} op/sec</strong><button type="button" onClick={() => setPoint(undefined)}>Close details</button></div>
        <p>{point.scenario.id} · {formatDate(point.run.time)} · {point.latest ? 'Current eligible result' : 'Historical measurement'}</p>
        <dl>
          <dt>Original latency</dt><dd>{number(point.stats.median)} ns/op median · {number(point.stats.stddev)} ns/op stddev</dd>
          {point.scenario.outputBytes !== undefined && <><dt>JSON output</dt><dd>{number(point.scenario.outputBytes)} bytes</dd></>}
          <dt>Sampling</dt><dd>{point.stats.count} measured round means; warmup excluded · {number(point.scenario.budget)} operations per round</dd>
          {Object.entries(point.group.environment).map(([key, value]) => <div className="performance-condition" key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
          <dt>Toolchain</dt><dd>{point.group.conditions.rustc} · {point.group.conditions.go}</dd>
          <dt>Build</dt><dd>{point.group.conditions.profile} · features: {point.group.conditions.features.join(', ') || 'none'}</dd>
          <dt>Contract</dt><dd>{point.group.conditions.contractId} · <code>{point.group.conditions.contractSha}</code></dd>
          <dt>Protocol</dt><dd>{point.group.conditions.protocol}</dd>
          <dt>Series</dt><dd><code>{point.group.id}</code></dd>
          <dt>Run</dt><dd><a href={point.run.url}>{point.run.id}</a></dd>
          <dt>Harness</dt><dd><a href={`https://github.com/${repository}/commit/${point.run.harnessSha}`}>{point.run.harnessSha}</a></dd>
        </dl>
        <div className="performance-links">{(['rust', 'go'] as const).map(sdk => <a key={sdk} href={`${point.run.sources[sdk].repository.replace(/\.git$/, '')}/commit/${point.run.sources[sdk].sha}`}>{sdk === 'rust' ? 'Rust' : 'Go'} {point.run.sources[sdk].sha.slice(0, 7)}</a>)}
          <a href={point.run.url}>Execution</a><a href={`https://github.com/${repository}/raw/${revision}/${point.run.summaryPath}`}>Summary</a><a href={`https://github.com/${repository}/raw/${revision}/runs/${point.run.id}/raw.tar.gz`}>Raw samples</a>
        </div>
        <p className="performance-code-links">Measured benchmark code: {Object.entries(codeLinks(repository, topic.suiteId, point.run.harnessSha, point.group.conditions.contractId)).map(([label, url]) => <a key={label} href={url}>{label === 'Contract' ? 'Measurement contract' : `${label} workload`}</a>)}</p>
      </section>}
    </div>
  </div>;
}
