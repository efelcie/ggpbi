/**
 * Gallery sample "Stacked columns with labels at the data" and its
 * demo-report visual: values centred in their segments, a total above each
 * column, the series names beside the last column instead of a legend.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderVisual } from './helpers/pbi-host';
import { revenueMix } from '../docs/gallery/data';
import { gallerySamples, runGallerySample } from '../docs/gallery/samples';

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const lastPeriod = 'FY26';
const topSeries = 'Licences';

/** The demo page: the wells and Format Pane settings of the report visual. */
const pbiStackedLabels = () => renderVisual({
  categories: [
    { name: 'period', role: 'x', values: revenueMix.map(d => d.period) },
    { name: 'series', role: ['fill', 'label'], values: revenueMix.map(d => d.series) },
  ],
  measures: [
    { name: 'Sum of value', values: revenueMix.map(d => d.value as number) },
    // Stats[Mix total]: the year's total on its top line, blank elsewhere.
    { name: 'Mix total', values: revenueMix.map(d => (d.series === topSeries ? d.total as number : null)) },
    // Stats[Mix last]: the last year's values, blank elsewhere.
    { name: 'Mix last', values: revenueMix.map(d => (d.period === lastPeriod ? d.value as number : null)) },
  ],
  objects: {
    layer1: { enabled: true, type: 'bar', width: 0.6, alpha: 1 },
    layer2: { enabled: true, type: 'text', yField: 'y1', position: 'stack', stackVjust: 0.5, labelTemplate: '{y}', fill: { solid: { color: '#FFFFFF' } } },
    layer3: {
      enabled: true, type: 'text', yField: 'y2', vjust: 'bottom', position: 'nudge', nudgeY: 2,
      labelTemplate: '{y}', fill: { solid: { color: '#333333' } },
    },
    layer4: {
      enabled: true, type: 'text', yField: 'y3', position: 'stack', stackVjust: 0.5, nudgeX: 0.35,
      hjust: 'left', fill: { solid: { color: '#333333' } },
    },
    scaleX: { label: ' ' },
    scaleY: { label: ' ', showLabels: false },
    scaleFill: { values: 'Hardware = #404040, Services = #666666, Licences = #8C8C8C' },
    legend: { show: false },
    theme: { preset: 'business' },
  },
  width: 560,
  height: 340,
});

const num = (e: Element, a: string) => Number(e.getAttribute(a));
/** A text's position including its layer's nudge. */
const pos = (t: Element): [number, number] => {
  const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(t.closest('.ggpbi-layer-text')?.getAttribute('transform') ?? '');
  return [num(t, 'x') + (m ? Number(m[1]) : 0), num(t, 'y') + (m ? Number(m[2]) : 0)];
};

function expectLabelsAtTheData(root: Element): void {
  const bars = [...root.querySelectorAll('.ggpbi-bar')];
  const layers = [...root.querySelectorAll('.ggpbi-layer-text')].map(l => [...l.querySelectorAll('.ggpbi-text')]);
  expect(bars).toHaveLength(15);
  expect(layers).toHaveLength(3);
  const [values, totals, names] = layers;

  // Values: one per segment, white, in its middle.
  expect(values.map(v => v.textContent)).toEqual(revenueMix.map(d => String(d.value)));
  values.forEach((v, i) => {
    const [x, y] = pos(v);
    expect(x).toBeCloseTo(num(bars[i], 'x') + num(bars[i], 'width') / 2, 4);
    expect(y).toBeCloseTo(num(bars[i], 'y') + num(bars[i], 'height') / 2, 4);
    expect(v.getAttribute('fill')).toBe('#FFFFFF');
  });

  // Totals: one per year, above the top of its column.
  expect(totals.map(t => t.textContent)).toEqual(['80', '88', '94', '104', '112']);
  totals.forEach((t, i) => {
    const top = bars[i * 3 + 2];
    expect(pos(t)[1]).toBeLessThan(num(top, 'y'));
    expect(pos(t)[0]).toBeCloseTo(num(top, 'x') + num(top, 'width') / 2, 4);
    expect(pos(t)[1]).toBeGreaterThan(0);
  });

  // Series names: beside the last column, at the middle of their segment,
  // left-aligned, dark, inside the panel.
  expect(names.map(n => n.textContent)).toEqual(['Hardware', 'Services', 'Licences']);
  const panelWidth = num(root.querySelector('clipPath rect')!, 'width');
  names.forEach((n, i) => {
    const seg = bars[12 + i];
    const [x, y] = pos(n);
    expect(x).toBeGreaterThan(num(seg, 'x') + num(seg, 'width'));
    expect(y).toBeCloseTo(num(seg, 'y') + num(seg, 'height') / 2, 4);
    expect(n.getAttribute('text-anchor')).toBe('start');
    expect(n.getAttribute('fill')).toBe('#333333');
    expect(x + n.textContent!.length * 12 * 0.6).toBeLessThanOrEqual(panelWidth);
  });

  // Greys bottom to top; no legend, no y labels.
  expect(bars.slice(0, 3).map(b => b.getAttribute('fill'))).toEqual(['#404040', '#666666', '#8C8C8C']);
  expect(root.querySelector('.ggpbi-legend')).toBeNull();
  expect(root.querySelectorAll('.ggpbi-axis-y .tick text')).toHaveLength(0);
}

describe('gallery sample: stacked columns with labels at the data', () => {
  it('values in the segments, totals above, series names beside the last column', () => {
    runGallerySample(gallerySamples.find(s => s.id === 'stacked-labels')!, el);
    expectLabelsAtTheData(el);
  });

  it('the R code is the ggplot2 (+ ggpp) spelling of the same chart', () => {
    const { r } = gallerySamples.find(s => s.id === 'stacked-labels')!;
    expect(r).toContain('position = position_stack(vjust = 0.5)');
    expect(r).toContain('ggpp::position_stacknudge(vjust = 0.5, x = 0.35)');
    expect(r).toContain('scale_fill_manual(');
    expect(r).toContain('legend.position = "none"');
  });
});

describe('stacked labels in Power BI (the demo page\'s settings)', () => {
  it('Place in segment, Nudge X on stacked text, blank measures: the same chart', () => {
    const { container } = pbiStackedLabels();
    expectLabelsAtTheData(container);
  });
});
