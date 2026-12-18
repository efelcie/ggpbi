import { describe, it, expect, beforeEach } from 'vitest';
import * as d3 from 'd3';
import { ggpbi } from '../src/index';
import { computePosition, nudgeOffsetPx, nudgeExtentPx } from '../src/position';
import { parseR } from '../src/r-parse';
import { specToR } from '../src/r-codegen';
import type { PlotSpec } from '../src/types';

// Invented monthly figures: actual (ac) against the previous year (py).
const months = [
  { month: 'Jan', ac: 120, py: 100 },
  { month: 'Feb', ac: 90, py: 110 },
  { month: 'Mar', ac: 130, py: 115 },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const bandScale = (range: [number, number] = [0, 300]) =>
  d3.scaleBand<string>().domain(['a', 'b', 'c']).range(range).paddingInner(0.1).paddingOuter(0.5);

describe('nudgeOffsetPx — position_nudge in pixels', () => {
  it('is zero without a nudge', () => {
    expect(nudgeOffsetPx(d3.scaleLinear().domain([0, 10]).range([0, 100]), 0)).toBe(0);
    expect(nudgeOffsetPx(d3.scaleLinear().domain([0, 10]).range([0, 100]), undefined)).toBe(0);
    expect(nudgeOffsetPx(d3.scaleLinear().domain([0, 10]).range([0, 100]), NaN)).toBe(0);
  });

  it('counts category distances on a band axis (discrete positions 1, 2, 3)', () => {
    const band = bandScale();
    expect(nudgeOffsetPx(band, 0.25)).toBeCloseTo(0.25 * band.step(), 9);
    expect(nudgeOffsetPx(band, -0.5)).toBeCloseTo(-0.5 * band.step(), 9);
  });

  it('follows the direction of a reversed band (y axis, first category at the bottom)', () => {
    const band = bandScale([300, 0]);
    expect(nudgeOffsetPx(band, 0.25)).toBeCloseTo(-0.25 * band.step(), 9);
  });

  it('counts data units on a linear axis; up is negative pixels on y', () => {
    expect(nudgeOffsetPx(d3.scaleLinear().domain([0, 10]).range([0, 100]), 2)).toBeCloseTo(20, 9);
    expect(nudgeOffsetPx(d3.scaleLinear().domain([0, 10]).range([100, 0]), 2)).toBeCloseTo(-20, 9);
  });

  it('counts days on a time axis, like a ggplot2 Date scale', () => {
    const t = d3.scaleTime()
      .domain([new Date(2024, 0, 1), new Date(2024, 0, 11)])
      .range([0, 100]);
    expect(nudgeOffsetPx(t, 1)).toBeCloseTo(10, 6);
  });

  it('nudges in transformed units on log and sqrt axes, as ggplot2 does', () => {
    const log = d3.scaleLog().domain([1, 100]).range([0, 200]);
    // Two decades over 200 px: 0.5 log10 units = 50 px, wherever the mark is.
    expect(nudgeOffsetPx(log, 0.5)).toBeCloseTo(50, 9);
    const sqrt = d3.scaleSqrt().domain([0, 100]).range([0, 100]);
    expect(nudgeOffsetPx(sqrt, 1)).toBeCloseTo(10, 9);
  });
});

describe('nudgeExtentPx — room a nudged layer needs', () => {
  it('is the nudge over the data extent, scaled to the panel', () => {
    expect(nudgeExtentPx([0, 5, 10], 'linear', 1, 100)).toBeCloseTo(10, 9);
    expect(nudgeExtentPx([0, 5, 10], 'linear', -1, 100)).toBeCloseTo(10, 9);
  });
  it('is zero when there is nothing to measure', () => {
    expect(nudgeExtentPx([5], 'linear', 1, 100)).toBe(0);
    expect(nudgeExtentPx([0, 10], 'linear', 0, 100)).toBe(0);
  });
});

describe('computePosition — nudge', () => {
  it('leaves the data alone (the shift happens at render time)', () => {
    const pts = [{ x: 'a', y: 1 }, { x: 'a', y: 2 }];
    const out = computePosition(pts, { type: 'bar', position: 'nudge', nudgeX: 0.2 });
    expect(out).toEqual(pts);
    expect(out[0]).not.toBe(pts[0]);
  });
});

describe('layer width + position_nudge — previous year behind the actual', () => {
  const render = () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'ac' })
      .layer({ geom: { type: 'bar', width: 0.6, position: 'nudge', nudgeX: -0.12, color: '#A6A6A6' }, aes: { y: 'py' } })
      .layer({ geom: { type: 'bar', width: 0.6, position: 'nudge', nudgeX: 0.12, color: '#404040' }, aes: { y: 'ac' } })
      .size(600, 400)
      .renderTo(el);
  };

  it('draws both layers as identity bars of the requested width', () => {
    render();
    const layers = el.querySelectorAll('.ggpbi-layer-bar');
    expect(layers.length).toBe(2);
    const w = (layer: Element) => parseFloat(layer.querySelector('.ggpbi-bar')!.getAttribute('width')!);
    expect(w(layers[0])).toBeCloseTo(w(layers[1]), 9);
  });

  it('width scales the bar against the default 0.9', () => {
    const widthOf = (width?: number) => {
      el.innerHTML = '';
      ggpbi()
        .data(months)
        .aes({ x: 'month', y: 'ac' })
        .geom('bar', width === undefined ? {} : { width })
        .size(600, 400)
        .renderTo(el);
      return parseFloat(el.querySelector('.ggpbi-bar')!.getAttribute('width')!);
    };
    expect(widthOf(0.45) / widthOf()).toBeCloseTo(0.5, 6);
  });

  it('shifts each layer by its nudge in category distances, in opposite directions', () => {
    render();
    const layers = [...el.querySelectorAll('.ggpbi-layer-bar')];
    const shift = (layer: Element) => {
      const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(layer.getAttribute('transform') ?? '');
      return m ? [parseFloat(m[1]), parseFloat(m[2])] : [0, 0];
    };
    const [pyShift, acShift] = layers.map(shift);
    expect(pyShift[0]).toBeLessThan(0);
    expect(acShift[0]).toBeGreaterThan(0);
    expect(pyShift[0]).toBeCloseTo(-acShift[0], 9);
    expect(pyShift[1]).toBe(0);
    // Both bars of a month still overlap: the shift is smaller than a bar.
    const barW = parseFloat(layers[0].querySelector('.ggpbi-bar')!.getAttribute('width')!);
    expect(acShift[0] - pyShift[0]).toBeLessThan(barW);
  });

  it('a layer without nudge carries no transform', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'ac' }).geom('bar').size(600, 400).renderTo(el);
    expect(el.querySelector('.ggpbi-layer-bar')!.getAttribute('transform')).toBeNull();
  });

  it('nudges text too: labels above the shifted bar', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'ac', label: 'month' })
      .geom('text', { position: 'nudge', nudgeY: 10 })
      .size(600, 400)
      .renderTo(el);
    const t = el.querySelector('.ggpbi-layer-text')!.getAttribute('transform') ?? '';
    const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(t)!;
    expect(parseFloat(m[1])).toBe(0);
    expect(parseFloat(m[2])).toBeLessThan(0); // up
  });
});

describe('ggplot2 dialect: position = position_nudge(x =, y =)', () => {
  const spec = (geom: Record<string, unknown>): PlotSpec => ({
    aes: { x: 'month', y: 'ac' },
    layers: [{ geom: { type: 'col', ...geom } as never }],
  });

  it('writes position_nudge() and width as ggplot2 does', () => {
    const r = specToR(spec({ width: 0.6, position: 'nudge', nudgeX: -0.12 }));
    expect(r).toContain('geom_col(width = 0.6, position = position_nudge(x = -0.12))');
    expect(r).not.toContain('nudgeX');
  });

  it('writes both directions when both are set', () => {
    expect(specToR(spec({ position: 'nudge', nudgeX: 0.1, nudgeY: 2 })))
      .toContain('position = position_nudge(x = 0.1, y = 2)');
  });

  it('reads position_nudge() back', () => {
    const res = parseR('ggplot(data, aes(month, ac)) +\n  geom_col(width = 0.6, position = position_nudge(x = -0.12))');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.patch.layers[0].opts).toEqual({ width: 0.6, position: 'nudge', nudgeX: -0.12 });
  });

  it('reads position_nudge(y =) and the unnamed form', () => {
    const res = parseR('ggplot(data, aes(month, ac)) +\n  geom_text(position = position_nudge(0, 3))');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.patch.layers[0].opts).toEqual({ position: 'nudge', nudgeX: 0, nudgeY: 3 });
  });

  it('rejects other calls as values', () => {
    const res = parseR('ggplot(data, aes(month, ac)) +\n  geom_col(position = position_stack(reverse = TRUE))');
    expect(res.ok).toBe(false);
  });
});

describe('Power BI: Width, Position Nudge and Nudge X from the layer card', () => {
  it('two bar layers stand offset, the second in front', async () => {
    const { renderVisual, solid } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
      measures: [
        { name: 'py', values: months.map(m => m.py) },
        { name: 'ac', values: months.map(m => m.ac) },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar', width: 0.55, position: 'nudge', nudgeX: -0.08, fill: solid('#A6A6A6') },
        layer2: { enabled: true, type: 'bar', yField: 'y2', width: 0.55, position: 'nudge', nudgeX: 0.08, fill: solid('#404040') },
      },
    });
    const layers = [...container.querySelectorAll('.ggpbi-layer-bar')];
    expect(layers).toHaveLength(2);
    const dx = (l: Element) => parseFloat(/translate\(([-\d.e]+),/.exec(l.getAttribute('transform') ?? '')?.[1] ?? '0');
    expect(dx(layers[0])).toBeLessThan(0);
    expect(dx(layers[1])).toBeCloseTo(-dx(layers[0]), 9);
    const w = (l: Element) => parseFloat(l.querySelector('.ggpbi-bar')!.getAttribute('width')!);
    expect(w(layers[0])).toBeCloseTo(w(layers[1]), 9);
    // Three months, one bar per layer each.
    expect(container.querySelectorAll('.ggpbi-bar')).toHaveLength(6);
  });

  it('Nudge X without Position Nudge does nothing', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
      measures: [{ name: 'ac', values: months.map(m => m.ac) }],
      objects: { layer1: { enabled: true, type: 'bar', nudgeX: 0.3 } },
    });
    expect(container.querySelector('.ggpbi-layer-bar')!.getAttribute('transform')).toBeNull();
  });
});
