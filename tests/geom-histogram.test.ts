import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ggpbi,
  statBin,
  STAT_BIN_COUNT,
  STAT_BIN_DENSITY,
  STAT_BIN_NCOUNT,
  STAT_BIN_NDENSITY,
  STAT_BIN_WIDTH,
  STAT_BIN_X,
  STAT_BIN_XMIN,
  STAT_BIN_XMAX,
  inferGeom,
  buildPlot,
  resolveLayerStat,
} from '../src/index';
import type { StatBinParams } from '../src/stats';
import { renderVisual } from './helpers/pbi-host';

// --- Test data ---

/** 100 normal-ish values for histogram testing */
const normalData = Array.from({ length: 100 }, (_, i) => ({
  value: Math.sin(i * 0.1) * 10 + 50,
}));

const simpleData = [
  { x: 1 }, { x: 2 }, { x: 3 }, { x: 4 }, { x: 5 },
  { x: 6 }, { x: 7 }, { x: 8 }, { x: 9 }, { x: 10 },
];

const groupedData = [
  { x: 1, g: 'A' }, { x: 2, g: 'A' }, { x: 3, g: 'A' }, { x: 4, g: 'A' }, { x: 5, g: 'A' },
  { x: 6, g: 'B' }, { x: 7, g: 'B' }, { x: 8, g: 'B' }, { x: 9, g: 'B' }, { x: 10, g: 'B' },
];

const weightedData = [
  { x: 1, w: 10 }, { x: 2, w: 20 }, { x: 3, w: 5 },
  { x: 4, w: 15 }, { x: 5, w: 30 },
];

const dataWithNA = [
  { x: 1 }, { x: null }, { x: 3 }, { x: undefined }, { x: 5 },
  { x: NaN }, { x: 7 }, { x: 9 },
];

// --- Helpers ---

function getBars(container: HTMLElement) {
  return container.querySelectorAll('.ggpbi-bar');
}

// ---------------------------------------------------------------------------
// stat_bin — core binning algorithm
// ---------------------------------------------------------------------------

describe('stat_bin', () => {
  describe('basic binning', () => {
    it('bins 10 values into 30 bins (default)', () => {
      const result = statBin(simpleData, 'x');
      // ggplot2 default: 30 bins. For range [1,10], width = 9/(30-1) ≈ 0.31
      expect(result.length).toBeGreaterThan(0);
      // All rows should have computed variables
      for (const r of result) {
        expect(r[STAT_BIN_COUNT]).toBeDefined();
        expect(r[STAT_BIN_DENSITY]).toBeDefined();
        expect(r[STAT_BIN_NCOUNT]).toBeDefined();
        expect(r[STAT_BIN_NDENSITY]).toBeDefined();
        expect(r[STAT_BIN_WIDTH]).toBeDefined();
        expect(r[STAT_BIN_X]).toBeDefined();
        expect(r[STAT_BIN_XMIN]).toBeDefined();
        expect(r[STAT_BIN_XMAX]).toBeDefined();
      }
    });

    it('total count equals input count', () => {
      const result = statBin(simpleData, 'x');
      const total = result.reduce((s, r) => s + (r[STAT_BIN_COUNT] as number), 0);
      expect(total).toBe(10);
    });

    it('bins respect specified number of bins', () => {
      const result = statBin(simpleData, 'x', { bins: 5 });
      // 5 bins → width = 9/4 = 2.25
      expect(result.length).toBe(5);
      const total = result.reduce((s, r) => s + (r[STAT_BIN_COUNT] as number), 0);
      expect(total).toBe(10);
    });

    it('bins=1 puts all data in one bin', () => {
      const result = statBin(simpleData, 'x', { bins: 1 });
      // Should have bins, but all data in effectively one range
      const nonEmpty = result.filter(r => (r[STAT_BIN_COUNT] as number) > 0);
      expect(nonEmpty.length).toBeGreaterThanOrEqual(1);
      const total = result.reduce((s, r) => s + (r[STAT_BIN_COUNT] as number), 0);
      expect(total).toBe(10);
    });
  });

  describe('binwidth parameter', () => {
    it('uses specified bin width', () => {
      const result = statBin(simpleData, 'x', { binwidth: 2 });
      // With width=2, bins span 2 units each
      for (const r of result) {
        expect(r[STAT_BIN_WIDTH]).toBeCloseTo(2, 10);
      }
    });

    it('binwidth overrides bins', () => {
      const result = statBin(simpleData, 'x', { bins: 3, binwidth: 5 });
      // binwidth takes priority over bins
      for (const r of result) {
        expect(r[STAT_BIN_WIDTH]).toBeCloseTo(5, 10);
      }
    });
  });

  describe('breaks parameter', () => {
    it('uses explicit breaks', () => {
      const result = statBin(simpleData, 'x', { breaks: [0, 3, 6, 10] });
      // 3 bins: [0,3], [3,6], [6,10]
      expect(result.length).toBe(3);
      expect(result[0][STAT_BIN_XMIN]).toBe(0);
      expect(result[0][STAT_BIN_XMAX]).toBe(3);
      expect(result[1][STAT_BIN_XMIN]).toBe(3);
      expect(result[1][STAT_BIN_XMAX]).toBe(6);
      expect(result[2][STAT_BIN_XMIN]).toBe(6);
      expect(result[2][STAT_BIN_XMAX]).toBe(10);
    });

    it('breaks override bins and binwidth', () => {
      const result = statBin(simpleData, 'x', { bins: 100, binwidth: 0.1, breaks: [0, 5, 10] });
      expect(result.length).toBe(2);
    });
  });

  describe('center and boundary', () => {
    it('boundary aligns bin edges', () => {
      const result = statBin(simpleData, 'x', { binwidth: 2, boundary: 0 });
      // With boundary=0 and width=2, breaks at 0, 2, 4, 6, 8, 10
      for (const r of result) {
        const xmin = r[STAT_BIN_XMIN] as number;
        expect(xmin % 2).toBeCloseTo(0, 10);
      }
    });

    it('center aligns bin centers', () => {
      const result = statBin(simpleData, 'x', { binwidth: 2, center: 5 });
      // center=5, width=2 → boundary=4, breaks at 4, 6, 8, etc.
      // Bin centers should be at 5, 7, etc.
      const centers = result.map(r => r[STAT_BIN_X] as number);
      // At least one center should be 5
      const has5 = centers.some(c => Math.abs(c - 5) < 0.01);
      expect(has5).toBe(true);
    });
  });

  describe('closed parameter', () => {
    it('closed="right" (default): intervals are (a, b]', () => {
      const data = [{ x: 5 }]; // boundary value
      const result = statBin(data, 'x', { breaks: [0, 5, 10], closed: 'right' });
      // x=5 should be in bin (0, 5] (first bin)
      expect(result[0][STAT_BIN_COUNT]).toBe(1);
      expect(result[1][STAT_BIN_COUNT]).toBe(0);
    });

    it('closed="left": intervals are [a, b)', () => {
      const data = [{ x: 5 }];
      const result = statBin(data, 'x', { breaks: [0, 5, 10], closed: 'left' });
      // x=5 should be in bin [5, 10) (second bin)
      expect(result[0][STAT_BIN_COUNT]).toBe(0);
      expect(result[1][STAT_BIN_COUNT]).toBe(1);
    });
  });

  describe('computed variables', () => {
    it('density integrates to 1', () => {
      const result = statBin(normalData, 'value', { bins: 10 });
      // density * width should sum to ~1
      const integral = result.reduce(
        (s, r) => s + (r[STAT_BIN_DENSITY] as number) * (r[STAT_BIN_WIDTH] as number),
        0,
      );
      expect(integral).toBeCloseTo(1, 5);
    });

    it('ncount max is 1', () => {
      const result = statBin(simpleData, 'x', { bins: 5 });
      const maxNcount = Math.max(...result.map(r => r[STAT_BIN_NCOUNT] as number));
      expect(maxNcount).toBeCloseTo(1, 10);
    });

    it('ndensity max is 1', () => {
      const result = statBin(simpleData, 'x', { bins: 5 });
      const maxNdensity = Math.max(...result.map(r => r[STAT_BIN_NDENSITY] as number));
      expect(maxNdensity).toBeCloseTo(1, 10);
    });

    it('xmin < x < xmax for each bin', () => {
      const result = statBin(simpleData, 'x', { bins: 5 });
      for (const r of result) {
        expect(r[STAT_BIN_XMIN]).toBeLessThan(r[STAT_BIN_X] as number);
        expect(r[STAT_BIN_X]).toBeLessThan(r[STAT_BIN_XMAX] as number);
      }
    });

    it('x is the midpoint of [xmin, xmax]', () => {
      const result = statBin(simpleData, 'x', { bins: 5 });
      for (const r of result) {
        const mid = ((r[STAT_BIN_XMIN] as number) + (r[STAT_BIN_XMAX] as number)) / 2;
        expect(r[STAT_BIN_X]).toBeCloseTo(mid, 10);
      }
    });
  });

  describe('pad parameter', () => {
    it('pad=true adds zero-count bins at edges', () => {
      const result = statBin(simpleData, 'x', { bins: 5, pad: true });
      const resultNoPad = statBin(simpleData, 'x', { bins: 5, pad: false });
      expect(result.length).toBe(resultNoPad.length + 2);
      // First and last padded bins have count=0
      expect(result[0][STAT_BIN_COUNT]).toBe(0);
      expect(result[result.length - 1][STAT_BIN_COUNT]).toBe(0);
    });
  });

  describe('drop parameter', () => {
    const sparseData = [{ x: 1 }, { x: 5 }];
    const breaks = [0, 2, 3, 4, 6, 8];

    it('drop="none" keeps all empty bins', () => {
      const result = statBin(sparseData, 'x', { breaks, drop: 'none' });
      expect(result.map(r => r[STAT_BIN_COUNT])).toEqual([1, 0, 0, 1, 0]);
    });

    it('drop="all" removes every empty bin', () => {
      const result = statBin(sparseData, 'x', { breaks, drop: 'all' });
      expect(result.map(r => r[STAT_BIN_COUNT])).toEqual([1, 1]);
    });

    it('drop="extremes" preserves internal empty bins and trims empty edges', () => {
      const result = statBin(sparseData, 'x', { breaks, drop: 'extremes' });
      expect(result.map(r => r[STAT_BIN_COUNT])).toEqual([1, 0, 0, 1]);
    });
  });

  describe('color grouping', () => {
    it('produces bins for each color group', () => {
      const result = statBin(groupedData, 'x', { bins: 5 }, 'g');
      // Should have bins for both 'A' and 'B'
      const groups = new Set(result.map(r => r['g']));
      expect(groups.size).toBe(2);
      expect(groups.has('A')).toBe(true);
      expect(groups.has('B')).toBe(true);
    });

    it('shares bin breaks across groups', () => {
      const result = statBin(groupedData, 'x', { bins: 5 }, 'g');
      const groupA = result.filter(r => r['g'] === 'A');
      const groupB = result.filter(r => r['g'] === 'B');
      // Same number of bins per group (shared breaks)
      expect(groupA.length).toBe(groupB.length);
    });
  });

  describe('weighted binning', () => {
    it('uses weight field for counts', () => {
      const result = statBin(weightedData, 'x', { breaks: [0, 3, 6] }, undefined, 'w');
      // closed='right' (default): (0,3] and (3,6]
      // Bin (0,3]: x=1 (w=10), x=2 (w=20), x=3 (w=5) = 35
      // Bin (3,6]: x=4 (w=15), x=5 (w=30) = 45
      expect(result.length).toBe(2);
      expect(result[0][STAT_BIN_COUNT]).toBe(35);
      expect(result[1][STAT_BIN_COUNT]).toBe(45);
    });
  });

  describe('NA handling', () => {
    it('ignores NA/null/undefined/NaN values', () => {
      const result = statBin(dataWithNA, 'x');
      const total = result.reduce((s, r) => s + (r[STAT_BIN_COUNT] as number), 0);
      // Only finite values: 1, 3, 5, 7, 9 = 5
      expect(total).toBe(5);
    });

    it('returns empty for all-NA data', () => {
      const result = statBin([{ x: null }, { x: NaN }], 'x');
      expect(result.length).toBe(0);
    });
  });

  describe('edge cases', () => {
    it('single value', () => {
      const result = statBin([{ x: 5 }], 'x');
      expect(result.length).toBeGreaterThan(0);
      const total = result.reduce((s, r) => s + (r[STAT_BIN_COUNT] as number), 0);
      expect(total).toBe(1);
    });

    it('all same values', () => {
      const data = Array.from({ length: 10 }, () => ({ x: 42 }));
      const result = statBin(data, 'x');
      const total = result.reduce((s, r) => s + (r[STAT_BIN_COUNT] as number), 0);
      expect(total).toBe(10);
    });

    it('empty data', () => {
      const result = statBin([], 'x');
      expect(result.length).toBe(0);
    });

    it('throws for zero binwidth', () => {
      expect(() => statBin(simpleData, 'x', { binwidth: 0 })).toThrow();
    });

    it('throws for negative binwidth', () => {
      expect(() => statBin(simpleData, 'x', { binwidth: -1 })).toThrow();
    });
  });
});

// ---------------------------------------------------------------------------
// stat_bin — bin edges and counts identical to ggplot2
// ---------------------------------------------------------------------------
//
// Expected values are ggplot2 4.0.2's own output (its R/bin.R is identical to
// the current 4.0.4 release), produced with
//   layer_data(ggplot(data.frame(x = <x>), aes(x)) + geom_histogram(<params>))
// The rules being matched, R/bin.R at v4.0.4
// (https://github.com/tidyverse/ggplot2/blob/v4.0.4/R/bin.R):
//   bin_breaks_width(), L55-93:
//     L58-67  boundary defaults to `width / 2`, or `center - width / 2`
//     L71-72  origin <- boundary + floor((x_range[1] - boundary) / width) * width
//     L76     max_x <- x_range[2] + (1 - 1e-08) * width
//     L84     breaks <- seq(origin, max_x, width)        — no extra empty bin
//   bin_breaks_bins(), L95-119:
//     L101-104  bins == 1: width = range, boundary = min, center dropped
//     L106      width <- (x_range[2] - x_range[1]) / (bins - 1)
//     L107-109  without center, boundary defaults to `x_range[1] - width / 2`
//     L112-114  range end on the boundary grid → width <- range / bins
//
// Every bin has the same width, so a case is fully described by the left
// edge of the first bin, the width and the count per bin.

const mtcarsMpg = [
  21, 21, 22.8, 21.4, 18.7, 18.1, 14.3, 24.4, 22.8, 19.2, 17.8, 16.4, 17.3, 15.2, 10.4, 10.4,
  14.7, 32.4, 30.4, 33.9, 21.5, 15.5, 15.2, 13.3, 19.2, 27.3, 26, 30.4, 15.8, 19.7, 15, 21.4,
];
const oneToTen = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

interface Ggplot2Bins {
  /** Left edge of the first bin. */
  xmin: number;
  width: number;
  count: number[];
}

const ggplot2Cases: [string, number[], StatBinParams, Ggplot2Bins][] = [
  // bins: boundary defaults to min - width / 2
  ['1..10, bins = 5', oneToTen, { bins: 5 },
    { xmin: -0.125, width: 2.25, count: [2, 2, 2, 2, 2] }],
  ['1..10, default 30 bins', oneToTen, {},
    { xmin: 1 - 9 / 58, width: 9 / 29, count: [
      1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    ] }],
  ['1..10, bins = 5, boundary = 0', oneToTen, { bins: 5, boundary: 0 },
    { xmin: 0, width: 2.25, count: [2, 2, 2, 3, 1] }],
  ['1..10, bins = 5, center = 0', oneToTen, { bins: 5, center: 0 },
    { xmin: -1.125, width: 2.25, count: [1, 2, 2, 2, 3] }],
  ['1..10, bins = 10, boundary = 0.5', oneToTen, { bins: 10, boundary: 0.5 },
    { xmin: 0.5, width: 1, count: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }],
  // range ends on the boundary grid: width = range / bins, not range / (bins - 1)
  ['0..20 by 5, bins = 4, boundary = 0, closed = left', [0, 5, 10, 15, 20],
    { bins: 4, boundary: 0, closed: 'left' },
    { xmin: 0, width: 5, count: [1, 1, 1, 2] }],
  ['1..10, bins = 1', oneToTen, { bins: 1 },
    { xmin: 1, width: 9, count: [10] }],
  ['1..10, bins = 1 ignores center', oneToTen, { bins: 1, center: 0 },
    { xmin: 1, width: 9, count: [10] }],
  ['negative values, bins = 4', [-7.5, -3, -2.2, -0.5], { bins: 4 },
    { xmin: -7.5 - 7 / 6, width: 7 / 3, count: [1, 0, 2, 1] }],
  ['zero range (5, 5, 5), bins = 10', [5, 5, 5], { bins: 10 },
    { xmin: 4.95, width: 0.1, count: [3] }],
  // scales::zero_range(): a relative difference below 1000 * double.eps is zero
  ['near-zero range (1, 1 + 1e-14), bins = 10', [1, 1 + 1e-14], { bins: 10 },
    { xmin: 0.95, width: 0.1, count: [2] }],
  ['mtcars mpg, default 30 bins', mtcarsMpg, {},
    { xmin: 9.9948275862069, width: 23.5 / 29, count: [
      2, 0, 0, 0, 1, 2, 4, 2, 0, 2, 2, 3, 0, 2, 3, 2, 0, 1, 0, 1, 0, 1, 0, 0, 0, 2, 0, 1, 0, 1,
    ] }],
  ['mtcars mpg, bins = 8', mtcarsMpg, { bins: 8 },
    { xmin: 8.72142857142857, width: 23.5 / 7, count: [2, 6, 7, 8, 3, 2, 2, 2] }],
  // binwidth: boundary defaults to width / 2
  ['1..10, binwidth = 5, boundary = 0', oneToTen, { binwidth: 5, boundary: 0 },
    { xmin: 0, width: 5, count: [5, 5] }],
  ['1..10, binwidth = 2', oneToTen, { binwidth: 2 },
    { xmin: 1, width: 2, count: [3, 2, 2, 2, 1] }],
  ['1..10, binwidth = 2, center = 0', oneToTen, { binwidth: 2, center: 0 },
    { xmin: 1, width: 2, count: [3, 2, 2, 2, 1] }],
  ['1..10, binwidth = 2, closed = left', oneToTen, { binwidth: 2, closed: 'left' },
    { xmin: 1, width: 2, count: [2, 2, 2, 2, 2] }],
  ['1..10, binwidth = 3, boundary = 100', oneToTen, { binwidth: 3, boundary: 100 },
    { xmin: 1, width: 3, count: [4, 3, 3] }],
  // the Format Pane's stand-in for boundary 0 (0 there means "not set")
  ['1..10, binwidth = 5, boundary = 5', oneToTen, { binwidth: 5, boundary: 5 },
    { xmin: 0, width: 5, count: [5, 5] }],
  // ggplot2's own example (L74-75): origin 0, max 20, width 10 → two bins
  ['{0, 20}, binwidth = 10, boundary = 0', [0, 20], { binwidth: 10, boundary: 0 },
    { xmin: 0, width: 10, count: [1, 1] }],
  ['mtcars mpg, binwidth = 5', mtcarsMpg, { binwidth: 5 },
    { xmin: 7.5, width: 5, count: [2, 10, 11, 5, 3, 1] }],
];

describe('stat_bin matches ggplot2 bin edges and counts', () => {
  it.each(ggplot2Cases)('%s', (_name, xs, params, expected) => {
    const result = statBin(xs.map(x => ({ x })), 'x', params);

    expect(result.map(r => r[STAT_BIN_COUNT])).toEqual(expected.count);
    result.forEach((r, i) => {
      expect(r[STAT_BIN_XMIN] as number).toBeCloseTo(expected.xmin + i * expected.width, 9);
      expect(r[STAT_BIN_XMAX] as number).toBeCloseTo(expected.xmin + (i + 1) * expected.width, 9);
    });
  });

  // ggplot2 aborts on both; ggpbi draws with center alone. With bins, a
  // leftover boundary 0 would also trigger the grid rule (width 5, not 20/3).
  it.each([
    ['binwidth', oneToTen, { binwidth: 2, boundary: 0.5 }, { binwidth: 2 }],
    ['bins', [0, 5, 10, 15, 20], { bins: 4, boundary: 0 }, { bins: 4 }],
  ] as [string, number[], StatBinParams, StatBinParams][])(
    'center wins over boundary with %s',
    (_mode, values, both, alone) => {
      const xs = values.map(x => ({ x }));
      expect(statBin(xs, 'x', { ...both, center: 0 })).toEqual(statBin(xs, 'x', { ...alone, center: 0 }));
    },
  );
});

describe('Format Pane: Boundary 0 means "not set"', () => {
  /** Bar heights relative to the tallest, left to right. */
  const relativeHeights = (boundary: number) => {
    const bars = [...getBars(renderVisual({
      categories: [{ name: 'Value', role: 'x', values: oneToTen }],
      measures: [],
      objects: { layer1: { enabled: true, type: 'histogram' }, histogram: { binwidth: 5, boundary } },
    }).container)].sort((a, b) => Number(a.getAttribute('x')) - Number(b.getAttribute('x')));
    const heights = bars.map(b => Number(b.getAttribute('height')));
    const max = Math.max(...heights);
    return heights.map(h => Math.round((h / max) * 10) / 10);
  };

  it('Boundary 0 keeps ggplot2\'s alignment: counts 2, 5, 3 in (-2.5, 2.5], (2.5, 7.5], (7.5, 12.5]', () => {
    expect(relativeHeights(0)).toEqual([0.4, 1, 0.6]);
  });

  it('Boundary = Bin width puts the edges on its multiples: counts 5, 5 in (0, 5], (5, 10]', () => {
    expect(relativeHeights(5)).toEqual([1, 1]);
  });
});

// ---------------------------------------------------------------------------
// auto-geom detection
// ---------------------------------------------------------------------------

describe('auto-geom: histogram', () => {
  it('numeric x only → histogram', () => {
    const data = [{ x: 1 }, { x: 2 }, { x: 3 }];
    expect(inferGeom(data, { x: 'x' }).type).toBe('histogram');
  });

  it('numeric string x only → histogram', () => {
    const data = [{ x: '1.5' }, { x: '2.3' }, { x: '3.7' }];
    expect(inferGeom(data, { x: 'x' }).type).toBe('histogram');
  });

  it('categorical x only → bar (not histogram)', () => {
    const data = [{ x: 'A' }, { x: 'B' }, { x: 'C' }];
    expect(inferGeom(data, { x: 'x' }).type).toBe('bar');
  });

  it('numeric x + numeric y → point (not histogram)', () => {
    const data = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
    expect(inferGeom(data, { x: 'x', y: 'y' }).type).toBe('point');
  });
});

// ---------------------------------------------------------------------------
// pipeline integration
// ---------------------------------------------------------------------------

describe('pipeline: histogram', () => {
  it('resolves stat_bin for histogram geom', () => {
    const layer = { geom: { type: 'histogram' as const } };
    const stat = resolveLayerStat(layer, { x: 'x' });
    expect(stat).toBe('bin');
  });

  it('stat_bin overrides y in aes', () => {
    const built = buildPlot({
      data: simpleData,
      aes: { x: 'x' },
      layers: [{ geom: { type: 'histogram' } }],
      width: 600,
      height: 400,
    });
    // After stat_bin, y should be mapped to __bin_count
    expect(built.spec.aes.y).toBe(STAT_BIN_COUNT);
  });

  it.each([
    ['count', STAT_BIN_COUNT],
    ['density', STAT_BIN_DENSITY],
    ['ncount', STAT_BIN_NCOUNT],
    ['ndensity', STAT_BIN_NDENSITY],
  ] as const)('maps yAxis=%s to its computed statistic', (yAxis, expectedField) => {
    const built = buildPlot({
      data: simpleData,
      aes: { x: 'x' },
      layers: [{ geom: { type: 'histogram', yAxis } }],
      width: 600,
      height: 400,
    });

    expect(built.spec.aes.y).toBe(expectedField);
  });

  it('builds histogram layers with data', () => {
    const built = buildPlot({
      data: simpleData,
      aes: { x: 'x' },
      layers: [{ geom: { type: 'histogram', bins: 5 } }],
      width: 600,
      height: 400,
    });
    expect(built.layers.length).toBe(1);
    expect(built.layers[0].data.length).toBeGreaterThan(0);
  });

  it('histogram with custom binwidth', () => {
    const built = buildPlot({
      data: simpleData,
      aes: { x: 'x' },
      layers: [{ geom: { type: 'histogram', binwidth: 2 } }],
      width: 600,
      height: 400,
    });
    expect(built.layers[0].data.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// facets: stat_bin runs per panel (ggplot2 computes every stat per PANEL)
// ---------------------------------------------------------------------------

describe('pipeline: histogram in facets', () => {
  // Panel a covers 1–10, panel b 21–30.
  const facetData = [
    ...Array.from({ length: 10 }, (_, i) => ({ v: 1 + i, g: 'a' })),
    ...Array.from({ length: 10 }, (_, i) => ({ v: 21 + i, g: 'b' })),
  ];

  type Facet = { wrap: string; freeX?: boolean; freeY?: boolean };
  const build = (data: typeof facetData, facet?: Facet, horizontal = false) =>
    buildPlot({
      data,
      aes: horizontal ? { y: 'v' } : { x: 'v' },
      layers: [{
        geom: { type: 'histogram', binwidth: 5, boundary: 0, ...(horizontal && { orientation: 'y' as const }) },
      }],
      ...(facet && { facet }),
      width: 600,
      height: 400,
    }).spec.data as Array<Record<string, unknown>>;
  const edges = (rows: Array<Record<string, unknown>>) => rows.map(r => r[STAT_BIN_XMIN]);
  const panel = (rows: Array<Record<string, unknown>>, g: string) => rows.filter(r => r.g === g);
  const only = (g: string) => facetData.filter(d => d.g === g);

  it('keeps the facet field on every binned row and counts each panel on its own', () => {
    const rows = build(facetData, { wrap: 'g' });
    for (const g of ['a', 'b']) {
      expect(panel(rows, g).reduce((s, r) => s + Number(r[STAT_BIN_COUNT]), 0)).toBe(10);
    }
  });

  it('shares the bin breaks across panels when the binned scale is fixed (ggplot2 default)', () => {
    const rows = build(facetData, { wrap: 'g' });
    // Both panels get the bins an unfaceted histogram of all rows (1–30) gets.
    const all = edges(build(facetData));
    expect(edges(panel(rows, 'a'))).toEqual(all);
    expect(edges(panel(rows, 'b'))).toEqual(all);
    expect(all[0]).toBe(0);
    expect(all[all.length - 1]).toBeGreaterThanOrEqual(25);
  });

  it('bins each panel over its own range when the binned scale is free', () => {
    const rows = build(facetData, { wrap: 'g', freeX: true });
    expect(edges(panel(rows, 'a'))).toEqual(edges(build(only('a'))));
    expect(edges(panel(rows, 'b'))).toEqual(edges(build(only('b'))));
    expect(edges(panel(rows, 'a'))[0]).toBe(0);
    expect(edges(panel(rows, 'b'))[0]).toBe(20);
  });

  it('a horizontal histogram follows the y scale: shared unless freeY', () => {
    const all = edges(build(facetData, undefined, true));
    expect(edges(panel(build(facetData, { wrap: 'g' }, true), 'b'))).toEqual(all);
    expect(edges(panel(build(facetData, { wrap: 'g', freeX: true }, true), 'b'))).toEqual(all);
    expect(edges(panel(build(facetData, { wrap: 'g', freeY: true }, true), 'b')))
      .toEqual(edges(build(only('b'), undefined, true)));
  });
});

// ---------------------------------------------------------------------------
// orientation: 'y' — bins along y, counts along x
// ---------------------------------------------------------------------------

describe('geom_histogram: horizontal (orientation y, only y mapped)', () => {
  // Explicit breaks: four bins of width 2.5 over 0–10.
  const breaks = [0, 2.5, 5, 7.5, 10];

  it('bins the y field and maps the count to x', () => {
    const built = buildPlot({
      data: simpleData.map(d => ({ v: d.x })),
      aes: { y: 'v' },
      layers: [{ geom: { type: 'histogram', orientation: 'y', breaks } }],
      width: 600,
      height: 400,
    });
    expect(built.spec.aes.x).toBe(STAT_BIN_COUNT);
    expect(built.spec.aes.y).toBe('v');
    const rows = built.spec.data as Array<Record<string, unknown>>;
    expect(rows.map(r => r[STAT_BIN_COUNT])).toEqual([2, 3, 2, 3]);
  });

  it('renders one horizontal bar per bin, all standing on the same zero line', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    ggpbi()
      .data(simpleData.map(d => ({ v: d.x })))
      .aes({ y: 'v' })
      .geom('histogram', { orientation: 'y', breaks })
      .size(600, 400)
      .renderTo(container);

    const bars = Array.from(getBars(container));
    expect(bars.length).toBe(4);
    const lefts = new Set(bars.map(b => Number(b.getAttribute('x')).toFixed(3)));
    const tops = new Set(bars.map(b => Number(b.getAttribute('y')).toFixed(3)));
    expect(lefts.size).toBe(1);   // all start at x = 0
    expect(tops.size).toBe(4);    // stacked down the y axis, one per bin
    // Bars of 3 are 1.5× as long as bars of 2.
    const widths = bars.map(b => Number(b.getAttribute('width')));
    expect(Math.max(...widths) / Math.min(...widths)).toBeCloseTo(1.5, 5);
    for (const bar of bars) {
      expect(Number(bar.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(bar.getAttribute('height'))).toBeGreaterThan(0);
    }
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});

// ---------------------------------------------------------------------------
// DOM rendering (JSDOM)
// ---------------------------------------------------------------------------

describe('geom_histogram: DOM rendering', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('renders histogram bars', () => {
    ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .geom('histogram', { bins: 5 })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    expect(bars.length).toBeGreaterThan(0);
  });

  it('bars have correct SVG attributes', () => {
    ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .geom('histogram', { bins: 5 })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    for (const bar of bars) {
      expect(bar.getAttribute('x')).toBeTruthy();
      expect(bar.getAttribute('y')).toBeTruthy();
      expect(bar.getAttribute('width')).toBeTruthy();
      expect(bar.getAttribute('height')).toBeTruthy();
    }
  });

  it('histogram with color grouping renders bars for each group', () => {
    ggpbi()
      .data(groupedData)
      .aes({ x: 'x', color: 'g' })
      .geom('histogram', { bins: 5 })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    expect(bars.length).toBeGreaterThan(5); // Multiple groups
  });

  it('histogram auto-detection works (no explicit geom)', () => {
    ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    expect(bars.length).toBeGreaterThan(0);
  });

  it('histogram with position=stack', () => {
    ggpbi()
      .data(groupedData)
      .aes({ x: 'x', color: 'g' })
      .geom('histogram', { bins: 5, position: 'stack' })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    expect(bars.length).toBeGreaterThan(0);
  });

  it('histogram with custom alpha', () => {
    ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .geom('histogram', { bins: 5, alpha: 0.5 })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    for (const bar of bars) {
      const opacity = bar.getAttribute('opacity');
      if (opacity) expect(parseFloat(opacity)).toBeCloseTo(0.5, 1);
    }
  });

  it('histogram accessibility: aria attributes', () => {
    ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .geom('histogram', { bins: 5 })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    for (const bar of bars) {
      expect(bar.getAttribute('role')).toBe('listitem');
      expect(bar.getAttribute('tabindex')).toBe('0');
      expect(bar.getAttribute('aria-label')).toBeTruthy();
    }
  });

  it('histogram with breaks parameter', () => {
    ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .geom('histogram', { breaks: [0, 3, 6, 10] })
      .size(600, 400)
      .renderTo(container);

    const bars = getBars(container);
    // 3 bins from breaks
    expect(bars.length).toBe(3);
  });

  it('histogram fluent API type safety', () => {
    // This should compile without errors
    const spec = ggpbi()
      .data(simpleData)
      .aes({ x: 'x' })
      .geom('histogram', {
        bins: 20,
        binwidth: 1,
        boundary: 0,
        closed: 'left',
        pad: true,
        drop: 'extremes',
        alpha: 0.7,
        color: '#ff0000',
      })
      .spec();

    expect(spec.layers[0].geom.type).toBe('histogram');
  });
});
