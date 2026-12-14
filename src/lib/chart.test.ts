import { describe, expect, it } from 'vitest';
import { chartGeometry, chartSeries } from './chart';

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
