/**
 * Which rows does a mark stand for? (#321, step 2)
 *
 * A click on any mark cross-filters by exactly those rows: a point by its
 * own row, a line by its series, a box by its category, a histogram bin
 * by the rows the stat counted into it.
 */
import { describe, it, expect } from 'vitest';
import { markRows, RowIndex, SOURCE_ROWS, type MarkRowsContext } from '../src/mark-rows';
import { statBin, statCount, stats } from '../src/stats';
import type { DataPoint } from '../src/types';

const rows: DataPoint[] = [
  { cyl: '4', gear: '3', am: 'auto', mpg: 21, wt: 2.2 },
  { cyl: '4', gear: '4', am: 'auto', mpg: 24, wt: 2.3 },
  { cyl: '6', gear: '3', am: 'manual', mpg: 18, wt: 3.1 },
  { cyl: '6', gear: '4', am: 'auto', mpg: 19, wt: 3.4 },
  { cyl: '8', gear: '3', am: 'manual', mpg: 15, wt: 3.9 },
];

const ctx = (over: Partial<MarkRowsContext> = {}): MarkRowsContext => ({
  rows,
  aes: { x: 'wt', y: 'mpg', color: 'am' },
  facetFields: [],
  ...over,
});

describe('markRows', () => {
  it("'row' stands for the datum itself", () => {
    expect(markRows('row', rows[2], ctx())).toEqual([rows[2]]);
  });

  it("'group' stands for every row of the same series (colour)", () => {
    expect(markRows('group', rows[0], ctx())).toEqual([rows[0], rows[1], rows[3]]);
  });

  it("'group' keeps to the mark's facet panel", () => {
    const got = markRows('group', rows[0], ctx({ facetFields: ['gear'] }));
    expect(got).toEqual([rows[0]]);
  });

  it("'group-x' adds the category on x (a box, a violin)", () => {
    const got = markRows('group-x', rows[1], ctx({ aes: { x: 'cyl', y: 'mpg', color: 'am' } }));
    expect(got).toEqual([rows[0], rows[1]]);
  });

  it("'group-y' adds the category on y", () => {
    const got = markRows('group-y', rows[2], ctx({ aes: { x: 'mpg', y: 'cyl' } }));
    expect(got).toEqual([rows[2], rows[3]]);
  });

  it('a series field the datum does not carry is ignored, not matched as undefined', () => {
    // A computed row without the colour field: the series is "everything".
    const fitted = { wt: 2.5, mpg: 20 };
    expect(markRows('group', fitted, ctx())).toEqual(rows);
  });

  it('rows recorded by a stat win over every rule', () => {
    const counted = { wt: 3, [SOURCE_ROWS]: [rows[4]] } as DataPoint;
    expect(markRows('row', counted, ctx())).toEqual([rows[4]]);
    expect(markRows('group', counted, ctx())).toEqual([rows[4]]);
  });

  it('dates compare by time, not by object', () => {
    const a = { d: new Date('2026-01-01'), s: 'x' };
    const b = { d: new Date('2026-01-01'), s: 'y' };
    const c = { d: new Date('2026-02-01'), s: 'z' };
    const got = markRows('group-x', { d: new Date('2026-01-01') }, ctx({ rows: [a, b, c], aes: { x: 'd' } }));
    expect(got).toEqual([a, b]);
  });
});

describe('markRows: grouping as the geom groups', () => {
  it("a series groups only by the geom's own aesthetics (a line: group and colour, not shape)", () => {
    const got = markRows('group', rows[0], ctx({ aes: { x: 'wt', y: 'mpg', color: 'am', shape: 'cyl' } }), ['group', 'color']);
    expect(got).toEqual([rows[0], rows[1], rows[3]]);
  });

  it('default series grouping is the colour', () => {
    const got = markRows('group', rows[0], ctx({ aes: { x: 'wt', y: 'mpg', color: 'am', fill: 'cyl' } }));
    expect(got).toEqual([rows[0], rows[1], rows[3]]);
  });

  it('a field no source row carries is ignored (the pseudo x of a Y-only boxplot)', () => {
    // The pipeline adds __x_all: '' to Y-only data; the host rows lack it.
    const datum = { ...rows[0], __x_all: '' } as DataPoint;
    const got = markRows('group-x', datum, ctx({ aes: { x: '__x_all', y: 'mpg' } }));
    expect(got).toEqual(rows);
  });

  it('a shared index gives the same rows as a scan, and is reused', () => {
    const index = new RowIndex(rows);
    const c = ctx({ index, aes: { x: 'cyl', y: 'mpg', color: 'am' } });
    expect(markRows('group-x', rows[1], c)).toEqual([rows[0], rows[1]]);
    expect(markRows('group-x', rows[2], c)).toEqual([rows[2]]);
    expect(markRows('group', rows[2], c)).toEqual([rows[2], rows[4]]);
  });
});

describe('stats record the rows behind each computed row', () => {
  it('statBin: each bin carries exactly the rows it counted, edges included', () => {
    const data: DataPoint[] = [0, 1, 1, 2, 3, 4, 5, 5].map((x, i) => ({ x, i }));
    const bins = statBin(data, 'x', { bins: 5 });
    let total = 0;
    for (const bin of bins) {
      const own = (bin as any)[SOURCE_ROWS] as DataPoint[] | undefined;
      expect(own, `bin ${bin.__bin_xmin}–${bin.__bin_xmax}`).toBeDefined();
      expect(own!.length).toBe(bin.__bin_count);
      for (const r of own!) expect(data).toContain(r);
      total += own!.length;
    }
    expect(total).toBe(data.length);
  });

  it('statBin with colour: a bin carries only its own colour group', () => {
    const data: DataPoint[] = [
      { x: 1, g: 'a' }, { x: 1.2, g: 'b' }, { x: 5, g: 'a' }, { x: 5.1, g: 'b' },
    ];
    const bins = statBin(data, 'x', { bins: 2 }, 'g');
    const filled = bins.filter((bin) => bin.__bin_count > 0);
    expect(filled.length).toBeGreaterThan(0);
    for (const bin of filled) {
      const own = (bin as any)[SOURCE_ROWS] as DataPoint[];
      expect(own.length).toBe(bin.__bin_count);
      for (const r of own) expect(r.g).toBe(bin.g);
    }
  });

  it('statCount: each bar carries its counted rows', () => {
    const counted = statCount(rows, 'cyl', 'am');
    const six = counted.find((r) => r.cyl === '6' && r.am === 'auto')!;
    expect((six as any)[SOURCE_ROWS]).toEqual([rows[3]]);
    const fourAuto = counted.find((r) => r.cyl === '4')!;
    expect((fourAuto as any)[SOURCE_ROWS]).toEqual([rows[0], rows[1]]);
  });

  it('stat sum: each summed bar carries its rows', () => {
    const { data } = stats.sum(rows, { x: 'cyl', y: 'mpg' });
    const four = data.find((r) => r.cyl === '4')!;
    expect((four as any)[SOURCE_ROWS]).toEqual([rows[0], rows[1]]);
  });
});
