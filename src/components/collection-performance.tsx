'use client';

import { useEffect, useState, type ReactNode } from 'react';
import study from '../../site-content/performance/list-remote.json';
import site from '../../site.config.json';
import { CollectionStudy } from './collection-study';
import { PerformanceBars } from './performance-bars';
import { formatRate, toRate } from '@/lib/benchmark-view.mjs';
import { summarizeRemote } from '@/lib/list-remote';

const rows = study.measurements.map(row => summarizeRemote(row, study.operationsPerRound));
const axes = {
  size: 'List size',
  batch: 'Batch width',
  skipped: 'Concurrent inserts',
  gap: 'Tombstone gap',
};
type Axis = keyof typeof axes;
const labels = { size: 'Retained entries', batch: 'Elements per operation', skipped: 'Successors skipped', gap: 'Tombstones between targets' };
const notes = {
  size: 'One element per operation. All retained entries are live.',
  batch: '8,192 live entries. Each batch counts as one operation, regardless of width.',
  skipped: '8,192 live entries. Remote only. One incoming insert passes the indicated number of newer successors after the same predecessor.',
  gap: '8,192 retained entries, 4,096 live. The first two of 16 target IDs are separated by this many tombstones. The receiver looks up IDs directly.',
};
const bounds = {
  Insert: 'O(S + B log(N + B + 1))',
  Update: 'Expected O(B)',
  Delete: 'O(B log(N + 2)) plus GC registration',
};
type Operation = keyof typeof bounds;
const ns = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export function CollectionPerformance({ children, suite }: { children?: ReactNode; suite: 'map' | 'list' }) {
  const list = suite === 'list';
  const initial = children ? 'SDK calls' : 'Local / Remote';
  const [mode, setMode] = useState(initial);
  useEffect(() => {
    const navigate = () => {
      if (list && location.hash === '#list-remote') setMode('Local / Remote');
      if (location.hash === '#' + suite) setMode(initial);
    };
    navigate();
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [initial, list, suite]);
  const modes = [...(children ? ['SDK calls'] : []), 'Native comparison', ...(list ? ['SDK study', 'Local / Remote'] : [])];
  return <div id={list ? 'list-remote' : undefined} className="performance list-performance">
    <div className="performance-tabs" role="group" aria-label={suite + ' measurement'}>
      {modes.map(label => <button type="button" key={label} aria-pressed={mode === label} onClick={() => setMode(label)}>{label}</button>)}
    </div>
    {!children && <p className="performance-note">No official local List measurements are available yet.</p>}
    {mode === 'SDK calls' ? children : mode === 'Local / Remote' ? <ListComparison />
      : <CollectionStudy key={mode} suite={suite} native={mode === 'Native comparison'} />}
  </div>;
}

function ListComparison() {
  const [operation, setOperation] = useState<Operation>('Insert');
  const [axis, setAxis] = useState<Axis>('size');
  const [stress, setStress] = useState(false);
  const [latency, setLatency] = useState(false);
  const [active, setActive] = useState<number>();
  const dimensions: Axis[] = ['size', 'batch', operation === 'Insert' ? 'skipped' : 'gap'];
  const results = rows.filter(r => r.operation === operation && r.axis === axis &&
    (axis !== 'skipped' || stress || r.extra < 1024));
  const selected = results.find(r => r.input === active);
  const units = latency ? 'ns/op' : 'op/sec';
  const selectAxis = (next: Axis) => {
    setAxis(next);
    setActive(undefined);
    setStress(false);
  };

  return <>
    <p><strong>Local / Remote · Rust List</strong> <span className="performance-tag">Exploratory · {study.date}</span></p>
    <p>Local resolves a position and may return previous values. Remote applies decoded changes by ID. Both start at N/4 and exclude sync, transport and decoding. Reads produce no remote change.</p>
    <div className="performance-tabs" role="group" aria-label="List comparison operations">
      {(Object.keys(bounds) as Operation[]).map(op => <button key={op} type="button" aria-pressed={operation === op}
        onClick={() => { setOperation(op); selectAxis(axis === 'size' || axis === 'batch' ? axis : op === 'Insert' ? 'skipped' : 'gap'); }}>{op}</button>)}
    </div>
    <div className="performance-chart-card">
      <div className="remote-controls">
        <label>Compare by <select value={axis} onChange={e => selectAxis(e.target.value as Axis)}>
          {dimensions.map(key => <option value={key} key={key}>{axes[key]}</option>)}
        </select></label>
        <label>Metric <select value={units} onChange={e => setLatency(e.target.value === 'ns/op')}>
          <option>op/sec</option><option>ns/op</option>
        </select></label>
      </div>
      <p className="performance-note">{notes[axis]}</p>
      {axis === 'skipped' && <label className="remote-stress"><input type="checkbox" checked={stress}
        onChange={e => { setStress(e.target.checked); setActive(undefined); }} /> Include stress cases (1,024 and 4,096 skipped)</label>}
      <div className="performance-chart-top"><strong>{labels[axis]}</strong><span>{units} · {latency ? 'lower' : 'higher'} is better</span></div>
      <PerformanceBars metric={units} rows={results.map(r => ({
        label: formatRate(r.input) + ' ' + labels[axis].toLowerCase(),
        values: [...(r.local === undefined ? [] : [{ name: 'Local', ns: r.local, inspect: () => setActive(r.input) }]),
          { name: 'Remote', ns: r.median, inspect: () => setActive(r.input) }],
      }))} />
      <div className="performance-chart-hint"><span>Select a bar to inspect its 10 rounds.</span><a href="#applying-a-remote-list-change">{bounds[operation]}</a></div>
    </div>
    {selected && <section className="performance-detail" aria-label="List measurement" aria-live="polite">
      <div className="performance-detail-title"><strong>{operation} · Remote · {formatRate(toRate(selected.median))} op/sec</strong>
        <button type="button" onClick={() => setActive(undefined)}>Close details</button></div>
      <dl>
        <dt>{labels[axis]}</dt><dd>{formatRate(selected.input)}</dd>
        <dt>List state</dt><dd>{formatRate(selected.retained)} retained · {formatRate(selected.live)} live · {selected.width} per operation</dd>
        {selected.localRoundNs && <><dt>Local median</dt><dd>{ns(selected.local!)} ns/op</dd>
        <dt>Local rounds (ns/op)</dt><dd>{selected.localRoundNs.map(n => ns(n / study.operationsPerRound)).join(' · ')}</dd></>}
        <dt>Remote latency</dt><dd>{ns(selected.median)} ns/op median · {ns(selected.stddev)} ns/op sample stddev</dd>
        <dt>Remote round means (ns/op)</dt><dd>{selected.rounds.map(ns).join(' · ')}</dd>
        <dt>Build</dt><dd>{study.build} · {study.platform}</dd>
      </dl>
    </section>}
    <details className="performance-results">
      <summary><strong>Remote results</strong> ({results.length} rows)</summary>
      <div className="performance-table-scroll" role="region" aria-label="Remote results" tabIndex={0}>
        <table><caption>{operation} · {axes[axis]}</caption>
          <thead><tr><th>{labels[axis]}</th><th>op/sec</th><th>Median ns/op</th><th>Stddev ns/op</th></tr></thead>
          <tbody>{results.map(r => <tr key={r.input}><td><button type="button" onClick={() => setActive(r.input)}>{formatRate(r.input)}</button></td>
            <td>{formatRate(toRate(r.median))}</td><td>{ns(r.median)}</td><td>{ns(r.stddev)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
    <p className="performance-note">One warmup excluded. Each round repeats {study.operationsPerRound} operations on the same targets, rolling back outside the timer. Each batch counts as one operation. The median includes timer overhead (about 32 ns per operation). Small differences may reflect measurement noise.</p>
    <div className="performance-links">
      <a href={`https://github.com/qortoo/qortoo-rs/blob/${study.rust}/src/datatypes/crdts/list_crdt.rs`}>Rust {study.rust.slice(0, 7)}</a>
      <a download href={`${site.basePath}/generated/benchmarks/list-probe.rs`}>Probe source</a>
      <a download href={`${site.basePath}/generated/benchmarks/list-remote.json`}>Raw samples</a>
    </div>
  </>;
}
