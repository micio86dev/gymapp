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

// Rounds to one decimal place, for axis labels.
export function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

// Smallest and largest x and y of a series: the values the axis labels show. Null for an empty series.
export function chartExtent(values: ChartPoint[]): { minX: number; maxX: number; minY: number; maxY: number } | null {
  if (values.length === 0) return null;
  return {
    minX: Math.min(...values.map((v) => v.x)),
    maxX: Math.max(...values.map((v) => v.x)),
    minY: Math.min(...values.map((v) => v.y)),
    maxY: Math.max(...values.map((v) => v.y)),
  };
}

// Chart box in SVG units: a left gutter for the value labels and a bottom row for the dates.
export interface ChartLayout {
  width: number;
  height: number;
  pad: number;
  gutter: number;
  dateRow: number;
}

// Height of the plotted area, above the date row.
export function chartPlotHeight(layout: ChartLayout): number {
  return layout.height - layout.dateRow;
}

export interface AxisLabel {
  text: string;
  x: number;
  y: number;
  anchor: 'start' | 'end' | null;
}

// Axis labels: the value range sits in the gutter, the first and last session dates along the bottom row.
// Value labels are placed beside the plot's padded top and bottom edges, so they never cover a point.
// Empty for an empty series.
export function chartAxisLabels(values: ChartPoint[], layout: ChartLayout, formatDate: (ms: number) => string): AxisLabel[] {
  const extent = chartExtent(values);
  if (!extent) return [];
  const { width, height, pad, gutter } = layout;
  const plotHeight = chartPlotHeight(layout);
  return [
    { text: String(roundOne(extent.maxY)), x: 0, y: pad + 4, anchor: null },
    { text: String(roundOne(extent.minY)), x: 0, y: plotHeight - pad + 4, anchor: null },
    { text: formatDate(extent.minX), x: gutter, y: height - 1, anchor: 'start' },
    { text: formatDate(extent.maxX), x: width - pad, y: height - 1, anchor: 'end' },
  ];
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
