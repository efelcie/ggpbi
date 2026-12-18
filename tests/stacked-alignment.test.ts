import { describe, it, expect } from 'vitest';
import { ggpbi } from '../src/index';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';
import { renderVisual, type HarnessUpdate } from './helpers/pbi-host';

/**
 * Stacked charts: several visuals on one page with the same left edge,
 * the same width and the same dates on x — a line chart, a monthly bar
 * strip and a row of year labels under it. They read as one chart only
 * if every date lands on the same pixel in each of them.
 *
 * Two things moved the dates apart: y tick labels reserve room by their
 * text width (a hidden-by-colour "4000000" is wider than "40"), and every
 * geom padded the x domain by its own pixel size (points, line caps,
 * text, half a bar). `scaleY.showLabels = false` (ggplot2
 * `axis.text.y = element_blank()`) removes the label room, and
 * `scaleX.expand` replaces the geom padding with a fixed expansion, so
 * the mapping depends only on the dates and the panel width.
 */

const WIDTH = 1152;
const months = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2022, i + 1, 0)));
// Invented values: a large measure (wide y labels) and a small one.
const large = months.map((_, i) => 4_000_000 + 250_000 * Math.sin(i / 3) + i * 20_000);
const small = months.map((_, i) => 20 + (i % 7) * 3);
// One year label per year, on that year's first month; blank elsewhere.
const yearLabels = months.map((d, i) => (i === 0 || d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : null));

/** x of an element in SVG coordinates: its own x plus every ancestor translate. */
function absoluteX(el: Element, localX: number): number {
  let x = localX;
  for (let n = el.parentElement; n; n = n.parentElement) {
    const m = /translate\(\s*([-\d.e]+)/.exec(n.getAttribute('transform') ?? '');
    if (m) x += Number(m[1]);
  }
  return x;
}

const pointXs = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-point')).map(p =>
  absoluteX(p, Number(/translate\(\s*([-\d.e]+)/.exec(p.getAttribute('transform')!)![1])));
const barXs = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-bar')).map(b =>
  absoluteX(b, Number(b.getAttribute('x')) + Number(b.getAttribute('width')) / 2));
const textXs = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-text')).map(t =>
  absoluteX(t, Number(t.getAttribute('x'))));

/** The three charts of the stack, each with the same extra Format Pane objects. */
function renderStack(objects: Record<string, Record<string, unknown>>) {
  const base = { width: WIDTH, height: 240 };
  const x = { name: 'Month', role: 'x', values: months };
  const linePoint = renderVisual({
    ...base,
    categories: [x],
    measures: [{ name: 'Sales', values: large }],
    objects: {
      ...objects,
      layer1: { enabled: true, type: 'line', yField: 'y1' },
      layer2: { enabled: true, type: 'point', yField: 'y1' },
    },
  } satisfies HarnessUpdate).container;
  const bars = renderVisual({
    ...base,
    categories: [x],
    measures: [{ name: 'Orders', values: small }],
    objects: { ...objects, layer1: { enabled: true, type: 'bar', yField: 'y1' } },
  }).container;
  const barText = renderVisual({
    ...base,
    categories: [x, { name: 'Year', role: 'label', values: yearLabels }],
    measures: [{ name: 'Orders', values: small }],
    objects: {
      ...objects,
      layer1: { enabled: true, type: 'bar', yField: 'y1' },
      layer2: { enabled: true, type: 'text', yField: 'y1' },
    },
  }).container;
  return { linePoint, bars, barText };
}

const STACK_SETTINGS = {
  scaleX: { expand: 'halfStep' },
  scaleY: { showLabels: false },
};

describe('stacked charts put each date on the same pixel', () => {
  it('line+point, bars and bars+text agree to half a pixel', () => {
    const { linePoint, bars, barText } = renderStack(STACK_SETTINGS);
    const a = pointXs(linePoint);
    const b = barXs(bars);
    const c = barXs(barText);
    expect(a).toHaveLength(30);
    expect(b).toHaveLength(30);
    expect(c).toHaveLength(30);
    for (let i = 0; i < 30; i++) {
      expect(Math.abs(b[i] - a[i]), `month ${i}: bars vs points`).toBeLessThan(0.5);
      expect(Math.abs(c[i] - a[i]), `month ${i}: bars+text vs points`).toBeLessThan(0.5);
    }
    // The year labels sit on their months too.
    const labelled = yearLabels.flatMap((l, i) => (l ? [i] : []));
    const t = textXs(barText);
    expect(t).toHaveLength(labelled.length);
    labelled.forEach((mi, k) => expect(Math.abs(t[k] - a[mi])).toBeLessThan(0.5));
  });

  it('expand = none puts the first and last date on the panel edges', () => {
    const { linePoint, bars } = renderStack({ ...STACK_SETTINGS, scaleX: { expand: 'none' } });
    const a = pointXs(linePoint);
    const b = barXs(bars);
    for (let i = 0; i < 30; i++) expect(Math.abs(b[i] - a[i])).toBeLessThan(0.5);
    const panel = linePoint.querySelector('.ggpbi-panel')!;
    const left = absoluteX(panel, 0);
    const right = left + Number(panel.getAttribute('width'));
    expect(a[0]).toBeCloseTo(left, 6);
    expect(a[29]).toBeCloseTo(right, 6);
  });

  it('half a step leaves half the smallest date gap on each side', () => {
    const { linePoint } = renderStack(STACK_SETTINGS);
    const a = pointXs(linePoint);
    const panel = linePoint.querySelector('.ggpbi-panel')!;
    const left = absoluteX(panel, 0);
    const width = Number(panel.getAttribute('width'));
    // Smallest gap between month ends: February, 28 days.
    const day = 24 * 3600 * 1000;
    const span = months[29].getTime() - months[0].getTime() + 28 * day;
    expect(a[0] - left).toBeCloseTo((14 * day / span) * width, 6);
    expect(left + width - a[29]).toBeCloseTo((14 * day / span) * width, 6);
  });

  it('without the settings the charts stay as they were (geom padding, label room)', () => {
    const { linePoint, bars } = renderStack({});
    const a = pointXs(linePoint);
    const b = barXs(bars);
    // The default keeps room for each chart's marks and labels, so the
    // stack does not line up — the settings are opt-in.
    expect(Math.abs(a[0] - b[0])).toBeGreaterThan(5);
  });
});

describe('blank axis text (ggplot2 axis.text = element_blank())', () => {
  it('drops the labels but keeps the ticks', () => {
    const { linePoint } = renderStack({ scaleX: { showLabels: false }, scaleY: { showLabels: false } });
    for (const axis of ['x', 'y']) {
      const g = linePoint.querySelector(`.ggpbi-axis-${axis}`)!;
      expect(g.querySelectorAll('.tick line').length, axis).toBeGreaterThan(0);
      expect(g.querySelectorAll('text').length, axis).toBe(0);
    }
  });

  it('a label colour alone still reserves the room the text would take', () => {
    // The old way to hide labels: paint them in the background colour.
    // They stay in the layout, so wide numbers push the panel right.
    const paper = { solid: { color: '#FFFFFF' } };
    const hidden = renderStack({ scaleY: { labelColor: paper } });
    const blank = renderStack({ scaleY: { showLabels: false } });
    const left = (c: HTMLElement) => absoluteX(c.querySelector('.ggpbi-panel')!, 0);
    expect(left(hidden.linePoint)).toBeGreaterThan(left(hidden.bars));
    expect(left(blank.linePoint)).toBe(left(blank.bars));
  });
});

describe('the guide example (docs/guide.md, Stacking Charts on One Page)', () => {
  it('two builder charts line up', () => {
    const rows = months.map((month, i) => ({ month, sales: large[i], orders: small[i], year: yearLabels[i] }));
    const top = document.createElement('div');
    const bottom = document.createElement('div');
    document.body.append(top, bottom);

    const stack = { x: { expand: 'halfStep' }, y: { showLabels: false } } as const;

    ggpbi().data(rows as any).aes({ x: 'month', y: 'sales' })
      .layer({ geom: { type: 'line' } })
      .layer({ geom: { type: 'point' } })
      .scale({ ...stack, x: { ...stack.x, showLabels: false } })
      .size(1152, 240).renderTo(top);

    ggpbi().data(rows as any).aes({ x: 'month', y: 'orders', label: 'year' })
      .layer({ geom: { type: 'bar' } })
      .layer({ geom: { type: 'text' } })
      .scale(stack)
      .size(1152, 240).renderTo(bottom);

    const a = pointXs(top);
    const b = barXs(bottom);
    expect(a).toHaveLength(30);
    expect(b).toHaveLength(30);
    for (let i = 0; i < 30; i++) expect(Math.abs(b[i] - a[i]), `month ${i}`).toBeLessThan(0.5);
    expect(textXs(bottom)).toHaveLength(yearLabels.filter(Boolean).length);
    expect(top.querySelectorAll('.ggpbi-axis-x text')).toHaveLength(0);
    expect(bottom.querySelectorAll('.ggpbi-axis-x text').length).toBeGreaterThan(0);
  });
});

describe('expand and axis limits', () => {
  it('min and max still win over a fixed expansion', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const lo = months[0].getTime() - 40 * 24 * 3600 * 1000;
    const svg = ggpbi()
      .data(months.map((month, i) => ({ month, v: small[i] })) as any)
      .aes({ x: 'month', y: 'v' })
      .geom('point')
      .scale({ x: { expand: 'halfStep', min: lo } })
      .size(WIDTH, 240)
      .renderTo(container);
    const panel = svg.querySelector('.ggpbi-panel')!;
    const width = Number(panel.getAttribute('width'));
    const xs = Array.from(svg.querySelectorAll('.ggpbi-point')).map(p =>
      Number(/translate\(\s*([-\d.e]+)/.exec(p.getAttribute('transform')!)![1]));
    // The left end is the limit; the right end keeps its half step.
    const day = 24 * 3600 * 1000;
    const hi = months[29].getTime() + 14 * day;
    expect(xs[0]).toBeCloseTo((40 * day / (hi - lo)) * width, 6);
  });
});

describe('a stack with the y axis on the right', () => {
  it('x labels on the bottom chart only still line up', () => {
    // With the y axis on the right, the left margin keeps room for half of
    // the first x label. It must not depend on whether the labels are
    // shown, or the bottom chart (with labels) shifts against the others.
    const shared = { scaleX: { expand: 'halfStep' }, scaleY: { showLabels: false, position: 'right' } };
    const top = renderStack({ ...shared, scaleX: { ...shared.scaleX, showLabels: false } });
    const bottom = renderStack(shared);
    const a = pointXs(top.linePoint);
    const b = barXs(bottom.bars);
    for (let i = 0; i < 30; i++) expect(Math.abs(b[i] - a[i]), `month ${i}`).toBeLessThan(0.5);
  });
});

describe('expand on a category x axis', () => {
  it('half a step centres the bands on an even share of the width', () => {
    const cats = months.map(d => d.toISOString().slice(0, 7));
    const x = { name: 'Month', role: 'x', values: cats };
    const objects = { scaleX: { expand: 'halfStep' }, scaleY: { showLabels: false } };
    const a = renderVisual({
      width: WIDTH, height: 240, categories: [x], measures: [{ name: 'Sales', values: large }],
      objects: {
        ...objects,
        layer1: { enabled: true, type: 'line', yField: 'y1' },
        layer2: { enabled: true, type: 'point', yField: 'y1' },
      },
    }).container;
    const c = renderVisual({
      width: WIDTH, height: 240,
      categories: [x, { name: 'Year', role: 'label', values: yearLabels }],
      measures: [{ name: 'Orders', values: small }],
      objects: {
        ...objects,
        layer1: { enabled: true, type: 'bar', yField: 'y1' },
        layer2: { enabled: true, type: 'text', yField: 'y1' },
      },
    }).container;
    const pa = pointXs(a);
    const pc = barXs(c);
    expect(pa).toHaveLength(30);
    for (let i = 0; i < 30; i++) expect(Math.abs(pc[i] - pa[i]), `category ${i}`).toBeLessThan(0.5);
    const panel = a.querySelector('.ggpbi-panel')!;
    const step = Number(panel.getAttribute('width')) / 30;
    expect(pa[0] - absoluteX(panel, 0)).toBeCloseTo(step / 2, 6);
  });

  it('none centres the first and last category on the panel edges', () => {
    // ggplot2 expansion(0) on a discrete scale: positions 1 and n sit on
    // the edges — the same rule as on a continuous axis.
    const draw = (geom: 'bar' | 'point') => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      return ggpbi()
        .data(['a', 'b', 'c', 'd'].map((k, i) => ({ k, v: i + 1 })) as any)
        .aes({ x: 'k', y: 'v' })
        .geom(geom)
        .scale({ x: { expand: 'none' } })
        .size(600, 300)
        .renderTo(container);
    };
    const bars = draw('bar');
    const width = Number(bars.querySelector('.ggpbi-panel')!.getAttribute('width'));
    const centres = Array.from(bars.querySelectorAll('.ggpbi-bar')).map(b =>
      Number(b.getAttribute('x')) + Number(b.getAttribute('width')) / 2);
    expect(centres[0]).toBeCloseTo(0, 6);
    expect(centres[3]).toBeCloseTo(width, 6);
    const points = Array.from(draw('point').querySelectorAll('.ggpbi-point')).map(p =>
      Number(/translate\(\s*([-\d.e]+)/.exec(p.getAttribute('transform')!)![1]));
    points.forEach((x, i) => expect(x).toBeCloseTo(centres[i], 6));
  });
});

describe('expand in facet panels', () => {
  it('none puts the first and last date on the edges of every panel', () => {
    const rows = months.flatMap((m, i) => [
      { month: m, value: large[i], panel: 'a' },
      { month: m, value: large[i] * 1.1, panel: 'b' },
    ]);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const svg = ggpbi()
      .data(rows as any)
      .aes({ x: 'month', y: 'value' })
      .geom('point')
      .facet({ wrap: 'panel', ncol: 1 })
      .scale({ x: { expand: 'none' } })
      .size(WIDTH, 400)
      .renderTo(container);
    const panels = Array.from(svg.querySelectorAll('.ggpbi-facet-panel'));
    expect(panels).toHaveLength(2);
    for (const p of panels) {
      const xs = Array.from(p.querySelectorAll('.ggpbi-point')).map(pt =>
        Number(/translate\(\s*([-\d.e]+)/.exec(pt.getAttribute('transform')!)![1]));
      const width = Number(p.querySelector('.ggpbi-panel')!.getAttribute('width'));
      expect(Math.min(...xs)).toBeCloseTo(0, 6);
      expect(Math.max(...xs)).toBeCloseTo(width, 6);
    }
  });
});

describe('the code views carry both settings', () => {
  const spec = {
    data: [{ month: new Date(2024, 0, 31), y: 1 }],
    aes: { x: 'month', y: 'y' },
    layers: [{ geom: { type: 'bar' } }],
    scales: {
      x: { showLabels: false, expand: 'halfStep' },
      y: { showLabels: false },
    },
  } as PlotSpec;

  it('R: labels = NULL and expand round-trip', () => {
    const code = specToR(spec, {});
    expect(code).toContain('scale_x_continuous(labels = NULL, expand = "halfStep")');
    expect(code).toContain('scale_y_continuous(labels = NULL)');
    const parsed = parseR(code);
    expect(parsed.ok, parsed.ok === false ? parsed.error : '').toBe(true);
    if (parsed.ok !== true) return;
    expect(parsed.patch.scales).toEqual(spec.scales);
  });

  it('R: expand none is ggplot2 expand = c(0, 0)', () => {
    const code = specToR({ ...spec, scales: { x: { expand: 'none' } } }, {});
    expect(code).toContain('scale_x_continuous(expand = c(0, 0))');
    const parsed = parseR(code);
    expect(parsed.ok === true && parsed.patch.scales).toEqual({ x: { expand: 'none' } });
  });

  it('R: a label format survives hidden labels', () => {
    const scales = { y: { labels: 'compact', showLabels: false } } as PlotSpec['scales'];
    const code = specToR({ ...spec, scales }, {});
    expect(code).toContain('scale_y_continuous(labels = "compact", show_labels = FALSE)');
    const parsed = parseR(code);
    expect(parsed.ok === true && parsed.patch.scales).toEqual(scales);
  });

  it('JS code edits write back to the pane', () => {
    expect(specToCode(spec)).toContain(
      ".scale({ x: { showLabels: false, expand: 'halfStep' }, y: { showLabels: false } })");
    const code = [
      'ggpbi()',
      "  .aes({ x: 'month', y: 'y' })",
      "  .geom('bar')",
      "  .scale({ x: { showLabels: false, expand: 'halfStep' }, y: { showLabels: false } })",
      '  .renderTo(element);',
    ].join('\n');
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    const live: PlotSpec = { data: spec.data, aes: spec.aes, layers: spec.layers };
    const result = computePaneWriteback(parsed.patch, live, applyCodeEdit(live, parsed.patch), {});
    const props = (name: string) => result.instances.find(i => i.objectName === name)?.properties;
    expect(props('scaleX')).toEqual({ showLabels: false, expand: 'halfStep' });
    expect(props('scaleY')).toEqual({ showLabels: false });
    expect(result.residual).toBe(false);
  });

  it('deleting them from the code reverts the pane to its defaults', () => {
    const parsed = parseCode("ggpbi()\n  .aes({ x: 'month', y: 'y' })\n  .geom('bar')\n  .renderTo(element);");
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    const defaults = { scaleX: { showLabels: true, expand: 'auto' }, scaleY: { showLabels: true } };
    const result = computePaneWriteback(parsed.patch, spec, applyCodeEdit(spec, parsed.patch), defaults);
    const props = (name: string) => result.instances.find(i => i.objectName === name)?.properties;
    expect(props('scaleX')).toEqual({ showLabels: true, expand: 'auto' });
    expect(props('scaleY')).toEqual({ showLabels: true });
  });
});
