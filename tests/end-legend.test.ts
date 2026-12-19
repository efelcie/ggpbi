/**
 * The legend at the line end (IBCS UN 2.3): a line layer writes its
 * `legendLabel` at its last point instead of in the legend —
 *
 *   geom_line(aes(y = ac)) +
 *   geom_text(data = ~ slice_max(.x, month), aes(label = paste("Actual", ac)))
 *
 * The name stands right of the line end, apart from the value: with
 * `endLabel` the value stays at its point like every year-end value.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { buildPlot } from '../src/pipeline';
import { computePaneWriteback } from '../src/pane-writeback';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { renderVisual, solid } from './helpers/pbi-host';
import type { GeomConfig, PlotSpec } from '../src/types';

// 36 month-ends, Nov 2023 .. Oct 2026. Invented: +0.1M a month from 6.5M,
// a flat reference line below it, a text field naming the measure.
const months = Array.from({ length: 36 }, (_, i) => new Date(2023, 10 + i + 1, 0));
const rows = months.map((month, i) => ({ month, ltm: 6.5e6 + i * 0.1e6, ref: 6e6, basis: 'Revenue' }));

const spec = (main: Partial<GeomConfig>, ref: Partial<GeomConfig> = {}): PlotSpec => ({
  data: rows as any,
  aes: { x: 'month', y: 'ltm' },
  layers: [
    { geom: { type: 'line', color: '#A6A6A6', legendLabel: 'Reference', ...ref } as GeomConfig, aes: { y: 'ref' } },
    { geom: { type: 'line', color: '#404040', size: 2, ...main } as GeomConfig, aes: { y: 'ltm' } },
  ],
  scales: { y: { labels: 'compact' } },
  width: 900,
  height: 400,
});

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const draw = (s: PlotSpec): SVGSVGElement => {
  const b = ggpbi().data(s.data!).aes(s.aes).scale(s.scales!).size(900, 400);
  if (s.yLabel !== undefined) b.labels(undefined, s.yLabel);
  if (s.endLegendMode) b.legend({ endNames: s.endLegendMode });
  if (s.theme) b.theme(s.theme as any);
  for (const layer of s.layers) b.layer(layer);
  return b.renderTo(el);
};
const endLabels = (svg: SVGSVGElement) => [...svg.querySelectorAll('.ggpbi-end-label')];
/** The names right of the panel, and the values at their points. */
const names = (svg: SVGSVGElement) => [...svg.querySelectorAll('.ggpbi-end-label-outside')];
const values = (svg: SVGSVGElement) =>
  endLabels(svg).filter(l => !l.classList.contains('ggpbi-end-label-outside')).map(l => l.textContent!);
/** The end value the same line prints without a name. */
const plainEnd = (main: Partial<GeomConfig>): string => {
  const box = document.createElement('div');
  document.body.appendChild(box);
  const s = spec({ ...main, endLegend: false });
  const b = ggpbi().data(s.data!).aes(s.aes).scale(s.scales!).size(900, 400);
  for (const layer of s.layers) b.layer(layer);
  const texts = [...b.renderTo(box).querySelectorAll('.ggpbi-end-label')].map(l => l.textContent!);
  box.remove();
  return texts[texts.length - 1];
};

describe('endLegend', () => {
  it('takes the layer out of the legend; the other layer keeps its key', () => {
    const { legend } = buildPlot(spec({ legendLabel: 'Actual', endLegend: true }));
    expect(legend.entries.map(e => e.label)).toEqual(['Reference']);
  });

  it('with endLabel: the value at its point, the name apart from it right of the line end', () => {
    const main = { legendLabel: 'Actual', endLegend: true, endLabel: true, endPoint: true };
    const value = plainEnd(main);
    expect(value).toMatch(/M$/);
    const svg = draw(spec(main));
    expect(values(svg)).toEqual([value]);
    expect(values(svg)[0]).toBe(plainEnd(main));
    const [name] = names(svg);
    expect(name.textContent).toBe('Actual');
    expect(name.getAttribute('font-weight')).toBe('400');
    expect(name.getAttribute('text-anchor')).toBe('start');
    expect(svg.querySelectorAll('.ggpbi-legend-entry')).toHaveLength(1);
  });

  it('without endLabel: the name alone at the line end', () => {
    const svg = draw(spec({ legendLabel: 'Actual', endLegend: true }));
    expect(endLabels(svg).map(l => l.textContent)).toEqual(['Actual']);
    expect(svg.querySelectorAll('.ggpbi-end-point')).toHaveLength(0);
  });

  it('both: every value stays at its point, the name stands apart', () => {
    const svg = draw(spec({ legendLabel: 'Actual', endLegend: true, endLabel: true, endPoint: true, endMarksAt: 'both' }));
    expect(values(svg)).toEqual(['6.6M', '7.8M', '9.0M', '10.0M']);
    expect(names(svg).map(l => l.textContent)).toEqual(['Actual']);
  });

  it('yearEnds: the running end gets the name, without a dot or a value', () => {
    const svg = draw(spec({ legendLabel: 'Actual', endLegend: true, endLabel: true, endPoint: true, endMarksAt: 'yearEnds' }));
    expect(values(svg)).toEqual(['6.6M', '7.8M', '9.0M']);
    expect(names(svg).map(l => l.textContent)).toEqual(['Actual']);
    expect(svg.querySelectorAll('.ggpbi-end-point')).toHaveLength(3);
  });

  it('a label from the data resolves as in the legend', () => {
    const main = { legendLabel: '{basis}', endLegend: true, endLabel: true };
    const svg = draw(spec(main));
    expect(names(svg).map(l => l.textContent)).toEqual(['Revenue']);
    expect(values(svg)).toEqual([plainEnd(main)]);
  });

  it('a reference line names itself without a value', () => {
    const svg = draw(spec({}, { endLegend: true }));
    expect(endLabels(svg).map(l => l.textContent)).toEqual(['Reference']);
    expect(buildPlot(spec({}, { endLegend: true })).legend.entries).toEqual([]);
  });

  it('without a legend label nothing changes', () => {
    const svg = draw(spec({ endLegend: true, endLabel: true }));
    expect(endLabels(svg).map(l => l.textContent)).toEqual([plainEnd({ endLabel: true })]);
  });

  it('the name stands right of the panel, which gives up the room for it', () => {
    const named = buildPlot(spec({ legendLabel: 'Actual', endLegend: true, endLabel: true })).layout;
    const bare = buildPlot(spec({ endLabel: true }, { legendLabel: '' })).layout;
    expect(named.endRoom).toBeGreaterThan(0);
    // The reference keeps its legend key; the name's room comes on top.
    expect(named.margin.right).toBe(bare.margin.right + named.legendRoom!.right + named.endRoom!);
    const svg = draw(spec({ legendLabel: 'Actual', endLegend: true, endLabel: true, endPoint: true }));
    const dot = svg.querySelector('.ggpbi-end-point')!;
    expect(Number(names(svg)[0].getAttribute('x'))).toBeGreaterThan(Number(dot.getAttribute('cx')));
  });

  // The reference ends 1% below the main line: their names would overlap.
  const close = rows.map(r => ({ ...r, ref: r.ltm * 0.99 }));
  const crowded = (extra: Partial<PlotSpec> = {}): PlotSpec => ({
    ...spec({ legendLabel: 'Actual', endLegend: true, endLabel: true }, { endLegend: true }), data: close as any, ...extra });

  it('ends too close to tell apart: every name goes into the legend, on the right', () => {
    const built = buildPlot(crowded({ showLegend: false }));
    expect(built.endNames?.filter(Boolean)).toEqual([]);
    expect(built.legend.entries.map(e => e.label)).toEqual(['Reference', 'Actual']);
    // Shown even where the legend was off: the names must stand somewhere.
    expect(built.spec.showLegend).toBe(true);
    const svg = draw(crowded());
    expect(names(svg)).toHaveLength(0);
    const legend = svg.querySelector('.ggpbi-legend')!;
    expect(legend.getAttribute('data-direction')).toBe('vertical');
    expect(legend.textContent).toContain('Reference');
    expect(legend.textContent).toContain('Actual');
    // The values stay at their points.
    expect(values(svg).length).toBeGreaterThan(0);
  });

  it('ends far apart keep their names', () => {
    const built = buildPlot(spec({ legendLabel: 'Actual', endLegend: true }, { endLegend: true }));
    expect(built.endNames?.filter(Boolean)).toEqual(['Reference', 'Actual']);
    expect(built.legend.entries).toHaveLength(0);
  });

  it("in a fixed endRoom the legend takes the names' room: the panel keeps its width", () => {
    const theme = { endRoom: 160 };
    const fallback = buildPlot(crowded({ theme }));
    const bars = buildPlot({ ...spec({ type: 'col' } as Partial<GeomConfig>, { legendLabel: '' }), theme });
    expect(fallback.legend.entries).toHaveLength(2);
    expect(fallback.layout.legendInEndRoom).toBe(true);
    expect(fallback.layout.innerWidth).toBe(bars.layout.innerWidth);
    const svg = draw(crowded({ theme }));
    const x = Number(/translate\(([-\d.]+)/.exec(svg.querySelector('.ggpbi-legend')!.getAttribute('transform')!)![1]);
    expect(x).toBeLessThan(fallback.layout.innerWidth + 40);
  });

  it("endNames 'always' keeps crowded names at the ends, pushed apart", () => {
    const s = crowded({ endLegendMode: 'always' });
    const ys = names(draw(s)).map(l => Number(l.getAttribute('y'))).sort((a, b) => a - b);
    expect(ys).toHaveLength(2);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(buildPlot(s).theme.axisTextSize);
  });

  it('a y axis on the right without numbers or title leaves the room free', () => {
    // The IBCS line chart: axis on the right, its labels off, a blank title.
    const bare = { ...spec({ legendLabel: 'Actual', endLegend: true, endLabel: true }),
      yLabel: ' ', scales: { y: { position: 'right', showLabels: false } } } as PlotSpec;
    expect(buildPlot(bare).layout.endRoom).toBeGreaterThan(0);
    expect(names(draw(bare)).map(l => l.textContent)).toEqual(['Actual']);
    // With its numbers the axis stands there: the name stays inside.
    const labelled = { ...bare, scales: { y: { position: 'right' } } } as PlotSpec;
    expect(buildPlot(labelled).layout.endRoom).toBeUndefined();
  });

  it('a fixed endRoom lines up stacked charts, with names or without', () => {
    const theme = { endRoom: 120 };
    const line = buildPlot({ ...spec({ legendLabel: 'Actual', endLegend: true, endLabel: true }, { legendLabel: '' }), theme }).layout;
    const bars = buildPlot({ ...spec({ type: 'col' } as Partial<GeomConfig>, { legendLabel: '' }), theme }).layout;
    expect(line.endRoom).toBe(120);
    expect(bars.endRoom).toBe(120);
    expect(line.innerWidth).toBe(bars.innerWidth);
  });

  it('the pane carries endRoom to the theme', () => {
    const nameX = (theme: Record<string, unknown>) => {
      const { container } = renderVisual({
        width: 900, height: 400,
        categories: [{ name: 'Month', role: 'x', values: months }],
        measures: [{ name: 'Revenue LTM', values: rows.map(r => r.ltm) }],
        objects: {
          theme,
          layer1: { enabled: true, type: 'line', yField: 'y1', legendLabel: 'Actual', endLegend: true },
        },
      });
      const name = container.querySelector('.ggpbi-end-label-outside')!;
      expect(name.textContent).toBe('Actual');
      return Number(name.getAttribute('x'));
    };
    // 150 px is far wider than "Actual" needs: the line ends further left.
    expect(nameX({ endRoom: 150 })).toBeLessThan(nameX({}) - 50);
  });

  it('a faceted plot keeps the name inside its panel', () => {
    const s = { ...spec({ legendLabel: 'Actual', endLegend: true }), facet: { wrap: 'basis' } };
    expect(buildPlot(s).layout.endRoom).toBeUndefined();
    const b = ggpbi().data(s.data!).aes(s.aes).facet({ wrap: 'basis' }).size(900, 400);
    for (const layer of s.layers) b.layer(layer);
    const [label] = endLabels(b.renderTo(el));
    expect(label.getAttribute('text-anchor')).toBe('end');
  });

  it("the JS view carries endNames 'always' back to the pane", () => {
    const table = () => ggpbi().data(rows as any).aes({ x: 'month', y: 'ltm' })
      .layer({ geom: { type: 'line', legendLabel: 'Actual', endLegend: true } });
    const code = specToCode(table().legend({ endNames: 'always' }).spec());
    expect(code).toContain("endNames: 'always'");
    const parsed = parseCode(code);
    if (!parsed.ok) throw new Error(parsed.error);
    const base = table().spec();
    const result = computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
    expect(result.instances.find(i => i.objectName === 'legend')?.properties).toMatchObject({ endNamesAlways: true });
  });

  it('the JS view carries the option back to the pane', () => {
    const table = () => ggpbi().data(rows as any).aes({ x: 'month', y: 'ltm' });
    const live = table().layer({ geom: { type: 'line', legendLabel: 'Actual', endLegend: true } }).spec();
    const code = specToCode(live);
    expect(code).toContain('endLegend: true');
    const parsed = parseCode(code);
    if (!parsed.ok) throw new Error(parsed.error);
    const base = table().layer({ geom: { type: 'line', legendLabel: 'Actual' } }).spec();
    const result = computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
    expect(result.instances.find(i => i.objectName === 'layer1')?.properties).toMatchObject({ endLegend: true });
  });
});

describe('in the Power BI visual', () => {
  it('Layer → Line → Legend at end reaches the line', () => {
    const { container } = renderVisual({
      width: 900, height: 400,
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Revenue LTM', values: rows.map(r => r.ltm) }],
      objects: {
        layer1: {
          enabled: true, type: 'line', yField: 'y1', fill: solid('#404040'),
          endLabel: true, legendLabel: 'Actual', endLegend: true,
        },
      },
    });
    const labels = [...container.querySelectorAll('.ggpbi-end-label')];
    expect(labels.find(l => l.classList.contains('ggpbi-end-label-outside'))!.textContent).toBe('Actual');
    expect(labels.find(l => !l.classList.contains('ggpbi-end-label-outside'))!.textContent).toMatch(/^10/);
    expect(container.querySelectorAll('.ggpbi-legend-entry')).toHaveLength(0);
  });
});
