import { useState } from 'react';
import { currentByDate, cpuLabel, formatDate, workloadLabel } from '@/lib/benchmark-view.mjs';
import type { BenchmarkPoint } from '@/lib/benchmark-types';
import { PerformanceBars } from './performance-bars';

export function PerformanceAnalysis({ points, inspect }: { points: BenchmarkPoint[]; inspect: (point?: BenchmarkPoint) => void }) {
  const [environment, setEnvironment] = useState('');
  const [metric, setMetric] = useState('op/sec');
  const [hidden, setHidden] = useState<string[]>(['ToJSON-MinInt64']);
  const groups = new Map(currentByDate(points).map(p => [p.group, p.run]));
  const ordered = [...groups.keys()];
  const group = ordered.find(g => g.id === environment) ?? ordered[0];
  const samples = points.filter(p => p.group === group && p.sdk === 'rust');
  const run = samples[0].run;
  const visible = samples.filter(p => samples.length === 1 || !hidden.includes(p.scenario.id));
  const labels = samples.map(p => workloadLabel(p.scenario) || p.scenario.operation);
  const rows = visible.map(p => ({
    label: labels[samples.indexOf(p)],
    values: (['rust', 'go'] as const).map(sdk => ({
      name: sdk === 'rust' ? 'Rust' : 'Go', ns: p.scenario[sdk].median,
      inspect: () => inspect(sdk === 'rust' ? p : points.find(g => g.sdk === 'go' && g.group === group && g.scenario === p.scenario)!),
    })),
  }));
  return <div className="performance-chart-card">
    <div className="remote-controls">
      <label>Environment<select value={group.id} onChange={e => { inspect(); setEnvironment(e.target.value); setHidden(['ToJSON-MinInt64']); }}>
        {[...groups].map(([g, r]) => <option key={g.id} value={g.id}>{cpuLabel(g.environment.cpu)} · {g.conditions.contractId} · {formatDate(r.time)}</option>)}
      </select></label>
      <label>Metric<select value={metric} onChange={e => setMetric(e.target.value)}><option>op/sec</option><option>ns/op</option></select></label>
    </div>
    <p className="performance-note">Official · {formatDate(run.time)} · <a href={run.url}>Run {run.id}</a> · Rust {run.sources.rust.sha.slice(0, 7)} / Go {run.sources.go.sha.slice(0, 7)}</p>
    {samples.length > 1 && <div className="performance-visibility">{samples.map((p, i) => {
      const id = p.scenario.id;
      const checked = !hidden.includes(id);
      return <label key={id}><input type="checkbox" checked={checked} disabled={checked && visible.length === 1}
        onChange={() => { inspect(); setHidden(checked ? [...hidden, id] : hidden.filter(v => v !== id)); }} />{labels[i]}</label>;
    })}</div>}
    <p className="performance-note">{metric === 'op/sec' ? 'Higher' : 'Lower'} is better. Select a bar for statistics and sources.</p>
    <PerformanceBars rows={rows} metric={metric} />
  </div>;
}
