// Chart geometry for the progression line. Pure: maps data points to SVG coordinates.

export interface ChartPoint {
  x: number;
  y: number;
}

export interface ChartGeometry {
  points: Array<{ cx: number; cy: number }>;
  polyline: string;
}

// Scales points into a width x height box with a padding. A flat or single series is centred, never NaN.
export function chartGeometry(values: ChartPoint[], width: number, height: number, pad: number): ChartGeometry {
  if (values.length < 2) return { points: [], polyline: '' };
  const minX = Math.min(...values.map((v) => v.x));
  const maxX = Math.max(...values.map((v) => v.x));
  const minY = Math.min(...values.map((v) => v.y));
  const maxY = Math.max(...values.map((v) => v.y));
  const sx = (x: number) => pad + ((x - minX) / Math.max(1, maxX - minX)) * (width - 2 * pad);
  const sy = (y: number) => {
    if (maxY === minY) return height / 2;
    return height - pad - ((y - minY) / (maxY - minY)) * (height - 2 * pad);
  };
  const points = values.map((v) => ({ cx: sx(v.x), cy: sy(v.y) }));
  return { points, polyline: points.map((p) => `${p.cx},${p.cy}`).join(' ') };
}

// Series shown on the history chart: estimated 1RM when the exercise has weighted sessions, otherwise reps.
export function chartSeries(
  sessions: Array<{ date: number; bestEstimated1RMKg: number | null; topSetReps: number | null }>,
): ChartPoint[] {
  const weighted = sessions.some((s) => s.bestEstimated1RMKg !== null);
  return sessions.map((s) => ({
    x: s.date,
    y: weighted ? (s.bestEstimated1RMKg ?? 0) : (s.topSetReps ?? 0),
  }));
}
