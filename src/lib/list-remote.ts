export type Measurement = {
  operation: string; axis: string; retained: number; live: number;
  width: number; extra: number; roundNs: number[]; localRoundNs?: number[];
};

export function summarizeRemote(row: Measurement, operations: number) {
  const rounds = row.roundNs.map(total => total / operations);
  const median = medianLatency(row.roundNs, operations);
  const local = row.localRoundNs && medianLatency(row.localRoundNs, operations);
  const mean = rounds.reduce((a, b) => a + b, 0) / rounds.length;
  const stddev = Math.sqrt(rounds.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (rounds.length - 1));
  const input = row.axis === 'size' ? row.retained : row.axis === 'batch' ? row.width : row.extra;
  return { ...row, input, local, median, stddev, rounds };
}

export function medianLatency(totals: number[], operations: number) {
  const sorted = totals.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - 1 - mid]) / (2 * operations);
}
