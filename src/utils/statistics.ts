export interface CorrelationResult {
  n: number;
  spearman: number | null;
  pearson: number | null;
  strengthLabel: string;
  directionLabel: string;
  confidenceNote: string;
}

function getAverageRanks(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);

  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

export function computePearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const den = Math.sqrt(denX * denY);
  if (den === 0) return null;
  return num / den;
}

export function computeSpearman(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const rankX = getAverageRanks(xs.slice(0, n));
  const rankY = getAverageRanks(ys.slice(0, n));
  return computePearson(rankX, rankY);
}

export function analyzeCorrelation(xs: number[], ys: number[], totalTickets: number): CorrelationResult {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) {
    return {
      n,
      spearman: null,
      pearson: null,
      strengthLabel: 'Data Belum Cukup',
      directionLabel: 'Minimal 3 wallet dengan tiket raffle',
      confidenceNote: 'Tambahkan minimal 10 wallet untuk indikasi awal, atau 30+ wallet agar lebih valid.',
    };
  }

  const spearman = computeSpearman(xs, ys);
  const pearson = computePearson(xs, ys);

  if (spearman === null) {
    return {
      n,
      spearman: null,
      pearson,
      strengthLabel: 'Konstan / Tidak Bervariasi',
      directionLabel: 'Semua wallet memiliki nilai spend atau hasil yang sama',
      confidenceNote: 'Gunakan wallet dengan variasi NESO spend yang berbeda.',
    };
  }

  const absR = Math.abs(spearman);
  let strengthLabel = 'Sangat Lemah (Cenderung Acak)';
  if (absR >= 0.7) strengthLabel = 'Kuat';
  else if (absR >= 0.4) strengthLabel = 'Sedang';
  else if (absR >= 0.2) strengthLabel = 'Lemah';

  const directionLabel =
    absR < 0.2
      ? 'Tidak ada pola searah yang jelas'
      : spearman > 0
        ? 'Positif (spend lebih tinggi cenderung hasil lebih tinggi)'
        : 'Negatif (spend lebih tinggi cenderung hasil lebih rendah)';

  let confidenceNote = '';
  if (n < 10) {
    confidenceNote = `Sampel masih kecil (${n} wallet, ${totalTickets.toLocaleString()} tiket) — sangat rentan faktor hoki.`;
  } else if (n < 30) {
    confidenceNote = `Sampel indikasi awal (${n} wallet, ${totalTickets.toLocaleString()} tiket) — disarankan 30+ wallet untuk kesimpulan kuat.`;
  } else {
    confidenceNote = `Sampel cukup kuat (${n} wallet, ${totalTickets.toLocaleString()} tiket).`;
  }

  return {
    n,
    spearman,
    pearson,
    strengthLabel,
    directionLabel,
    confidenceNote,
  };
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}
