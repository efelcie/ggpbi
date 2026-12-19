/**
 * Markers business charts (IBCS) put on a category axis, built from
 * ggplot2 pieces:
 *
 * - A year separator: `geom_vline(xintercept = 3.5)` on a discrete axis
 *   counts levels, so the line falls between the 3rd and the 4th month.
 * - A two-line tick label: a level written with a line break
 *   ("Jan\n2026") draws the year under the month, and the axis grows by
 *   the extra line.
 * - A label at the data with a line break draws over two lines too
 *   (ggplot2 geom_text), its block placed by vjust.
 * - Waterfall connectors: `geom_segment(aes(xend = next, yend = end))`
 *   from each bar's end to the next bar.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as d3 from 'd3';
import { ggpbi } from '../src/index';
import { buildPlot, xTickLabelLineCount } from '../src/pipeline';
import { bandNumberPosition } from '../src/geoms/util';
import { renderVisual } from './helpers/pbi-host';
import { rolling } from '../docs/gallery/data';
import { gallerySamples, runGallerySample } from '../docs/gallery/samples';

// Invented monthly sales across a year end.
const months = ['Oct', 'Nov', 'Dec', 'Jan\n2026', 'Feb', 'Mar'].map((month, i) => ({ month, v: 60 + i * 5 }));

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const bandX = (sel: string) => {
  const t = el.querySelector(sel)!.closest('.tick')!.getAttribute('transform')!;
  return parseFloat(/translate\(([-\d.]+)/.exec(t)![1]);
};

describe('bandNumberPosition — a number on a discrete axis', () => {
  const band = d3.scaleBand<string>().domain(['a', 'b', 'c']).range([0, 300]);

  it('level k sits at k; halves fall between bands', () => {
    expect(bandNumberPosition(band, 1)).toBe(50);
    expect(bandNumberPosition(band, 2.5)).toBe(200);
    expect(bandNumberPosition(band, 0.5)).toBe(0);
  });

  it('follows a reversed range (a horizontal chart reads top down)', () => {
    const rev = d3.scaleBand<string>().domain(['a', 'b']).range([200, 0]);
    expect(bandNumberPosition(rev, 1.5)).toBe(100);
  });

  it('one level: steps by the band step', () => {
    const one = d3.scaleBand<string>().domain(['a']).range([0, 100]);
    expect(bandNumberPosition(one, 1.5)).toBe(100);
  });

  it('NaN without levels or a number', () => {
    expect(bandNumberPosition(d3.scaleBand<string>().domain([]).range([0, 1]), 1)).toBeNaN();
    expect(bandNumberPosition(band, NaN)).toBeNaN();
  });
});

describe('year separator', () => {
  it('geom_vline(xintercept = 3.5) draws between Dec and Jan', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'v' })
      .geom('col').geom('vline', { xintercept: 3.5 })
      .size(600, 300).renderTo(el);
    const line = el.querySelector('.ggpbi-vline')!;
    const x = parseFloat(line.getAttribute('x1')!);
    const ticks = [...el.querySelectorAll('.ggpbi-axis-x .tick')]
      .map(t => parseFloat(/translate\(([-\d.]+)/.exec(t.getAttribute('transform')!)![1]));
    expect(x).toBeCloseTo((ticks[2] + ticks[3]) / 2, 6);
  });

  it('the aesthetic form takes numbers too: aes(xintercept = sep)', () => {
    const rows = months.map((d, i) => ({ ...d, sep: i === 0 ? 3.5 : null }));
    ggpbi().data(rows).aes({ x: 'month', y: 'v' })
      .geom('col').layer({ geom: { type: 'vline', naRm: true }, aes: { xintercept: 'sep' } })
      .size(600, 300).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-vline')).toHaveLength(1);
  });
});

describe('two-line tick labels', () => {
  it('a line break draws as stacked tspans; one-line labels stay plain', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'v' }).geom('col').size(600, 300).renderTo(el);
    const texts = [...el.querySelectorAll('.ggpbi-axis-x .tick text')];
    const jan = texts[3];
    expect([...jan.querySelectorAll('tspan')].map(t => t.textContent)).toEqual(['Jan', '2026']);
    expect(texts[0].querySelector('tspan')).toBeNull();
    expect(texts[0].textContent).toBe('Oct');
  });

  it('the bottom axis grows by the extra line', () => {
    const one = months.map(d => ({ ...d, month: d.month.replace('\n', ' ') }));
    const spec = (rows: typeof months) => ggpbi().data(rows).aes({ x: 'month', y: 'v' }).geom('col').size(600, 300).spec();
    expect(xTickLabelLineCount(spec(months))).toBe(2);
    expect(xTickLabelLineCount(spec(one))).toBe(1);
    const extra = buildPlot(spec(months)).layout.margin.bottom - buildPlot(spec(one)).layout.margin.bottom;
    expect(extra).toBeGreaterThan(8);
  });

  it('a y axis centres the lines on the tick, a top axis stacks them upwards', () => {
    ggpbi().data(months).aes({ x: 'v', y: 'month' }).geom('col').size(600, 300).renderTo(el);
    const ySpans = [...el.querySelectorAll('.ggpbi-axis-y .tick text tspan')];
    expect(parseFloat(ySpans[0].getAttribute('dy')!)).toBeLessThan(0);
    el.innerHTML = '';
    ggpbi().data(months).aes({ x: 'month', y: 'v' }).geom('col')
      .scale({ x: { position: 'top' } }).size(600, 300).renderTo(el);
    const top = [...el.querySelectorAll('.ggpbi-axis-x .tick text tspan')];
    expect(parseFloat(top[0].getAttribute('dy')!)).toBeLessThan(0);
    expect(parseFloat(top[1].getAttribute('dy')!)).toBeGreaterThan(0);
  });
});

describe('labels at the data over two lines (geom_text with "\\n")', () => {
  const firstDy = (vjust?: number) => {
    el.innerHTML = '';
    ggpbi().data(months).aes({ x: 'month', y: 'v', label: 'month' })
      .geom('text', vjust === undefined ? {} : { vjust })
      .size(600, 300).renderTo(el);
    const jan = [...el.querySelectorAll('.ggpbi-text')][3];
    const spans = [...jan.querySelectorAll('tspan')];
    expect(spans.map(t => t.textContent)).toEqual(['Jan', '2026']);
    expect(spans[1].getAttribute('dy')).toBe('1.1em');
    expect(spans.every(t => t.getAttribute('x') === jan.getAttribute('x'))).toBe(true);
    return spans[0].getAttribute('dy');
  };

  it('vjust places the whole block: 1 its top, 0 its bottom, default its middle', () => {
    expect(firstDy(1)).toBe('0.7em');
    expect(firstDy(0)).toBe('-1.1em');
    expect(firstDy()).toBe('-0.2em');
  });

  it('a one-line label keeps its plain text', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'v', label: 'month' }).geom('text').size(600, 300).renderTo(el);
    const oct = el.querySelector('.ggpbi-text')!;
    expect(oct.querySelector('tspan')).toBeNull();
    expect(oct.textContent).toBe('Oct');
  });
});

describe('waterfall connectors', () => {
  // Invented bridge: PY, four quarters' changes, AC.
  const steps = [['PY', 0, 52], ['Q1', 52, 60], ['Q2', 60, 70], ['Q3', 70, 57], ['AC', 0, 57]] as const;
  const rows = steps.map(([step, start, end], i) => ({ step, start, end, next: steps[i + 1]?.[0] ?? null }));

  it('a segment to the next step runs from one bar end to the next bar', () => {
    ggpbi().data(rows).aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end' })
      .layer({ geom: { type: 'segment', naRm: true }, aes: { xend: 'next', yend: 'end' } })
      .geom('crossbar', { width: 0.6 })
      .size(500, 300).renderTo(el);
    // The last step has no next one: its segment has no length.
    const segs = [...el.querySelectorAll('.ggpbi-layer-segment line')]
      .filter(l => l.getAttribute('x1') !== l.getAttribute('x2'));
    expect(segs).toHaveLength(4);
    const [first] = segs;
    expect(parseFloat(first.getAttribute('x1')!)).toBeCloseTo(bandX('.ggpbi-axis-x .tick text'), 6);
    expect(first.getAttribute('y1')).toBe(first.getAttribute('y2'));
  });
});

describe('gallery "Year separator and two-line months" and its demo visual', () => {
  function expectSeparatorAndTwoLines(root: Element): void {
    const ticks = [...root.querySelectorAll('.ggpbi-axis-x .tick')];
    expect(ticks).toHaveLength(12);
    const tickX = ticks.map(t => parseFloat(/translate\(([-\d.]+)/.exec(t.getAttribute('transform')!)![1]));
    const line = root.querySelector('.ggpbi-vline')!;
    expect(parseFloat(line.getAttribute('x1')!)).toBeCloseTo((tickX[5] + tickX[6]) / 2, 4);
    const jan = ticks[6].querySelector('text')!;
    expect([...jan.querySelectorAll('tspan')].map(t => t.textContent)).toEqual(['Jan', '2026']);
  }

  it('the gallery sample', () => {
    const sample = gallerySamples.find(s => s.id === 'year-separator')!;
    runGallerySample(sample, el);
    expectSeparatorAndTwoLines(el);
  });

  it('the demo visual: Reference Lines → Vertical line(s) at 6.5 on a category axis', () => {
    const { container } = renderVisual({
      categories: [{ name: 'month', role: 'x', values: rolling.map(d => d.month) }],
      measures: [
        { name: 'Sum of ac', values: rolling.map(d => d.ac as number) },
        { name: 'Sum of ac (label)', role: 'label', values: rolling.map(d => d.ac as number) },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar', alpha: 1, fill: { solid: { color: '#404040' } } },
        layer2: { enabled: true, type: 'text', yField: 'y1' },
        theme: { preset: 'business', title: '**Orders** in k\nJul 2025..Jun 2026 AC' },
        scaleX: { label: ' ' },
        scaleY: { label: ' ', showLabels: false },
        referenceLines: { show: true, vlineAt: '6.5', lineStyle: 'solid', lineColor: { solid: { color: '#333333' } } },
      },
      width: 640,
      height: 340,
    });
    expectSeparatorAndTwoLines(container);
    expect(container.querySelector('.ggpbi-vline')!.getAttribute('stroke')).toBe('#333333');
  });
});
