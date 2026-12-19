/**
 * xintercept / yintercept as aesthetics: geom_vline(aes(xintercept = f))
 * and geom_hline(aes(yintercept = f)), like ggplot2.
 *
 * The lines come from the rows — one per distinct value in a panel
 * (ggplot2's GeomVline draws unique(data)), facets split them, rows
 * without a value drop, and the field trains its position scale
 * (xintercept is one of ggplot2's x aesthetics). The fixed form,
 * `xintercept: 5` on the geom, keeps its old behaviour: every panel,
 * no scale training.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as d3 from 'd3';
import { vlineToScene } from '../src/geoms/vline';
import { hlineToScene } from '../src/geoms/hline';
import { bindData } from '../src/bind-data';
import { ggpbi } from '../src/index';
import { specToCode } from '../src/codegen';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { renderVisual } from './helpers/pbi-host';
import type { DataPoint, PlotSpec } from '../src/types';

afterEach(() => vi.restoreAllMocks());

const xLinear = d3.scaleLinear().domain([0, 10]).range([0, 100]);
const yLinear = d3.scaleLinear().domain([0, 10]).range([100, 0]);

describe('scene builders: lines from the rows', () => {
  const rows: DataPoint[] = [{ t: 2 }, { t: 5 }, { t: 5 }, { t: null }];

  it('vline: one line per distinct xintercept; missing values drop with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const nodes = vlineToScene(bindData(rows, { xintercept: 't' }), xLinear, yLinear, { type: 'vline' }, undefined, 80, 60);
    expect(nodes.map(n => n.x1)).toEqual([20, 50]);
    expect(nodes[0]).toMatchObject({ y1: 0, y2: 60, class: 'ggpbi-vline' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('removed 1 rows containing non-finite values (geom_vline)'));
  });

  it('naRm drops missing values silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vlineToScene(bindData(rows, { xintercept: 't' }), xLinear, yLinear, { type: 'vline', naRm: true }, undefined, 80, 60);
    expect(warn).not.toHaveBeenCalled();
  });

  it('hline: one line per distinct yintercept, full panel width', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const nodes = hlineToScene(bindData(rows, { yintercept: 't' }), xLinear, yLinear, { type: 'hline' }, undefined, 80);
    expect(nodes.map(n => n.y1)).toEqual([80, 50]);
    expect(nodes[0]).toMatchObject({ x1: 0, x2: 80, class: 'ggpbi-hline' });
  });

  it('a fixed intercept wins over the aesthetic and is unchanged (no dedupe)', () => {
    const nodes = vlineToScene(bindData(rows, { xintercept: 't' }), xLinear, yLinear,
      { type: 'vline', xintercept: [7, 7] }, undefined, 80, 60);
    expect(nodes.map(n => n.x1)).toEqual([70, 70]);
  });

  it('no aesthetic and no fixed intercept: no line, no warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(vlineToScene(bindData(rows, { x: 't' }), xLinear, yLinear, { type: 'vline' }, undefined, 80, 60)).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('band axis: a level sits in the middle of its band, a number counts levels', () => {
    const band = d3.scaleBand<string>().domain(['a', 'b']).range([0, 100]);
    const pts = bindData([{ t: 'b' }, { t: 1.5 }], { xintercept: 't' });
    const nodes = vlineToScene(pts, band, yLinear, { type: 'vline' }, undefined, 80, 60);
    expect(nodes.map(n => n.x1)).toEqual([75, 50]);
  });
});

/** Render a library spec and return the svg. */
function draw(build: ReturnType<typeof ggpbi>): SVGSVGElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return build.size(500, 300).renderTo(el);
}

const linesPerPanel = (svg: Element, cls: string) =>
  [...svg.querySelectorAll('.ggpbi-facet')].map(f => f.querySelectorAll(`.${cls}`).length);

describe('facets split the lines like any layer', () => {
  const rows: DataPoint[] = [
    { g: 'A', x: 1, y: 1, target: 3 }, { g: 'A', x: 2, y: 2, target: 3 },
    { g: 'B', x: 1, y: 5, target: 8 }, { g: 'B', x: 2, y: 6, target: 8 },
  ];

  it('a reference line per facet, at that facet\'s own value', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .layer({ geom: { type: 'hline' }, aes: { yintercept: 'target' } })
      .facet({ wrap: 'g' }));
    expect(linesPerPanel(svg, 'ggpbi-hline')).toEqual([1, 1]);
    // Same fixed y scale: 3 sits lower (larger pixel y) than 8.
    const [a, b] = [...svg.querySelectorAll('.ggpbi-hline')].map(l => Number(l.getAttribute('y1')));
    expect(a).toBeGreaterThan(b);
  });

  it('a line in one facet only: the layer has rows for that level alone', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .layer({ geom: { type: 'hline', filter: d => d.g === 'B' }, aes: { yintercept: 'target' } })
      .facet({ wrap: 'g' }));
    expect(linesPerPanel(svg, 'ggpbi-hline')).toEqual([0, 1]);
  });

  it('the fixed form still draws in every panel', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .geom('hline', { yintercept: 4 })
      .facet({ wrap: 'g' }));
    expect(linesPerPanel(svg, 'ggpbi-hline')).toEqual([1, 1]);
  });

  it('free scales: each panel trains on its own intercepts', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .layer({ geom: { type: 'hline' }, aes: { yintercept: 'target' } })
      .facet({ wrap: 'g', freeY: true }));
    for (const f of svg.querySelectorAll('.ggpbi-facet')) {
      const h = Number(f.querySelector('.ggpbi-panel')!.getAttribute('height'));
      const y = Number(f.querySelector('.ggpbi-hline')!.getAttribute('y1'));
      // Panel A: y 1 … 2, target 3 — on the panel only because it trained.
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(h);
    }
  });
});

describe('scale training', () => {
  const rows: DataPoint[] = [{ x: 1, y: 1, target: 20 }, { x: 2, y: 2, target: 20 }];

  it('the aesthetic trains its axis, as in ggplot2: a line beyond the data is on the panel', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .layer({ geom: { type: 'hline' }, aes: { yintercept: 'target' } }));
    const y = Number(svg.querySelector('.ggpbi-hline')!.getAttribute('y1'));
    expect(y).toBeGreaterThanOrEqual(0);
    const ticks = [...svg.querySelectorAll('.ggpbi-axis-y .tick text')].map(t => Number(t.textContent));
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(20);
  });

  it('vline: the aesthetic widens x', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .layer({ geom: { type: 'vline' }, aes: { xintercept: 'target' } }));
    const ticks = [...svg.querySelectorAll('.ggpbi-axis-x .tick text')].map(t => Number(t.textContent));
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(20);
  });

  it('the fixed form does not (unchanged): the line extrapolates off the panel', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .geom('hline', { yintercept: 20 }));
    const y = Number(svg.querySelector('.ggpbi-hline')!.getAttribute('y1'));
    expect(y).toBeLessThan(0);
  });

  it('reference lines stay inert: no selection, no datum', () => {
    const svg = draw(ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
      .layer({ geom: { type: 'hline' }, aes: { yintercept: 'target' } }));
    expect(svg.querySelectorAll('.ggpbi-hline[data-select]').length).toBe(0);
  });
});

describe('code views', () => {
  const rows: DataPoint[] = [{ x: 1, y: 1, zero: 0 }];
  const spec = (): PlotSpec => ggpbi().data(rows).aes({ x: 'x', y: 'y' }).geom('point')
    .layer({ geom: { type: 'vline', linetype: 'dashed' }, aes: { xintercept: 'zero' } })
    .geom('hline', { yintercept: 4 })
    .spec();

  it('ggpbi: the position field rides in the geom options', () => {
    const code = specToCode(spec());
    expect(code).toContain(".geom('vline', { aes: { xintercept: 'zero' }, linetype: 'dashed' })");
    expect(code).toContain(".geom('hline', { yintercept: 4 })");
  });

  it('R: geom_vline(aes(xintercept = field)), the fixed form as before', () => {
    const code = specToR(spec());
    expect(code).toContain('geom_vline(aes(xintercept = zero), linetype = "dashed")');
    expect(code).toContain('geom_hline(yintercept = 4)');
  });

  it('both dialects round-trip: generate, parse, apply → the same chart', () => {
    const live = spec();
    for (const [code, parse] of [[specToCode(live), parseCode], [specToR(live), parseR]] as const) {
      const parsed = parse(code);
      expect(parsed.ok).toBe(true);
      if (parsed.ok !== true) continue;
      const merged = applyCodeEdit(live, parsed.patch);
      expect(merged.layers[1].aes).toEqual({ xintercept: 'zero' });
      expect((merged.layers[1].geom as any).aes).toBeUndefined();
      expect(specToCode(merged)).toBe(specToCode(live));
    }
  });

  it('R reads a new field, and geom_hline(aes(yintercept = …))', () => {
    const parsed = parseR('ggplot(data, aes(x = x, y = y)) +\n  geom_point() +\n  geom_hline(aes(yintercept = target), colour = "red")');
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    const merged = applyCodeEdit(spec(), parsed.patch);
    expect(merged.layers[1]).toMatchObject({ geom: { type: 'hline', color: 'red' }, aes: { yintercept: 'target' } });
  });

  it('R: aes(xintercept = 0) points at the fixed spelling', () => {
    const parsed = parseR('ggplot(data, aes(x = x, y = y)) +\n  geom_vline(aes(xintercept = 0))');
    expect(parsed.ok).toBe(false);
    if (parsed.ok === false) expect(parsed.error).toContain('geom_vline(xintercept = 0)');
  });

  it('fields carry the names the wells show, and map back on apply', () => {
    const live: PlotSpec = {
      data: [{ x1: 1, y: 1, x2: 0 }],
      aes: { x: 'x1', y: 'y' },
      layers: [{ geom: { type: 'point' } }, { geom: { type: 'vline' }, aes: { y: 'y', xintercept: 'x2' } }],
      dataFieldNames: { x1: 'Sum of value', x2: 'Zero line', y: 'Sum of y' },
    };
    const r = specToR(live);
    expect(r).toContain('geom_vline(aes(xintercept = `Zero line`))');
    const parsed = parseR(r);
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    const merged = applyCodeEdit(live, parsed.patch);
    expect(merged.layers[1].aes).toEqual({ y: 'y', xintercept: 'x2' });
  });
});

describe('Power BI: Vertical line / Horizontal line layers', () => {
  const groups = ['p', 'q', 'r'];

  it('a Vertical line layer draws at its X field, one line per distinct value', () => {
    const { container } = renderVisual({
      categories: [{ name: 'g', role: 'y', values: groups }],
      measures: [
        { name: 'A', role: 'x', values: [1, 2, 3] },
        { name: 'Mark', role: 'x', values: [10, 10, null] },
      ],
      objects: {
        layer1: { enabled: true, type: 'point' },
        layer2: { enabled: true, type: 'vline', xField: 'x2' },
      },
    });
    const lines = container.querySelectorAll('.ggpbi-vline');
    expect(lines).toHaveLength(1);
    // Trained: the line at 10 is inside the panel, right of every point.
    const x = Number(lines[0].getAttribute('x1'));
    const width = Number(container.querySelector('.ggpbi-panel')!.getAttribute('width'));
    expect(x).toBeLessThanOrEqual(width);
    const pointXs = [...container.querySelectorAll('.ggpbi-point')].map(p =>
      Number(/translate\(([-\d.e]+)/.exec(p.getAttribute('transform')!)![1]));
    expect(x).toBeGreaterThan(Math.max(...pointXs));
  });

  it('a Horizontal line layer draws at its Y field', () => {
    const { container } = renderVisual({
      categories: [{ name: 'month', role: 'x', values: ['Jan', 'Feb', 'Mar'] }],
      measures: [
        { name: 'Sales', role: 'y', values: [3, 5, 4] },
        { name: 'Target', role: 'y', values: [6, 6, 6] },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar', yField: 'y1' },
        layer2: { enabled: true, type: 'hline', yField: 'y2' },
      },
    });
    expect(container.querySelectorAll('.ggpbi-hline')).toHaveLength(1);
    expect(container.querySelectorAll('.ggpbi-bar')).toHaveLength(3);
  });

  it('the Reference Lines card is unchanged next to it', () => {
    const { container } = renderVisual({
      categories: [{ name: 'g', role: 'y', values: groups }],
      measures: [{ name: 'A', role: 'x', values: [1, 2, 3] }],
      objects: {
        layer1: { enabled: true, type: 'point' },
        referenceLines: { show: true, vlineAt: '2' },
      },
    });
    expect(container.querySelectorAll('.ggpbi-vline')).toHaveLength(1);
  });

  it('the R code view names the field as the well does', () => {
    const { container } = renderVisual({
      categories: [{ name: 'g', role: 'y', values: groups }],
      measures: [
        { name: 'A', role: 'x', values: [1, 2, 3] },
        { name: 'Mark', role: 'x', values: [10, 10, 10] },
      ],
      objects: {
        layer1: { enabled: true, type: 'point' },
        layer2: { enabled: true, type: 'vline', xField: 'x2' },
        theme: { showCode: true, codeSyntax: 'ggplot2' },
      },
    });
    expect(container.textContent).toContain('geom_vline(aes(xintercept = Mark)');
  });
});

describe('pane write-back', () => {
  const live = (): PlotSpec => ({
    data: [{ x: 1, y: 1, m: 2 }],
    aes: { x: 'x', y: 'y' },
    layers: [{ geom: { type: 'point' } }, { geom: { type: 'vline' }, aes: { xintercept: 'm' } }],
  });
  const writeback = (code: string, base = live()) => {
    const parsed = parseCode(`ggpbi()\n  .aes({ x: 'x', y: 'y' })\n  ${code}\n  .renderTo(element);`);
    if (parsed.ok !== true) throw new Error(parsed.error);
    return computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
  };

  it('a line from a field is a layer card: type vline, the field unchanged', () => {
    const result = writeback(".geom('point').geom('vline', { aes: { xintercept: 'm' }, linetype: 'dashed' })");
    const layer2 = result.instances.find(i => i.objectName === 'layer2')!;
    expect(layer2.properties).toMatchObject({ enabled: true, type: 'vline', lineStyle: 'dashed' });
    expect(result.residual).toBe(false);
  });

  it('another field is well state: overlay only', () => {
    expect(writeback(".geom('point').geom('vline', { aes: { xintercept: 'x' } })").residual).toBe(true);
  });

  it('a fixed position stays with the Reference Lines card, as before', () => {
    const result = writeback(".geom('point').geom('vline', { xintercept: 3 })");
    expect(result.residual).toBe(true);
    expect(result.instances.find(i => i.objectName === 'layer2')).toBeUndefined();
  });
});
