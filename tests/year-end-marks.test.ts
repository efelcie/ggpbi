import { describe, it, expect } from 'vitest';
import { ggpbi } from '../src/index';
import { renderVisual, solid } from './helpers/pbi-host';

/**
 * Year-end marks: a line's end point and end label at the last point of
 * every completed calendar year — a stock-app line with its value over
 * each December point. endMarksAt says where the
 * marks go ('last', 'yearEnds', 'both'); endPoint and endLabel still say
 * what is drawn.
 */

// 36 month-ends, Nov 2023 .. Oct 2026. Invented: +0.1M a month from 6.5M.
const months = Array.from({ length: 36 }, (_, i) => new Date(2023, 10 + i + 1, 0));
const rows = months.map((month, i) => ({ month, ltm: 6.5e6 + i * 0.1e6 }));
const DEC = [1, 13, 25]; // Dec 2023, Dec 2024, Dec 2025

function draw(endMarksAt?: 'last' | 'yearEnds' | 'both') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  return ggpbi()
    .data(rows as any)
    .aes({ x: 'month', y: 'ltm' })
    .geom('line', { color: '#416B84', endPoint: true, endLabel: true, ...(endMarksAt && { endMarksAt }) })
    .scale({ y: { labels: 'compact' } })
    .size(900, 400)
    .renderTo(container);
}

/** Pixel x of each month, read off a point layer drawn on the same scales. */
function monthXs(): number[] {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const svg = ggpbi()
    .data(rows as any)
    .aes({ x: 'month', y: 'ltm' })
    .geom('line', { endPoint: true, endLabel: true })
    .layer({ geom: { type: 'point' } })
    .scale({ y: { labels: 'compact' } })
    .size(900, 400)
    .renderTo(container);
  return Array.from(svg.querySelectorAll('.ggpbi-point')).map(p =>
    Number(/translate\(\s*([-\d.e]+)/.exec(p.getAttribute('transform')!)![1]));
}

describe('endMarksAt on a line', () => {
  it('yearEnds: a dot and a value at every completed year, none at the running end', () => {
    const svg = draw('yearEnds');
    const xs = monthXs();
    const dots = Array.from(svg.querySelectorAll('.ggpbi-end-point')).map(c => Number(c.getAttribute('cx')));
    expect(dots).toHaveLength(3);
    dots.forEach((x, k) => expect(x).toBeCloseTo(xs[DEC[k]], 6));
    const labels = Array.from(svg.querySelectorAll('.ggpbi-end-label')).map(t => t.textContent);
    expect(labels).toEqual(['6.6M', '7.8M', '9.0M']);
  });

  it('year-end values sit centred above their dot when the spot is free', () => {
    const svg = draw('yearEnds');
    const dot = svg.querySelectorAll('.ggpbi-end-point')[1];
    const label = svg.querySelectorAll('.ggpbi-end-label')[1];
    const cx = Number(dot.getAttribute('cx'));
    const cy = Number(dot.getAttribute('cy'));
    expect(label.getAttribute('text-anchor')).toBe('middle');
    expect(Number(label.getAttribute('x'))).toBeCloseTo(cx, 6);
    expect(Number(label.getAttribute('y'))).toBeLessThan(cy);
    // Context values read quieter than the chart's own end value.
    expect(label.getAttribute('font-weight')).toBe('400');
  });

  it('both: the year ends and the last point', () => {
    const svg = draw('both');
    expect(svg.querySelectorAll('.ggpbi-end-point')).toHaveLength(4);
    expect(svg.querySelectorAll('.ggpbi-end-label')).toHaveLength(4);
  });

  it('last (the default) marks only the last point, as before', () => {
    for (const svg of [draw(), draw('last')]) {
      expect(svg.querySelectorAll('.ggpbi-end-point')).toHaveLength(1);
      const label = svg.querySelector('.ggpbi-end-label')!;
      expect(label.getAttribute('font-weight')).toBe('600');
    }
  });
});

describe('in the Power BI visual', () => {
  it('Layer → Mark at → Each year end reaches the line', () => {
    const { container } = renderVisual({
      width: 900, height: 400,
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Sales LTM', values: rows.map(r => r.ltm) }],
      objects: {
        layer1: {
          enabled: true, type: 'line', yField: 'y1', fill: solid('#416B84'),
          endPoint: true, endLabel: true, endMarksAt: 'yearEnds',
        },
      },
    });
    expect(container.querySelectorAll('.ggpbi-end-point')).toHaveLength(3);
  });
});
