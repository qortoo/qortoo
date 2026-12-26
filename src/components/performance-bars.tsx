import { useState } from 'react';
import { toRate } from '@/lib/benchmark-view.mjs';

export type Comparison = { label: string; values: { name: string; ns: number; inspect?: () => void }[] };
const format = (n: number) => n.toLocaleString('en-US', { maximumSignificantDigits: 6 });

export function PerformanceBars({ rows, metric, filters = false }: { rows: Comparison[]; metric: string; filters?: boolean }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = rows.filter(r => !hidden.includes(r.label));
  const relative = metric === 'Relative %';
  const value = (ns: number) => metric === 'ns/op' ? ns : toRate(ns);
  const max = relative ? Math.max(100, ...visible.map(r => 100 * r.values[1].ns / r.values[0].ns))
    : Math.max(...visible.flatMap(r => r.values.map(v => value(v.ns))));
  return <div className="comparison-bars">
    {filters && rows.length > 1 && <div className="performance-visibility">
      {rows.map(({ label }) => <label key={label}><input type="checkbox" checked={!hidden.includes(label)}
        disabled={visible.length === 1 && !hidden.includes(label)}
        onChange={e => setHidden(e.target.checked ? hidden.filter(v => v !== label) : [...hidden, label])} />{label}</label>)}
    </div>}
    {visible.map(({ label, values }) => <div key={label}>
      <strong>{label}</strong>
      {values.slice(0, relative ? 1 : undefined).map(({ name, ns, inspect }, i) => {
        const n = relative ? 100 * values[1].ns / ns : value(ns);
        const content = <><span>{name}</span><span className="remote-track">
          <span style={{ width: n / max * 100 + '%', background: i ? '#c87536' : undefined }} />
          {relative && <i style={{ left: 10000 / max + '%' }} />}
        </span><strong>{relative ? format(n) + '%' : format(n)}</strong></>;
        return inspect ? <button key={name} type="button" className="remote-bar" onClick={inspect}>{content}</button>
          : <div className="remote-bar" key={name}>{content}</div>;
      })}
      {relative && <small>{values.map(v => v.name + ' · ' + format(v.ns) + ' ns/op · ' + format(toRate(v.ns)) + ' op/sec').join(' / ')}</small>}
    </div>)}
  </div>;
}
