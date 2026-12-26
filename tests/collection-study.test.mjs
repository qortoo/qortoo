import test from 'node:test';
import assert from 'node:assert/strict';
import samples from '../site-content/performance/collection-samples.json' with { type: 'json' };
import { medianLatency } from '../src/lib/list-remote.ts';

test('paired studies retain distinct conditions and ten positive totals per implementation', () => {
  const keys = new Set();
  for (const row of samples) {
    const { suite, study, operation, axis, input, calls } = row;
    keys.add(JSON.stringify([suite, study, operation, axis, input]));
    assert.ok(Number.isInteger(calls) && calls > 0);
    for (const totals of [row.first, row.second]) {
      assert.equal(totals.length, 10);
      assert.ok(totals.every(n => Number.isSafeInteger(n) && n > 0));
    }
  }
  assert.equal(keys.size, 117);
  assert.equal(samples.length, keys.size);
  const row = samples.find(r => r.operation === 'ToJSON' && r.study === 'Native' && r.axis === 'Live entries' && r.input === 10000);
  assert.equal(medianLatency(row.first, row.calls), 652504.15);
  assert.equal(medianLatency(row.second, row.calls), 238510.35);
});
