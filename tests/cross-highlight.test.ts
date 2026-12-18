/**
 * Cross-highlight: a selection made in another Power BI visual arrives as a
 * `highlights` array next to each value column. ggpbi keeps it per row and
 * draws the selected share solid over the faded full mark.
 *
 * (tests/highlight.test.ts is gghighlight, a different feature.)
 */
import { describe, it, expect } from 'vitest';
import { fromDataView, countRows } from '../src/powerbi';
import {
  HIGHLIGHT_VALUES, highlightValuesOf, hasCrossHighlight, isRowHighlighted,
} from '../src/cross-highlight';
import { statCount, statBin, stats } from '../src/stats';
import { bindData, type BoundPoint } from '../src/bind-data';
import { applyStack, applyFill } from '../src/position';
import type { AesMapping, DataPoint } from '../src/types';

describe('fromDataView keeps highlights', () => {
  const cat = { source: { displayName: 'cat', roles: { x: true } }, values: ['a', 'b', 'c'] };
  const col = (extra: object = {}, groupName?: string) => ({
    source: { displayName: 'v', roles: { y: true }, ...(groupName && { groupName }) },
    values: [100, 50, 80], ...extra,
  });
  // Series mode reads the Color field's name from values.source.
  const convert = (values: any[], source?: object) =>
    fromDataView({ categorical: { categories: [cat], values: Object.assign(values, source ? { source } : {}) } });
  const keyOf = (row: DataPoint) => Object.keys(row).find(k => row[k] === 100 || row[k] === 50 || row[k] === 80)!;

  it('keeps each row’s highlight under HIGHLIGHT_VALUES, keyed like its value', () => {
    const rows = convert([col({ highlights: [30, null, 0] })]);
    expect(highlightValuesOf(rows[0])).toEqual({ [keyOf(rows[0])]: 30 });
    expect(highlightValuesOf(rows[1])![keyOf(rows[1])]).toBeNull();
    expect(highlightValuesOf(rows[2])![keyOf(rows[2])]).toBe(0);   // 0 is selected, not null
    expect(rows.map(isRowHighlighted)).toEqual([true, false, true]);
  });

  it('no highlights array: no map, not active', () => {
    const rows = convert([col()]);
    expect(highlightValuesOf(rows[0])).toBeUndefined();
    expect(hasCrossHighlight(rows)).toBe(false);
  });

  it('all null: active, nothing highlighted', () => {
    const rows = convert([col({ highlights: [null, null, null] })]);
    expect(hasCrossHighlight(rows)).toBe(true);
    expect(rows.some(isRowHighlighted)).toBe(false);
  });

  it('series mode: each category × series row carries its own group’s highlight', () => {
    const rows = convert(
      [col({ highlights: [1, null, null] }, 'g1'), col({ highlights: [null, 2, null] }, 'g2')],
      { displayName: 's', roles: { color: true } },
    );
    // rows are category-major: a|g1, a|g2, b|g1, b|g2, …
    expect(rows.map(isRowHighlighted)).toEqual([true, false, false, true, false, false]);
  });

  it('the map is invisible to Object.keys and JSON', () => {
    const [row] = convert([col({ highlights: [30, null, 0] })]);
    expect(JSON.stringify(row)).not.toContain('30');
  });
});

describe('stats aggregate the share', () => {
  const H = HIGHLIGHT_VALUES;
  const rows: DataPoint[] = [
    { cat: 'a', v: 10, w: 2, [H]: { v: 10 } },
    { cat: 'a', v: 20, w: 3, [H]: { v: null } },
    { cat: 'b', v: 5, w: 1, [H]: { v: 2 } },
    { cat: 'c', v: 7, w: 1, [H]: { v: null } },
  ];
  const by = (out: DataPoint[], c: string) => out.find(r => r.cat === c)!;

  it('count: highlighted rows per group, null when none', () => {
    const out = statCount(rows, 'cat');
    expect(['a', 'b', 'c'].map(c => highlightValuesOf(by(out, c)))).toEqual([{ __count: 1 }, { __count: 1 }, { __count: null }]);
  });

  it('count with weight: the weights of highlighted rows', () => {
    expect(highlightValuesOf(by(statCount(rows, 'cat', undefined, 'w'), 'a'))).toEqual({ __count: 2 });
  });

  it('sum: sum of shares; replaces the copied first-row map', () => {
    const out = stats.sum(rows, { x: 'cat', y: 'v' } as AesMapping).data;
    expect(['a', 'b', 'c'].map(c => highlightValuesOf(by(out, c)))).toEqual([{ __sum: 10 }, { __sum: 2 }, { __sum: null }]);
  });

  it('bin: count share per bin; density and ncount use the full totals', () => {
    const xs = [1, 2, 3, 4].map((x, i) => ({ x, [H]: { x: i === 0 || i === 3 ? x : null } }));
    const out = statBin(xs, 'x', { breaks: [0, 2, 4] });
    expect(out.map(highlightValuesOf)).toEqual([0, 1].map(() => ({
      __bin_count: 1, __bin_density: 0.125, __bin_ncount: 0.5, __bin_ndensity: 0.5,
    })));
  });

  it('bin: pad bins carry all-null shares', () => {
    const xs = [1, 3].map(x => ({ x, [H]: { x } }));
    const out = statBin(xs, 'x', { breaks: [0, 2, 4], pad: true });
    expect(highlightValuesOf(out[0])).toEqual({
      __bin_count: null, __bin_density: null, __bin_ncount: null, __bin_ndensity: null,
    });
    expect(highlightValuesOf(out[out.length - 1])!.__bin_count).toBeNull();
  });

  it('counted bars of the Power BI count path aggregate too', () => {
    expect(highlightValuesOf(countRows(rows, ['cat'])[0])).toEqual({ __count: 1 });
  });

  it('no maps in, no maps out', () => {
    const plain = rows.map(({ cat, v }) => ({ cat, v }));
    expect(statCount(plain, 'cat').some(r => highlightValuesOf(r))).toBe(false);
    expect(stats.sum(plain, { x: 'cat', y: 'v' } as AesMapping).data.some(r => highlightValuesOf(r))).toBe(false);
    expect(statBin(plain.map(r => ({ x: r.v })), 'x', { breaks: [0, 10, 20] }).some(r => highlightValuesOf(r))).toBe(false);
  });
});

describe('bind and position', () => {
  const H = HIGHLIGHT_VALUES;

  it('bindData exposes the share of x and y and the row state', () => {
    const [p] = bindData([{ cat: 'a', v: 100, [H]: { v: 30 } }], { x: 'cat', y: 'v' } as AesMapping);
    expect(p.hl).toEqual({ x: undefined, y: 30, on: true });
  });

  it('raw Y next to a Tooltips measure: the full value when highlighted, else null', () => {
    const aes = { x: 'cat', y: 'yRaw1' } as AesMapping;
    const [on, off] = bindData([{ cat: 'a', yRaw1: 40, [H]: { t: 5 } }, { cat: 'b', yRaw1: 9, [H]: { t: null } }], aes);
    expect([on.hl, off.hl]).toEqual([{ x: undefined, y: 40, on: true }, { x: undefined, y: null, on: false }]);
  });

  it('beside a field with its own highlight, a numeric category has no share', () => {
    const row = { yr: 2020, v: 100, [H]: { v: 30 } };
    expect(bindData([row], { x: 'v', y: 'yr' } as AesMapping)[0].hl).toEqual({ x: 30, y: undefined, on: true });
    expect(bindData([row], { x: 'yr', y: 'v' } as AesMapping)[0].hl).toEqual({ x: undefined, y: 30, on: true });
  });

  it('no map: no hl', () => {
    expect(bindData([{ cat: 'a', v: 1 }], { x: 'cat', y: 'v' } as AesMapping)[0].hl).toBeUndefined();
  });

  const pt = (x: string, color: string, y: number, share: number | null) =>
    ({ x, y, color, hl: { y: share, on: share != null }, datum: {} }) as BoundPoint;

  it('stack: one consolidated share per series block, from the block’s base, clamped', () => {
    const out = applyStack([pt('a', 's1', 10, 10), pt('a', 's1', 20, 5), pt('a', 's2', 30, null), pt('b', 's1', 10, 40)]);
    expect(out.map(p => [p._s0, p._s1])).toEqual([[0, 15], [undefined, undefined], [undefined, undefined], [0, 10]]);
  });

  it('stack: negative values mirror below zero', () => {
    expect(applyStack([pt('a', 's1', -10, -4)]).map(p => [p._s0, p._s1])).toEqual([[-4, 0]]);
  });

  it('stack: a later series block starts its share at its own base', () => {
    const out = applyStack([pt('a', 's1', 10, null), pt('a', 's2', 30, 12)]);
    expect([out[1]._s0, out[1]._s1]).toEqual([10, 22]);
  });

  it('stack, horizontal: the share is read from x', () => {
    const p = { x: 10, y: 'a', color: 's1', hl: { x: 4, y: undefined, on: true }, datum: {} } as BoundPoint;
    expect(applyStack([p], 'y').map(q => [q._s0, q._s1])).toEqual([[0, 4]]);
  });

  it('fill: shares use the segment totals', () => {
    const out = applyFill([pt('a', 's1', 10, 10), pt('a', 's1', 20, 5), pt('a', 's2', 30, null)]);
    expect([out[0]._s0, out[0]._s1]).toEqual([0, 0.25]);
  });
});
