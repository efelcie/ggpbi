/**
 * Colour on one layer, the ggplot2 way.
 *
 * - A colour or fill mapped on a single layer trains a scale of its own:
 *   `geom_text(aes(colour = series))` gets the manual values and a legend,
 *   while the other layers stay unmapped (no outline on the bars).
 * - A colour set on a layer wins over the mapping, for every geom:
 *   `geom_point(colour = "grey20")` ignores `aes(colour = …)`.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { scaleAes } from '../src/pipeline';
import { markColour } from '../src/geoms/util';
import type { PlotSpec } from '../src/types';

// Invented quarterly figures for two product lines.
const mix = [
  { q: 'Q1', s: 'A', v: 20 }, { q: 'Q1', s: 'B', v: 12 },
  { q: 'Q2', s: 'A', v: 23 }, { q: 'Q2', s: 'B', v: 13 },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const attrs = (sel: string, a: string) => [...el.querySelectorAll(sel)].map(e => e.getAttribute(a));

describe('scaleAes — the fields the colour and fill scales train on', () => {
  const spec = (aes: PlotSpec['aes'], layers: PlotSpec['layers']): PlotSpec =>
    ({ data: [], aes, layers } as unknown as PlotSpec);

  it('keeps the plot mapping', () => {
    const s = spec({ x: 'q', color: 's' }, [{ geom: { type: 'point' }, aes: { color: 'other' } }]);
    expect(scaleAes(s).color).toBe('s');
  });

  it('takes the first layer mapping where the plot maps none', () => {
    const s = spec({ x: 'q' }, [
      { geom: { type: 'col' } },
      { geom: { type: 'text' }, aes: { color: 's' } },
      { geom: { type: 'text' }, aes: { fill: 'f', color: 't' } },
    ]);
    expect(scaleAes(s)).toMatchObject({ color: 's', fill: 'f' });
  });

  it('returns the plot aes itself when nothing is added', () => {
    const s = spec({ x: 'q' }, [{ geom: { type: 'col' } }]);
    expect(scaleAes(s)).toBe(s.aes);
  });
});

describe('a colour mapped on one layer', () => {
  it('colours that layer from the manual values; the bars keep no outline', () => {
    ggpbi().data(mix).aes({ x: 'q', y: 'v', fill: 's' })
      .geom('col', { position: 'stack', alpha: 1 })
      .layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5 }, aes: { label: 'v', color: 's' } })
      .scale({ fill: { values: { A: '#404040', B: '#C0C0C0' } }, color: { values: { A: '#FFFFFF', B: '#333333' } } })
      .legend(false)
      .size(400, 300).renderTo(el);
    expect(attrs('.ggpbi-text', 'fill')).toEqual(['#FFFFFF', '#333333', '#FFFFFF', '#333333']);
    expect(attrs('.ggpbi-bar', 'stroke').every(s => s === null || s === 'none')).toBe(true);
  });

  it('gets a legend for that scale', () => {
    ggpbi().data(mix).aes({ x: 'q', y: 'v' })
      .layer({ geom: { type: 'point' }, aes: { color: 's' } })
      .size(400, 300).renderTo(el);
    const entries = [...el.querySelectorAll('.ggpbi-legend-entry')].map(e => e.textContent);
    expect(entries).toEqual(['A', 'B']);
    expect(el.querySelector('.ggpbi-legend-title')?.textContent).toBe('s');
  });

  it('a fill mapped on one bar layer fills from its manual values', () => {
    ggpbi().data(mix).aes({ x: 'q', y: 'v' })
      .layer({ geom: { type: 'col', position: 'dodge', alpha: 1 }, aes: { fill: 's' } })
      .scale({ fill: { values: { A: '#111111', B: '#222222' } } })
      .legend(false)
      .size(400, 300).renderTo(el);
    expect(new Set(attrs('.ggpbi-bar', 'fill'))).toEqual(new Set(['#111111', '#222222']));
  });
});

describe('a colour set on a layer wins over the mapping, for every geom', () => {
  const mapped = () => ggpbi().data(mix).aes({ x: 'q', y: 'v', color: 's' })
    .scale({ color: { values: { A: '#FF0000', B: '#00FF00' } } }).legend(false).size(400, 300);

  it('points', () => {
    mapped().geom('point').geom('point', { color: '#404040', shape: 'square' }).renderTo(el);
    const layers = [...el.querySelectorAll('.ggpbi-layer-point')]
      .map(l => [...l.querySelectorAll('.ggpbi-point')].map(p => p.getAttribute('fill')));
    expect(new Set(layers[0])).toEqual(new Set(['#FF0000', '#00FF00']));
    expect(new Set(layers[1])).toEqual(new Set(['#404040']));
  });

  it('lines', () => {
    mapped().geom('line', { color: '#404040' }).renderTo(el);
    expect(new Set(attrs('.ggpbi-line', 'stroke'))).toEqual(new Set(['#404040']));
  });

  it('segments', () => {
    mapped().layer({ geom: { type: 'segment', color: '#404040' }, aes: { xend: 'q', yend: 'v' } }).renderTo(el);
    const strokes = attrs('.ggpbi-layer-segment line', 'stroke');
    expect(strokes.length).toBeGreaterThan(0);
    expect(new Set(strokes)).toEqual(new Set(['#404040']));
  });

  it('bars: a set colour fills over a Fill mapping, like geom_col(fill = "grey")', () => {
    ggpbi().data(mix).aes({ x: 'q', y: 'v', fill: 's' })
      .geom('col', { position: 'dodge', color: '#A6A6A6', alpha: 1 })
      .scale({ fill: { values: { A: '#FF0000', B: '#00FF00' } } }).legend(false)
      .size(400, 300).renderTo(el);
    expect(new Set(attrs('.ggpbi-bar', 'fill'))).toEqual(new Set(['#A6A6A6']));
  });

  it('without a set colour the mapping still colours every geom', () => {
    mapped().geom('point').geom('line').renderTo(el);
    expect(new Set(attrs('.ggpbi-point', 'fill'))).toEqual(new Set(['#FF0000', '#00FF00']));
    expect(new Set(attrs('.ggpbi-line', 'stroke'))).toEqual(new Set(['#FF0000', '#00FF00']));
  });
});

describe('markColour', () => {
  const scale = (l: string) => `#${l}`;
  it('set colour, then mapped level, then fallback', () => {
    expect(markColour('#111111', 'A', scale, '#999999')).toBe('#111111');
    expect(markColour(undefined, 'A', scale, '#999999')).toBe('#A');
    expect(markColour(undefined, undefined, scale, '#999999')).toBe('#999999');
    expect(markColour(undefined, '', scale, '#999999')).toBe('#999999');
    expect(markColour(undefined, 'A', undefined, '#999999')).toBe('#999999');
  });
});
