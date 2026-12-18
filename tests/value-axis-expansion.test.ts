import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { buildPlot } from '../src/pipeline';
import type { DataPoint, PlotSpec } from '../src/types';

// ggplot2 trains a bar's value axis on ymin = 0 as well as the values, then
// expands that range by 5 %. ggpbi keeps the zero end on the panel edge.
// So the domain of a bar chart depends on 0 and its largest value only —
// two charts with the same maximum get the same scale (IBCS CH 4.1).

const rows = (vals: number[]): DataPoint[] => vals.map((v, i) => ({ m: `m${i}`, v }));
const cols = (vals: number[]) => ggpbi().data(rows(vals)).aes({ x: 'm', y: 'v' }).geom('col');
const dom = (spec: PlotSpec, axis: 'x' | 'y' = 'y'): number[] =>
  (buildPlot(spec).scales[axis] as any).domain().map((n: number) => Math.round(Number(n) * 1e6) / 1e6);

describe('value axis of bars: zero joins before the 5 % expansion', () => {
  it('the smallest bar does not move the top: 40, 5 and 0 all give [0, 126]', () => {
    expect(dom(cols([40, 120]).spec())).toEqual([0, 126]);
    expect(dom(cols([5, 120]).spec())).toEqual([0, 126]);
    expect(dom(cols([0, 120]).spec())).toEqual([0, 126]);
  });

  it('negative and positive bars expand both ends by 5 % of the full range', () => {
    expect(dom(cols([-10, 120]).spec())).toEqual([-16.5, 126.5]);
  });

  it('all-negative bars keep zero on the top edge', () => {
    expect(dom(cols([-120, -40]).spec())).toEqual([-126, 0]);
  });

  it('a set max wins over the expansion', () => {
    expect(dom(cols([40, 120]).scale({ y: { max: 200 } }).spec())).toEqual([0, 200]);
    expect(dom(cols([5, 120]).scale({ y: { max: 200 } }).spec())).toEqual([0, 200]);
  });

  it('a set min and max are exact', () => {
    expect(dom(cols([5, 120]).scale({ y: { min: -50, max: 200 } }).spec())).toEqual([-50, 200]);
  });

  it('stacked bars: the stack top counts, not the single values', () => {
    const data: DataPoint[] = [
      { m: 'a', g: 'p', v: 70 }, { m: 'a', g: 'q', v: 50 },
      { m: 'b', g: 'p', v: 10 }, { m: 'b', g: 'q', v: 20 },
    ];
    const spec = ggpbi().data(data).aes({ x: 'm', y: 'v', color: 'g' }).geom('col', { position: 'stack' }).spec();
    expect(dom(spec)).toEqual([0, 126]);
  });

  it('horizontal bars: the same rule on x', () => {
    const data: DataPoint[] = [{ c: 'a', v: 5 }, { c: 'b', v: 120 }];
    const spec = ggpbi().data(data).aes({ x: 'v', y: 'c' }).geom('col', { orientation: 'y' }).spec();
    expect(dom(spec, 'x')).toEqual([0, 126]);
  });

  it('lines are unchanged: no baseline, plain 5 % of the data range', () => {
    const spec = ggpbi().data(rows([40, 120])).aes({ x: 'm', y: 'v' }).geom('line').spec();
    expect(dom(spec)).toEqual([36, 124]);
  });
});

describe('faceted bars: the same rule per panel', () => {
  let el: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '';
    el = document.createElement('div');
    document.body.appendChild(el);
  });

  it('free y: the bar for a panel maximum fills 1/1.05 of every panel', () => {
    const data: DataPoint[] = [
      { r: 'N', m: 'a', v: 40 }, { r: 'N', m: 'b', v: 300 },
      { r: 'S', m: 'a', v: 5 }, { r: 'S', m: 'b', v: 30 },
    ];
    ggpbi().data(data).aes({ x: 'm', y: 'v' }).geom('col')
      .facet({ col: 'r', freeY: true }).size(800, 400).renderTo(el);
    const h = [...el.querySelectorAll('.ggpbi-bar')].map(b => parseFloat(b.getAttribute('height')!));
    // Panels are equally tall, so each panel's tallest bar has the same height.
    expect(h[3]).toBeCloseTo(h[1], 6);
    // And the small bars keep their ratio to their panel's maximum.
    expect(h[2] / h[3]).toBeCloseTo(5 / 30, 6);
    expect(h[0] / h[1]).toBeCloseTo(40 / 300, 6);
  });

  it('free y, dodged bars: the smallest bar does not move a panel top', () => {
    const data: DataPoint[] = [
      { r: 'N', m: 'a', v: 5 }, { r: 'N', m: 'b', v: 300 },
      { r: 'S', m: 'a', v: 250 }, { r: 'S', m: 'b', v: 300 },
    ];
    ggpbi().data(data).aes({ x: 'm', y: 'v' }).geom('col', { position: 'dodge' })
      .facet({ col: 'r', freeY: true }).size(800, 400).renderTo(el);
    const h = [...el.querySelectorAll('.ggpbi-bar')].map(b => parseFloat(b.getAttribute('height')!));
    // Both panels top out at 300, so both 300 bars are equally tall.
    expect(h[3]).toBeCloseTo(h[1], 6);
  });
});

describe('room for labels above the bars', () => {
  const top = (dy: string): number => {
    const el = document.createElement('div');
    ggpbi()
      .data([{ m: 'Jan', v: 86 }, { m: 'Dec', v: 125 }])
      .aes({ x: 'm', y: 'v', label: 'v' })
      .geom('col', {})
      .geom('text', { dy })
      .size(640, 320)
      .renderTo(el);
    const label = [...el.querySelectorAll('text.ggpbi-text')].find(t => t.textContent === '125')!;
    const size = Number(label.getAttribute('font-size'));
    // Upper edge of the digits: 0.8 em above the baseline.
    return Number(label.getAttribute('y')) + parseFloat(label.getAttribute('dy')!) * size - 0.8 * size;
  };

  it('keeps the label of the highest bar inside the panel', () => {
    expect(top('-0.5em')).toBeGreaterThanOrEqual(-0.01);
    expect(top('-1.2em')).toBeGreaterThanOrEqual(-0.01);
  });
});
