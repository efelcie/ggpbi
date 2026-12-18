import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { buildPlot } from '../src/pipeline';
import type { DataPoint } from '../src/types';

// Invented long table: three regions, a text column (x = 1, label) and a
// bar column (the variance in `bar`), as a table with a bar column needs.
const regions = ['North', 'South', 'East'];
const delta = [10, -5, 13];
const long: DataPoint[] = regions.flatMap((region, i) => [
  { region, col: 'AC', x: 1, zero: 0, label: 100 + i },
  { region, col: 'bar', bar: delta[i], zero: 0 },
]);

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const finite = (node: Element, ...attrs: string[]): boolean =>
  attrs.every(a => Number.isFinite(Number(node.getAttribute(a))));

/** Panels left to right with their width and the marks inside. */
const panels = (root: HTMLElement) => [...root.querySelectorAll('.ggpbi-facet')].map(f => ({
  width: Number(f.querySelector('.ggpbi-panel')!.getAttribute('width')),
  bars: [...f.querySelectorAll('.ggpbi-bar')],
  texts: [...f.querySelectorAll('.ggpbi-text')],
  points: [...f.querySelectorAll('.ggpbi-point')],
}));

describe('positions mapped by the layers only (aes(y = region) + geom_col(aes(x = bar)))', () => {
  it('unfaceted: the x scale is continuous and trained on every layer', () => {
    const built = buildPlot(ggpbi().data(long).aes({ y: 'region' })
      .geom('text', { aes: { x: 'x', label: 'label' } })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
      .spec());
    expect(built.scales.xType).toBe('linear');
    const [lo, hi] = (built.scales.x as any).domain().map(Number);
    expect(lo).toBeLessThanOrEqual(-5);
    expect(hi).toBeGreaterThanOrEqual(13);

    ggpbi().data(long).aes({ y: 'region' })
      .geom('text', { aes: { x: 'x', label: 'label' } })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
      .size(400, 240).renderTo(el);
    const bars = [...el.querySelectorAll('.ggpbi-bar')];
    expect(bars).toHaveLength(3);
    for (const b of bars) expect(finite(b, 'x', 'width')).toBe(true);
  });

  it('the code views keep the aesthetics where the user put them', () => {
    const built = buildPlot(ggpbi().data(long).aes({ y: 'region' })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' }).showCode().spec());
    expect(built.codeText).toContain(".aes({ y: 'region' })");
  });

  it('a bar layer with its own continuous x and the plot\'s discrete y turns horizontal by itself', () => {
    const built = buildPlot(ggpbi().data(long).aes({ y: 'region' })
      .geom('col', { aes: { x: 'bar' } }).spec());
    expect((built.layers[0].geom as { orientation?: string }).orientation).toBe('y');
  });

  it('free x facets: the bar panel and the text panel each train on their own layers', () => {
    ggpbi().data(long).aes({ y: 'region' })
      .geom('text', { aes: { x: 'x', label: 'label' } })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
      .facet({ col: 'col', freeX: true })
      .size(600, 240).renderTo(el);
    const [text, bar] = panels(el);
    expect(text.texts).toHaveLength(3);
    for (const t of text.texts) expect(finite(t, 'x', 'y')).toBe(true);
    expect(bar.bars).toHaveLength(3);
    for (const b of bar.bars) {
      expect(finite(b, 'x', 'width')).toBe(true);
      expect(Number(b.getAttribute('x'))).toBeGreaterThanOrEqual(0);
      expect(Number(b.getAttribute('x')) + Number(b.getAttribute('width'))).toBeLessThanOrEqual(bar.width + 0.01);
    }
  });

  it('free y facets: the same, mirrored (vertical bars, rows as panels)', () => {
    const tall = long.map(d => ({ ...d, y: d.x }));
    ggpbi().data(tall).aes({ x: 'region' })
      .geom('text', { aes: { y: 'y', label: 'label' } })
      .geom('col', { aes: { y: 'bar' } })
      .facet({ row: 'col', freeY: true })
      .size(400, 400).renderTo(el);
    const bars = [...el.querySelectorAll('.ggpbi-bar')];
    expect(bars).toHaveLength(3);
    for (const b of bars) expect(finite(b, 'y', 'height')).toBe(true);
    const texts = [...el.querySelectorAll('.ggpbi-text')];
    expect(texts).toHaveLength(3);
    for (const t of texts) expect(finite(t, 'x', 'y')).toBe(true);
  });

  it('any geom: two point layers with their own x fields share each free panel', () => {
    const data: DataPoint[] = [
      { g: 'a', p: 'one', lo: 1, hi: 5 },
      { g: 'b', p: 'one', lo: 2, hi: 4 },
      { g: 'a', p: 'two', lo: 100, hi: 300 },
      { g: 'b', p: 'two', lo: 150, hi: 200 },
    ];
    ggpbi().data(data).aes({ y: 'g' })
      .geom('point', { aes: { x: 'lo' } })
      .geom('point', { aes: { x: 'hi' } })
      .facet({ col: 'p', freeX: true })
      .size(600, 240).renderTo(el);
    for (const panel of panels(el)) {
      expect(panel.points).toHaveLength(4);
      for (const pt of panel.points) {
        const cx = Number(/translate\(([-\d.e]+)/.exec(pt.getAttribute('transform')!)![1]);
        expect(cx).toBeGreaterThan(0);
        expect(cx).toBeLessThan(panel.width);
      }
    }
  });

  it('a fixed x scale over the facets trains on every panel\'s layers', () => {
    ggpbi().data(long).aes({ y: 'region' })
      .geom('text', { aes: { x: 'x', label: 'label' } })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
      .facet({ col: 'col' })
      .size(600, 240).renderTo(el);
    for (const b of el.querySelectorAll('.ggpbi-bar')) expect(finite(b, 'x', 'width')).toBe(true);
  });
});

describe('a single value on a continuous axis (ggplot2 zero-width range)', () => {
  const one = (v: number) => buildPlot(ggpbi()
    .data([{ g: 'a', v }, { g: 'b', v }]).aes({ x: 'v', y: 'g' }).geom('point').spec());

  it('widens by 0.05 on each side, the value in the middle: 1 → [0.95, 1.05], 0 → [-0.05, 0.05]', () => {
    const at1 = (one(1).scales.x as any).domain().map(Number);
    expect(at1[0]).toBeCloseTo(0.95, 6);
    expect(at1[1]).toBeCloseTo(1.05, 6);
    const at0 = (one(0).scales.x as any).domain().map(Number);
    expect(at0[0]).toBeCloseTo(-0.05, 6);
    expect(at0[1]).toBeCloseTo(0.05, 6);
  });

  it('a free x panel with all text at x = 1 centres it', () => {
    ggpbi().data(long).aes({ y: 'region' })
      .geom('text', { aes: { x: 'x', label: 'label' } })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
      .facet({ col: 'col', freeX: true })
      .size(600, 240).renderTo(el);
    const [text] = panels(el);
    for (const t of text.texts) expect(Number(t.getAttribute('x'))).toBeCloseTo(text.width / 2, 1);
  });

  it('expand_limits(x = 0) as a blank layer: [0, 1] expanded, hjust = 1 ends the numbers near the right edge', () => {
    ggpbi().data(long).aes({ y: 'region' })
      .geom('text', { aes: { x: 'x', label: 'label' }, hjust: 1 })
      .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
      .layer({ geom: { type: 'blank' }, aes: { x: 'zero' } })
      .facet({ col: 'col', freeX: true })
      .size(600, 240).renderTo(el);
    const [text, bar] = panels(el);
    // [0, 1] + 5 % (and the labels' own room) on each side: x = 1 is the
    // right end of the numbers, close to the panel's right edge.
    for (const t of text.texts) {
      const x = Number(t.getAttribute('x'));
      expect(x).toBeGreaterThan(text.width * 0.85);
      expect(x).toBeLessThan(text.width);
      expect(t.getAttribute('text-anchor')).toBe('end');
    }
    // The bar panel already holds zero: the blank changes nothing there.
    expect(bar.bars).toHaveLength(3);
  });
});
