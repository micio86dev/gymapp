import { describe, expect, it } from 'vitest';
import { chartAxisLabels, chartExtent, chartGeometry, chartPlotHeight, chartSeries, roundOne, type ChartLayout } from './chart';

const layout: ChartLayout = { width: 320, height: 150, pad: 12, gutter: 30, dateRow: 18 };

describe('roundOne', () => {
  it('rounds to one decimal place', () => {
    expect(roundOne(100.46)).toBe(100.5);
    expect(roundOne(80)).toBe(80);
  });
});

describe('chartGeometry', () => {
  it('needs at least two points to draw a line', () => {
    expect(chartGeometry([{ x: 1, y: 1 }], 320, 140, 12).points).toEqual([]);
  });

  it('places the first and last points on the padded edges', () => {
    const g = chartGeometry([{ x: 0, y: 0 }, { x: 10, y: 10 }], 320, 140, 12);
    expect(g.points[0]).toEqual({ cx: 12, cy: 128 });
    expect(g.points[1]).toEqual({ cx: 308, cy: 12 });
  });

  it('centres a flat series instead of dividing by zero', () => {
    const g = chartGeometry([{ x: 0, y: 5 }, { x: 1, y: 5 }], 320, 140, 12);
    expect(g.points.every((p) => Number.isFinite(p.cy))).toBe(true);
    expect(g.points[0].cy).toBe(70);
  });
});

describe('chartSeries', () => {
  it('uses estimated 1RM when any session is weighted, reps otherwise', () => {
    const weighted = chartSeries([{ date: 1, bestEstimated1RMKg: 100, topSetReps: 5 }]);
    expect(weighted[0].y).toBe(100);
    const bodyweight = chartSeries([{ date: 1, bestEstimated1RMKg: null, topSetReps: 8 }]);
    expect(bodyweight[0].y).toBe(8);
  });
});

describe('chartExtent', () => {
  it('is the smallest and largest x and y of the series, for the axis labels', () => {
    expect(
      chartExtent([
        { x: 30, y: 80 },
        { x: 10, y: 100.5 },
        { x: 20, y: 90 },
      ]),
    ).toEqual({ minX: 10, maxX: 30, minY: 80, maxY: 100.5 });
  });

  it('is null for an empty series', () => {
    expect(chartExtent([])).toBeNull();
  });
});

describe('chartPlotHeight', () => {
  it('leaves the date row below the plotted area', () => {
    expect(chartPlotHeight(layout)).toBe(132);
  });
});

describe('chartAxisLabels', () => {
  const formatDate = (ms: number) => `d${ms}`;

  it('is empty for an empty series', () => {
    expect(chartAxisLabels([], layout, formatDate)).toEqual([]);
  });

  it('puts the value range in the gutter and the dates along the bottom row', () => {
    const labels = chartAxisLabels([{ x: 0, y: 0 }, { x: 10, y: 10 }], layout, formatDate);
    expect(labels).toEqual([
      { text: '10', x: 0, y: 16, anchor: null },
      { text: '0', x: 0, y: 124, anchor: null },
      { text: 'd0', x: 30, y: 149, anchor: 'start' },
      { text: 'd10', x: 308, y: 149, anchor: 'end' },
    ]);
  });

  it('keeps value labels left of the plot and points inside the padded plot box', () => {
    const values = [{ x: 0, y: 3 }, { x: 5, y: 9 }, { x: 10, y: 1 }];
    const labels = chartAxisLabels(values, layout, formatDate);
    const plotHeight = chartPlotHeight(layout);
    const points = chartGeometry(values, layout.width - layout.gutter, plotHeight, layout.pad).points;
    for (const label of labels.slice(0, 2)) expect(label.x).toBeLessThan(layout.gutter);
    for (const p of points) {
      expect(p.cy).toBeGreaterThanOrEqual(layout.pad);
      expect(p.cy).toBeLessThanOrEqual(plotHeight - layout.pad);
    }
  });
});
