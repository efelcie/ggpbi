import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { buildPlot } from '../src/pipeline';
import { describePlot } from '../src/describe';
import { parseR } from '../src/r-parse';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseCode } from '../src/code-parse';
import type { PlotSpec, DataPoint } from '../src/types';

// Invented monthly actuals with a shared "scale max" (the largest value of
// a sibling chart the reader compares against).
const sales: DataPoint[] = [
  { m: 'Jan', ac: 40, cap: 120 },
  { m: 'Feb', ac: 55, cap: 120 },
];
const small: DataPoint[] = [
  { m: 'Jan', ac: 5, cap: 120 },
  { m: 'Feb', ac: 8, cap: 120 },
];

const barWithBlank = (data: DataPoint[]): PlotSpec => ggpbi()
  .data(data)
  .aes({ x: 'm', y: 'ac' })
  .geom('col')
  .layer({ geom: { type: 'blank' }, aes: { y: 'cap' } })
  .spec();

const yDomain = (spec: PlotSpec): number[] =>
  (buildPlot(spec).scales.y as any).domain().map(Number);

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

describe('geom_blank', () => {
  it('widens the y scale to its value without drawing', () => {
    expect(yDomain(barWithBlank(sales))[1]).toBeGreaterThanOrEqual(120);

    ggpbi().data(sales).aes({ x: 'm', y: 'ac' }).geom('col')
      .layer({ geom: { type: 'blank' }, aes: { y: 'cap' } })
      .size(600, 400).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-bar')).toHaveLength(2);
    // The layer keeps its (empty) group like any layer; nothing is drawn in it.
    const groups = [...el.querySelectorAll('.ggpbi-layer-blank')];
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) expect(g.childElementCount).toBe(0);
  });

  it('two charts with the same blank value share the y domain', () => {
    expect(yDomain(barWithBlank(small))).toEqual(yDomain(barWithBlank(sales)));
  });

  it('an all-blank cap changes nothing', () => {
    const noCap = sales.map(d => ({ ...d, cap: null }));
    const without = ggpbi().data(noCap).aes({ x: 'm', y: 'ac' }).geom('col').spec();
    expect(yDomain(barWithBlank(noCap))).toEqual(yDomain(without));
  });

  it('bars still stand on zero', () => {
    expect(yDomain(barWithBlank(sales))[0]).toBe(0);
  });

  it('free facet scales: each panel widens to its own blank value', () => {
    const data: DataPoint[] = [
      { r: 'North', m: 'Jan', ac: 40, cap: 300 },
      { r: 'North', m: 'Feb', ac: 55, cap: 300 },
      { r: 'South', m: 'Jan', ac: 5, cap: 30 },
      { r: 'South', m: 'Feb', ac: 8, cap: 30 },
    ];
    ggpbi().data(data).aes({ x: 'm', y: 'ac' }).geom('col')
      .layer({ geom: { type: 'blank' }, aes: { y: 'cap' } })
      .facet({ col: 'r', freeY: true })
      .size(800, 400).renderTo(el);
    // Each panel's tallest bar is a fraction of its own cap: 55/300 vs 8/30.
    const heights = [...el.querySelectorAll('.ggpbi-bar')]
      .map(b => parseFloat(b.getAttribute('height')!));
    const north = Math.max(heights[0], heights[1]);
    const south = Math.max(heights[2], heights[3]);
    expect(south / north).toBeCloseTo((8 / 30) / (55 / 300), 1);
  });

  it('a blank x widens the x axis like a blank y the y axis (horizontal bars)', () => {
    const data: DataPoint[] = [{ c: 'a', v: 5, cap: 200 }, { c: 'b', v: 120, cap: 200 }];
    const spec = ggpbi().data(data).aes({ x: 'v', y: 'c' }).geom('col', { orientation: 'y' })
      .layer({ geom: { type: 'blank' }, aes: { x: 'cap' } }).spec();
    const x = (buildPlot(spec).scales.x as any).domain().map(Number);
    expect(x[0]).toBe(0);
    expect(x[1]).toBeGreaterThanOrEqual(200);
  });

  it('is left out of the accessible description', () => {
    const text = describePlot(
      [{ geom: 'col', stat: 'identity' }, { geom: 'blank', stat: 'identity' }] as any,
      { x: 'm', y: 'ac' },
    )!;
    const withoutBlank = describePlot([{ geom: 'col', stat: 'identity' }] as any, { x: 'm', y: 'ac' });
    expect(text).toBe(withoutBlank);
  });

  it('a blank first layer does not lead the description', () => {
    const text = describePlot(
      [{ geom: 'blank', stat: 'identity' }, { geom: 'boxplot', stat: 'boxplot' }] as any,
      { x: 'm', y: 'ac' },
    );
    expect(text).toBe(describePlot([{ geom: 'boxplot', stat: 'boxplot' }] as any, { x: 'm', y: 'ac' }));
  });

  // Per-layer aes() is not in the code views yet (r-parse says so), so the
  // layer reads as geom_blank() like any layer with its own measure.
  it('writes and reads geom_blank in the R dialect', () => {
    const r = specToR(barWithBlank(sales));
    expect(r).toContain('geom_blank()');
    const back = parseR(r);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.patch.layers.map(l => l.type)).toEqual(['col', 'blank']);
  });

  it('round-trips through the ggpbi code view', () => {
    const code = specToCode(barWithBlank(sales));
    expect(code).toContain(".geom('blank')");
    const back = parseCode(code);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.patch.layers!.map(l => l.type)).toEqual(['col', 'blank']);
  });
});
