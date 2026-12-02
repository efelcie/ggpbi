/**
 * Every clickable mark says what it stands for (#321, step 2).
 *
 * The renderer writes the node's `select` as `data-select`; stroked series
 * paths get an invisible hit path at least 24 px wide (WCAG 2.2 SC 2.5.8)
 * so a thin line can be tapped; reference lines stay out.
 */
import { describe, it, expect } from 'vitest';
import * as d3 from 'd3';
import { ggpbi } from '../src/index';
import type { DataPoint, GeomConfig } from '../src/types';

const data: DataPoint[] = [
  { x: 1, y: 3, g: 'a', c: 'p' },
  { x: 2, y: 5, g: 'a', c: 'p' },
  { x: 3, y: 4, g: 'a', c: 'q' },
  { x: 1, y: 2, g: 'b', c: 'q' },
  { x: 2, y: 6, g: 'b', c: 'p' },
  { x: 3, y: 7, g: 'b', c: 'q' },
];

function draw(geom: GeomConfig['type'] | [GeomConfig['type'], Record<string, unknown>], aes: Record<string, string>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const [type, opts] = Array.isArray(geom) ? geom : [geom, {}];
  return ggpbi().data(data).aes(aes as any).geom(type as any, opts as any).size(500, 350).renderTo(container);
}

const selectOf = (svg: SVGSVGElement, css: string) =>
  Array.from(svg.querySelectorAll(css)).map((el) => el.getAttribute('data-select'));

describe('marks name what they stand for', () => {
  it('a line stands for its series', () => {
    const svg = draw('line', { x: 'x', y: 'y', color: 'g' });
    expect(selectOf(svg, 'path.ggpbi-line')).toEqual(['group', 'group']);
  });

  it('an area, its outline, a density curve and a smooth band stand for their series', () => {
    expect(new Set(selectOf(draw('area', { x: 'x', y: 'y', color: 'g' }), '.ggpbi-area, .ggpbi-area-outline'))).toEqual(new Set(['group']));
    expect(new Set(selectOf(draw('density', { x: 'y', color: 'g' }), '.ggpbi-density, .ggpbi-density-area'))).toEqual(new Set(['group']));
    expect(new Set(selectOf(draw(['smooth', { method: 'lm' }], { x: 'x', y: 'y', color: 'g' }), '.ggpbi-smooth-line, .ggpbi-smooth-ribbon'))).toEqual(new Set(['group']));
  });

  it('a box and a violin stand for their x category, and carry a datum of it', () => {
    for (const [type, css] of [['boxplot', 'g.ggpbi-boxplot'], ['violin', '.ggpbi-violin']] as const) {
      const svg = draw(type, { x: 'g', y: 'y' });
      const marks = Array.from(svg.querySelectorAll(css));
      expect(marks.length, type).toBe(2);
      for (const m of marks) {
        expect(m.getAttribute('data-select'), type).toBe('group-x');
        const d = d3.select(m).datum() as { datum?: DataPoint };
        expect(d?.datum?.g, type).toBeDefined();
      }
    }
  });

  it('points, labels, segments, bars and histogram bins stand for their own row', () => {
    expect(new Set(selectOf(draw('point', { x: 'x', y: 'y' }), '.ggpbi-point'))).toEqual(new Set(['row']));
    expect(new Set(selectOf(draw('text', { x: 'x', y: 'y', label: 'g' }), '.ggpbi-text'))).toEqual(new Set(['row']));
    expect(new Set(selectOf(draw('col', { x: 'g', y: 'y' }), '.ggpbi-bar'))).toEqual(new Set(['row']));
    expect(new Set(selectOf(draw('histogram', { x: 'y' }), '.ggpbi-bar'))).toEqual(new Set(['row']));
  });

  it('segments and point-ranges stand for their own row', () => {
    const svgS = draw('segment', { x: 'x', y: 'y', xend: 'x', yend: 'y' });
    expect(new Set(selectOf(svgS, '.ggpbi-segment'))).toEqual(new Set(['row']));
    const svgP = draw('pointrange', { x: 'g', y: 'y', ymin: 'x', ymax: 'y' });
    expect(new Set(selectOf(svgP, '.ggpbi-pointrange-dot, .ggpbi-pointrange-line'))).toEqual(new Set(['row']));
  });

  it('reference lines are not clickable', () => {
    const svg = draw(['hline', { yintercept: 4 }], { x: 'x', y: 'y' });
    expect(selectOf(svg, '.ggpbi-hline')).not.toContain('group');
    expect(svg.querySelectorAll('.ggpbi-hline[data-select]').length).toBe(0);
  });

  it('each layer group names its layer index', () => {
    const svg = draw('point', { x: 'x', y: 'y' });
    expect(svg.querySelector('.ggpbi-layer-point')?.getAttribute('data-layer')).toBe('0');
  });
});

describe('thin lines get an invisible hit area', () => {
  it('a line has a transparent hit path, at least 24 px wide, with the same datum', () => {
    const svg = draw('line', { x: 'x', y: 'y', color: 'g' });
    const lines = Array.from(svg.querySelectorAll('path.ggpbi-line'));
    const hits = Array.from(svg.querySelectorAll('path.ggpbi-hit'));
    expect(hits.length).toBe(lines.length);
    for (const [i, hit] of hits.entries()) {
      expect(hit.getAttribute('stroke')).toBe('transparent');
      expect(hit.getAttribute('fill')).toBe('none');
      expect(Number(hit.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(24);
      expect(hit.getAttribute('d')).toBe(lines[i].getAttribute('d'));
      expect(hit.getAttribute('data-select')).toBe('group');
      expect(d3.select(hit).datum()).toBe(d3.select(lines[i]).datum());
    }
  });

  it('a filled area gets an unpainted twin as its click target, an outline a hit path', () => {
    const svg = draw('area', { x: 'x', y: 'y', color: 'g' });
    const areas = svg.querySelectorAll('.ggpbi-area').length;
    const outlines = svg.querySelectorAll('.ggpbi-area-outline').length;
    expect(areas).toBe(2);
    expect(svg.querySelectorAll('.ggpbi-hit').length).toBe(areas + outlines);
  });
});
