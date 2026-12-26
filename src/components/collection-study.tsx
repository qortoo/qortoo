import { useState } from 'react';
import samples from '../../site-content/performance/collection-samples.json';
import site from '../../site.config.json';
import { medianLatency } from '@/lib/list-remote';
import { PerformanceBars } from './performance-bars';

const conditions: Record<string, string> = {
  'Tombstone gap': '8,192 retained, 4,096 live. Vary the deleted entries after the first of 16 targets.',
  'Batch width': '8,192 live entries. One batch is one call.',
  'Retained entries': 'One element per call, no tombstones.',
  Tombstones: '10,000 live strings of 64 bytes each. Vary the number of deleted entries.',
  'Encoded bytes': '256 elements. Vary the encoded size of each JSON string.',
  'Live entries': '64 bytes per JSON string. Vary the array length.',
};
const unique = (values: string[]) => [...new Set(values)];

export function CollectionStudy({ suite, native }: { suite: string; native: boolean }) {
  const all = samples.filter(r => r.suite === suite && r.study === (native ? 'Native' : 'SDK study'));
  const operations = unique(all.map(r => r.operation)).sort();
  const [operation, setOperation] = useState(operations.includes('Insert') ? 'Insert' : operations[0]);
  const [dimension, setDimension] = useState('');
  const [metric, setMetric] = useState(native ? 'Relative %' : 'ns/op');
  const rows = all.filter(r => r.operation === operation);
  const axes = unique(rows.map(r => r.axis));
  const axis = axes.includes(dimension) ? dimension : axes[0];
  const baseline = suite === 'map' ? 'HashMap' : 'Vec';
  const json = operation === 'ToJSON';
  const names = native ? ['Qortoo', baseline] : ['Rust', 'Go'];
  const selected = rows.filter(r => r.axis === axis);
  const comparisons = selected.map(row => ({
    label: row.input.toLocaleString('en-US') + ' ' + (conditions[axis] ? axis.toLowerCase() : 'initial entries'),
    values: [row.first, row.second].map((times, i) => ({ name: names[i], ns: medianLatency(times, row.calls) })),
  }));
  return <div className="performance-chart-card">
    <strong>Exploratory · Apple M4 Pro · {native ? 'Rust SDK and ' + baseline : 'Local SDK calls'}</strong>
    <p className="performance-note">{json ? 'Export the whole array to JSON bytes. Setup, sync and output verification are excluded.'
      : native ? '256 local calls per round, alternating implementation order. Reads and previous values include conversion to owned strings.'
      : 'First call after setup in a fresh process. Start at index N/4 with 64-byte JSON strings. Timing excludes result decoding.'}</p>
    <div className="remote-controls">
      <label>Operation<select value={operation} onChange={e => setOperation(e.target.value)}>{operations.map(o => <option key={o}>{o}</option>)}</select></label>
      {axes.length > 1 && <label>{json ? 'Vary' : 'Position'}<select value={axis} onChange={e => setDimension(e.target.value)}>{axes.map(a => <option key={a}>{a}</option>)}</select></label>}
      <label>Metric<select value={metric} onChange={e => setMetric(e.target.value)}>{native && <option>Relative %</option>}<option>ns/op</option><option>op/sec</option></select></label>
    </div>
    <p>{conditions[axis]} {metric === 'Relative %' ? 'Dashed line = 100% of ' + baseline + ' throughput. Higher is better.' : metric === 'ns/op' ? 'Lower is better.' : 'Higher is better.'}</p>
    <PerformanceBars filters key={operation + axis} rows={comparisons} metric={metric} />
    <p className="performance-note">Median of ten round means · Rust 1.97.1 ba5f0a5{!native && ' / Go 1.27.2 b2df0c0'} · Excluded from official trends.</p>
    <div className="performance-links"><a download href={site.basePath + '/generated/benchmarks/collection-samples.json'}>Raw samples</a>
      {native && !json && <a download href={site.basePath + '/generated/benchmarks/native.rs'}>Probe source</a>}</div>
  </div>;
}
