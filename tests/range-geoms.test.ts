import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { parseR } from '../src/r-parse';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseCode } from '../src/code-parse';
import type { PlotSpec } from '../src/types';

// Invented profit bridge: each step's running total before (start) and
// after (end) it; the totals stand on zero.
const steps = [
  { step: 'PY', start: 0, end: 96, kind: 'total' },
  { step: 'Volume', start: 96, end: 110, kind: 'up' },
  { step: 'Costs', start: 110, end: 101, kind: 'down' },
  { step: 'AC', start: 0, end: 101, kind: 'total' },
];
// Invented means with a lower and upper bound.
const groups = [
  { g: 'a', mean: 10, lo: 8, hi: 12 },
  { g: 'b', mean: 14, lo: 11, hi: 17 },
  { g: 'c', mean: 9, lo: 7, hi: 11 },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const num = (e: Element, a: string) => parseFloat(e.getAttribute(a)!);

describe('geom_linerange / geom_errorbar', () => {
  it('linerange: one vertical line per row from ymin to ymax, centred in the band', () => {
    ggpbi().data(groups).aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' }).geom('linerange').size(600, 400).renderTo(el);
    const lines = [...el.querySelectorAll('.ggpbi-linerange')];
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(num(l, 'x1')).toBeCloseTo(num(l, 'x2'), 9);
    // b's range (11–17) is longer than a's (8–12) by 6 : 4.
    const len = (l: Element) => Math.abs(num(l, 'y2') - num(l, 'y1'));
    expect(len(lines[1]) / len(lines[0])).toBeCloseTo(6 / 4, 6);
    expect(el.querySelectorAll('.ggpbi-errorbar-cap')).toHaveLength(0);
  });

  it('errorbar: the line plus two caps, width wide', () => {
    const capWidth = (width?: number) => {
      el.innerHTML = '';
      ggpbi().data(groups).aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' })
        .geom('errorbar', width === undefined ? {} : { width })
        .size(600, 400).renderTo(el);
      const cap = el.querySelector('.ggpbi-errorbar-cap')!;
      return Math.abs(num(cap, 'x2') - num(cap, 'x1'));
    };
    ggpbi().data(groups).aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' }).geom('errorbar').size(600, 400).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-errorbar')).toHaveLength(3);
    expect(el.querySelectorAll('.ggpbi-errorbar-cap')).toHaveLength(6);
    expect(capWidth(0.45) / capWidth()).toBeCloseTo(0.5, 6);
  });

  it('runs horizontal with xmin/xmax and a category on y', () => {
    ggpbi().data(groups).aes({ x: 'mean', y: 'g', xmin: 'lo', xmax: 'hi' }).geom('errorbar').size(600, 400).renderTo(el);
    const line = el.querySelector('.ggpbi-errorbar')!;
    expect(num(line, 'y1')).toBeCloseTo(num(line, 'y2'), 9);
    expect(num(line, 'x2')).toBeGreaterThan(num(line, 'x1'));
  });

  it('skips rows without both ends', () => {
    const rows = [...groups, { g: 'd', mean: 5, lo: null, hi: 6 }];
    ggpbi().data(rows).aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' }).geom('linerange').size(600, 400).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-linerange')).toHaveLength(3);
  });
});

describe('geom_crossbar', () => {
  it('a box from ymin to ymax with a middle line at y', () => {
    ggpbi().data(groups).aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' }).geom('crossbar').size(600, 400).renderTo(el);
    const boxes = [...el.querySelectorAll('.ggpbi-crossbar')];
    const mids = [...el.querySelectorAll('.ggpbi-crossbar-middle')];
    expect(boxes).toHaveLength(3);
    expect(mids).toHaveLength(3);
    // The middle sits between the box edges; ggplot2's crossbar is unfilled.
    const top = num(boxes[0], 'y');
    expect(num(mids[0], 'y1')).toBeGreaterThan(top);
    expect(num(mids[0], 'y1')).toBeLessThan(top + num(boxes[0], 'height'));
    expect(boxes[0].getAttribute('fill')).toBe('none');
  });

  it('fatten = 0 drops the middle line: a floating bar', () => {
    ggpbi().data(steps).aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end' }).geom('crossbar', { fatten: 0 }).size(600, 400).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-crossbar')).toHaveLength(4);
    expect(el.querySelectorAll('.ggpbi-crossbar-middle')).toHaveLength(0);
  });

  it('a waterfall: each step floats from its start to its end, filled by kind', () => {
    ggpbi()
      .data(steps)
      .aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end', fill: 'kind' })
      .geom('crossbar', { width: 0.6, fatten: 0, size: 0 })
      .scale({ fill: { values: { total: '#404040', up: '#8CB400', down: '#E0301E' } } })
      .size(600, 400)
      .renderTo(el);
    const boxes = [...el.querySelectorAll('.ggpbi-crossbar')];
    expect(boxes.map(b => b.getAttribute('fill'))).toEqual(['#404040', '#8CB400', '#E0301E', '#404040']);
    // size = 0: no outline.
    expect(boxes.every(b => !b.getAttribute('stroke'))).toBe(true);
    // Volume starts where PY ends: its bottom edge is PY's top edge.
    const bottom = (b: Element) => num(b, 'y') + num(b, 'height');
    expect(bottom(boxes[1])).toBeCloseTo(num(boxes[0], 'y'), 6);
    // Costs goes down from 110 to 101: its top is Volume's top.
    expect(num(boxes[2], 'y')).toBeCloseTo(num(boxes[1], 'y'), 6);
  });

  it('covers a bar of the same width exactly', () => {
    ggpbi()
      .data(steps)
      .aes({ x: 'step', y: 'end' })
      .layer({ geom: { type: 'col', width: 0.6 } })
      .layer({ geom: { type: 'crossbar', width: 0.6, fatten: 0 }, aes: { ymin: 'start', ymax: 'end' } })
      .size(600, 400)
      .renderTo(el);
    const bar = el.querySelector('.ggpbi-bar')!;
    const box = el.querySelector('.ggpbi-crossbar')!;
    expect(num(box, 'x')).toBeCloseTo(num(bar, 'x'), 6);
    expect(num(box, 'width')).toBeCloseTo(num(bar, 'width'), 6);
  });

  it('a static fill paints the box', () => {
    ggpbi().data(groups).aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' }).geom('crossbar', { fill: '#DDDDDD' }).size(600, 400).renderTo(el);
    expect(el.querySelector('.ggpbi-crossbar')!.getAttribute('fill')).toBe('#DDDDDD');
  });

  it('on a continuous x axis the width follows the resolution of x', () => {
    const rows = [{ x: 1, y: 2, lo: 1, hi: 3 }, { x: 2, y: 3, lo: 2, hi: 4 }, { x: 3, y: 2, lo: 1, hi: 3 }];
    ggpbi().data(rows).aes({ x: 'x', y: 'y', ymin: 'lo', ymax: 'hi' }).geom('crossbar').size(600, 400).renderTo(el);
    const boxes = [...el.querySelectorAll('.ggpbi-crossbar')];
    const step = (num(boxes[1], 'x') + num(boxes[1], 'width') / 2) - (num(boxes[0], 'x') + num(boxes[0], 'width') / 2);
    expect(num(boxes[0], 'width') / step).toBeCloseTo(0.9, 6);
  });

  it('the value axis reaches the bounds', () => {
    ggpbi().data(steps).aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end' }).geom('crossbar', { fatten: 0 }).size(600, 400).renderTo(el);
    // The totals stand on zero: their bottom edge is the panel's zero line, inside the panel.
    const box = el.querySelector('.ggpbi-crossbar')!;
    expect(num(box, 'y') + num(box, 'height')).toBeLessThanOrEqual(400);
    expect(num(box, 'y')).toBeGreaterThanOrEqual(0);
  });
});

describe('code views', () => {
  const spec: PlotSpec = {
    aes: { x: 'step', y: 'end', ymin: 'start', ymax: 'end', fill: 'kind' },
    layers: [{ geom: { type: 'crossbar', width: 0.6, fatten: 0, size: 0 } }],
  };
  it('writes geom_crossbar() with its parameters and reads it back', () => {
    const r = specToR(spec);
    expect(r).toContain('geom_crossbar(');
    expect(r).toContain('fatten = 0');
    expect(r).toContain('ymin = start');
    const res = parseR(r);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.patch.layers[0].type).toBe('crossbar');
    expect(res.patch.layers[0].opts).toMatchObject({ width: 0.6, fatten: 0, size: 0 });
  });
  it('reads geom_errorbar() and geom_linerange()', () => {
    for (const fn of ['geom_errorbar', 'geom_linerange']) {
      const res = parseR(`ggplot(data, aes(g, mean, ymin = lo, ymax = hi)) +\n  ${fn}(width = 0.4)`);
      expect(res.ok, fn).toBe(true);
      if (!res.ok) continue;
      expect(res.patch.layers[0].type).toBe(fn.replace('geom_', ''));
    }
  });
  it('the ggpbi dialect round-trips the geom', () => {
    const parsed = parseCode(specToCode(spec));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.layers?.[0]).toMatchObject({ type: 'crossbar' });
  });
});

describe('Power BI: Crossbar, Error bar and Line range layers', () => {
  it('two measures in Y float a crossbar from the first to the second, no middle line', async () => {
    const { renderVisual, solid } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [
        { name: 'step', role: 'x', values: steps.map(s => s.step) },
        { name: 'kind', role: 'fill', values: steps.map(s => s.kind) },
      ],
      measures: [
        { name: 'start', values: steps.map(s => s.start) },
        { name: 'end', values: steps.map(s => s.end) },
      ],
      objects: {
        layer1: { enabled: true, type: 'crossbar', size: 0, fill: solid('#000000') },
        scaleFill: { values: 'total = #404040, up = #8CB400, down = #E0301E' },
      },
    });
    const boxes = [...container.querySelectorAll('.ggpbi-crossbar')];
    expect(boxes).toHaveLength(4);
    expect(container.querySelectorAll('.ggpbi-crossbar-middle')).toHaveLength(0);
    // The Fill field wins over the layer colour.
    expect(boxes.map(b => b.getAttribute('fill'))).toEqual(['#404040', '#8CB400', '#E0301E', '#404040']);
    const bottom = (b: Element) => num(b, 'y') + num(b, 'height');
    expect(bottom(boxes[1])).toBeCloseTo(num(boxes[0], 'y'), 6);
  });

  it('three measures in Y: middle, lower, upper (as Point range)', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'g', role: 'x', values: groups.map(g => g.g) }],
      measures: [
        { name: 'mean', values: groups.map(g => g.mean) },
        { name: 'lo', values: groups.map(g => g.lo) },
        { name: 'hi', values: groups.map(g => g.hi) },
      ],
      objects: { layer1: { enabled: true, type: 'errorbar' } },
    });
    expect(container.querySelectorAll('.ggpbi-errorbar')).toHaveLength(3);
    expect(container.querySelectorAll('.ggpbi-errorbar-cap')).toHaveLength(6);
  });

  it('a crossbar colour picker paints the box', async () => {
    const { renderVisual, solid } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'g', role: 'x', values: groups.map(g => g.g) }],
      measures: [
        { name: 'mean', values: groups.map(g => g.mean) },
        { name: 'lo', values: groups.map(g => g.lo) },
        { name: 'hi', values: groups.map(g => g.hi) },
      ],
      objects: { layer1: { enabled: true, type: 'crossbar', fill: solid('#A6A6A6') } },
    });
    const box = container.querySelector('.ggpbi-crossbar')!;
    expect(box.getAttribute('fill')).toBe('#A6A6A6');
    expect(container.querySelectorAll('.ggpbi-crossbar-middle')).toHaveLength(3);
  });
});
