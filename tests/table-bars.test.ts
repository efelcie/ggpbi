import { describe, it, expect, beforeEach } from 'vitest';
import { renderVisual } from './helpers/pbi-host';
import { regionTable } from '../docs/gallery/data';
import { gallerySamples, runGallerySample } from '../docs/gallery/samples';

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

/** The demo page's measures, computed per row of the long table. */
const tableLabel = (d: any): string | null => {
  if (d.column === 'ΔPL bar') return null;
  if (d.column !== 'ΔPL') return String(d.value);
  return (d.value < 0 ? '−' : d.value > 0 ? '+' : '') + Math.abs(d.value);
};

const pbiTableBars = () => renderVisual({
  categories: [
    { name: 'region', role: 'y', values: regionTable.map(d => d.region) },
    { name: 'column', role: 'facet', values: regionTable.map(d => d.column) },
    { name: 'sign', role: ['color', 'fill'], values: regionTable.map(d => d.sign) },
  ],
  measures: [
    { name: 'Table x', role: 'x', values: regionTable.map(d => (d.x as number | undefined) ?? null) },
    { name: 'Table bar', role: 'x', values: regionTable.map(d => (d.bar as number | undefined) ?? null) },
    { name: 'Table zero', role: 'x', values: regionTable.map(d => d.zero as number) },
    { name: 'Table zero line', role: 'x', values: regionTable.map(d => (d.column === 'ΔPL bar' ? 0 : null)) },
    { name: 'Table label', role: 'label', values: regionTable.map(tableLabel) },
  ],
  objects: {
    layer1: { enabled: true, type: 'text', hjust: 'right' },
    layer2: { enabled: true, type: 'bar', orientation: 'y', xField: 'x2', width: 0.6 },
    layer3: { enabled: true, type: 'blank', xField: 'x3' },
    layer4: { enabled: true, type: 'vline', xField: 'x4' },
    scaleX: { label: ' ', showLabels: false },
    scaleY: { label: ' ', reverse: true },
    scaleColor: { values: 'pos = #8CB400, neg = #E0301E, none = #333333' },
    scaleFill: { values: 'pos = #8CB400, neg = #E0301E, none = #333333' },
    facet: { columns: 4, freeX: true, widths: '1,1,1,3' },
    legend: { show: false },
    theme: { preset: 'minimal', gridX: false, gridY: false, gridMinor: false, ticks: false },
  },
  width: 700,
  height: 300,
});

/** What a reader of the table sees, panel by panel (left to right). */
function readTable(root: Element) {
  const facets = [...root.querySelectorAll('.ggpbi-facet')];
  return {
    headers: [...root.querySelectorAll('.ggpbi-facet-strip-col, .ggpbi-facet-strip-wrap')].map(t => t.textContent),
    panels: facets.map(f => ({
      width: Number(f.querySelector('.ggpbi-panel')!.getAttribute('width')),
      texts: [...f.querySelectorAll('.ggpbi-text')],
      bars: [...f.querySelectorAll('.ggpbi-bar')],
      zeroLines: [...f.querySelectorAll('.ggpbi-vline')],
    })),
    xLabels: [...root.querySelectorAll('.ggpbi-axis-x .tick text')],
    visibleDomains: [...root.querySelectorAll('.ggpbi-axis-x .domain')]
      .filter(d => (d as SVGElement).style.display !== 'none'),
  };
}

function expectCleanTable(root: Element): void {
  const t = readTable(root);
  expect(t.headers).toEqual(['AC', 'PL', 'ΔPL', 'ΔPL bar']);
  expect(t.panels).toHaveLength(4);
  // Column widths 1, 1, 1, 3.
  expect(t.panels[3].width / t.panels[0].width).toBeCloseTo(3, 2);
  // Text columns: five right-aligned numbers ending at the right of their
  // column (x = 1 on [0, 1], expanded by 5 % as in ggplot2 — right-aligned
  // labels at the top of the range need no room on the right), all at one x.
  for (const p of t.panels.slice(0, 3)) {
    expect(p.texts).toHaveLength(5);
    expect(p.bars).toHaveLength(0);
    const xs = p.texts.map(txt => Number(txt.getAttribute('x')));
    expect(new Set(xs.map(x => x.toFixed(3))).size).toBe(1);
    for (const txt of p.texts) {
      expect(txt.getAttribute('text-anchor')).toBe('end');
      const x = Number(txt.getAttribute('x'));
      expect(x).toBeCloseTo(p.width * (1.05 / 1.1), 1);
      expect(x).toBeLessThan(p.width);
    }
  }
  // Regions top to bottom in data order.
  const ys = t.panels[0].texts.map(txt => Number(txt.getAttribute('y')));
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  expect(t.panels[0].texts.map(txt => txt.textContent)).toEqual(['120', '95', '143', '78', '101']);
  // Variances signed and coloured.
  const variances = t.panels[2].texts;
  expect(variances.map(v => v.textContent)).toEqual(['+10', '−5', '+13', '−7', '+3']);
  for (const v of variances) {
    expect(v.getAttribute('fill')).toBe(v.textContent!.startsWith('+') ? '#8CB400' : '#E0301E');
  }
  // Bar column: five finite bars inside the panel, green right, red left of zero.
  const bars = t.panels[3].bars;
  expect(bars).toHaveLength(5);
  expect(t.panels[3].texts).toHaveLength(0);
  const zero = Number(bars[0].getAttribute('x'));
  bars.forEach((b, i) => {
    const x = Number(b.getAttribute('x'));
    const w = Number(b.getAttribute('width'));
    expect(Number.isFinite(x) && Number.isFinite(w)).toBe(true);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + w).toBeLessThanOrEqual(t.panels[3].width + 0.01);
    const positive = [true, false, true, false, true][i];
    expect(b.getAttribute('fill')).toBe(positive ? '#8CB400' : '#E0301E');
    if (positive) expect(x).toBeCloseTo(zero, 0);
    else expect(x + w).toBeCloseTo(zero, 0);
  });
  // The zero line (IBCS): only in the bar column, one line at the bars' zero,
  // full panel height, red bars left of it and green bars right.
  expect(t.panels.slice(0, 3).map(p => p.zeroLines.length)).toEqual([0, 0, 0]);
  expect(t.panels[3].zeroLines).toHaveLength(1);
  const line = t.panels[3].zeroLines[0];
  expect(Number(line.getAttribute('x1'))).toBeCloseTo(zero, 1);
  expect(Number(line.getAttribute('y1'))).toBe(0);
  expect(Number(line.getAttribute('y2'))).toBeGreaterThan(0);
  // No value axis: no x labels, no axis line; no legend.
  expect(t.xLabels).toHaveLength(0);
  expect(t.visibleDomains).toHaveLength(0);
  expect(root.querySelector('.ggpbi-legend')).toBeNull();
}

describe('gallery sample: table with a bar column', () => {
  it('reads like a table: headers, right-aligned numbers, a wide bar column, no value axis', () => {
    const sample = gallerySamples.find(s => s.id === 'table-bars')!;
    runGallerySample(sample, el);
    expectCleanTable(el);
  });

  it('the R code is the ggplot2 + ggh4x spelling of the same chart', () => {
    const { r } = gallerySamples.find(s => s.id === 'table-bars')!;
    expect(r).toContain('facet_grid(cols = vars(column), scales = "free_x")');
    expect(r).toContain('ggh4x::force_panelsizes(cols = c(1, 1, 1, 3))');
    expect(r).toContain('expand_limits(x = 0)');
    expect(r).toContain('geom_vline(data = ~ subset(.x, column == "ΔPL bar"), aes(xintercept = zero))');
    expect(r).toContain('scale_fill_manual(');
    expect(r).toContain('scale_y_discrete(limits = rev)');
  });
});

describe('table with a bar column in Power BI (the demo page\'s settings)', () => {
  it('four X measures, X field per layer, a Vertical line layer, facets with widths: the same table', () => {
    const { container } = pbiTableBars();
    expectCleanTable(container);
  });
});

describe('X field per layer (Power BI)', () => {
  const data = { a: [1, 2, 3], b: [10, 20, 30] };
  const render = (layer2: Record<string, unknown>) => renderVisual({
    categories: [{ name: 'g', role: 'y', values: ['p', 'q', 'r'] }],
    measures: [
      { name: 'A', role: 'x', values: data.a },
      { name: 'B', role: 'x', values: data.b },
    ],
    objects: {
      layer1: { enabled: true, type: 'point' },
      layer2: { enabled: true, type: 'point', ...layer2 },
    },
  });
  const xsOf = (root: Element) => [...root.querySelectorAll('.ggpbi-layer-point')].map(g =>
    [...g.querySelectorAll('.ggpbi-point')].map(p =>
      Number(/translate\(([-\d.e]+)/.exec(p.getAttribute('transform')!)![1])));

  it('X field 2 gives the layer the second X measure; the scale reaches both', () => {
    const { container } = render({ xField: 'x2' });
    const [first, second] = xsOf(container);
    expect(first).toHaveLength(3);
    expect(second).toHaveLength(3);
    // 1 … 3 sit far left of 10 … 30 on one shared x scale.
    expect(Math.max(...first)).toBeLessThan(Math.min(...second));
  });

  it('Auto keeps the first X measure for every layer', () => {
    const { container } = render({});
    const [first, second] = xsOf(container);
    expect(second).toEqual(first);
  });
});
