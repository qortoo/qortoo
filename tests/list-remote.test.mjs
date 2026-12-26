import test from 'node:test';
import assert from 'node:assert/strict';
import study from '../site-content/performance/list-remote.json' with { type: 'json' };
import { summarizeRemote } from '../src/lib/list-remote.ts';
import { renderBenchmarkPage } from '../scripts/lib/benchmark-page.mjs';

test('remote study is available without creating an official local series', () => {
  const { markdown, assets } = renderBenchmarkPage({ latest: [], requests: [], revision: 'abc1234' }, []);
  assert.match(markdown, /## List[\s\S]*<CollectionPerformance suite="list" \/>/);
  assert.match(markdown, /\(#list-remote\)/);
  assert.deepEqual(JSON.parse(assets[0].content).topics, []);
});

test('remote results retain the measured axes, units and round counts', () => {
  const rows = study.measurements.map(row => summarizeRemote(row, study.operationsPerRound));
  assert.equal(rows.length, 48);
  for (const operation of ['Insert', 'Update', 'Delete']) {
    const inputs = axis => rows.filter(r => r.operation === operation && r.axis === axis).map(r => r.input);
    assert.deepEqual(inputs('size'), [256, 1024, 4096, 16384, 65536]);
    assert.deepEqual(inputs('batch'), [2, 4, 16, 64, 256]);
    assert.deepEqual(inputs(operation === 'Insert' ? 'skipped' : 'gap'), [0, 1, 16, 256, 1024, 4096]);
  }
  for (const row of rows) {
    assert.equal(row.rounds.length, 10);
    assert.ok(row.rounds.every(n => Number.isFinite(n) && n > 0));
    assert.ok(Number.isFinite(row.stddev));
  }
  const batch = rows.find(r => r.operation === 'Insert' && r.width === 16);
  assert.equal(batch.median.toFixed(1), '758.5');
  const example = summarizeRemote({ ...batch, roundNs: [384, 128, 256, 512] }, 128);
  assert.equal(example.median, 2.5);
  assert.equal(example.stddev, Math.sqrt(5 / 3));
});

test('local and remote share only comparable dimensions', () => {
  for (const row of study.measurements) {
    const result = summarizeRemote(row, study.operationsPerRound);
    if (row.axis === 'skipped') {
      assert.equal(result.local, undefined);
    } else {
      assert.equal(row.localRoundNs.length, 10);
      assert.ok(result.local > 0);
    }
  }
});
