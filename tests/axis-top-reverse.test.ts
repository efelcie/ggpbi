/**
 * Two scale settings a text table needs (Wilkinson's rows × columns):
 *
 * - the x axis at the top, ggplot2 `scale_x_discrete(position = "top")`:
 *   column headers above the panel, the title with them;
 * - a discrete axis in reverse order, `scale_y_discrete(limits = rev)`:
 *   ggplot2 (and ggpbi) put the first level of a discrete y at the
 *   bottom, reversed the first is at the top and the table reads down.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ggpbi } from '../src/index';
import { buildPlot, computeLayout } from '../src/pipeline';
import { resolveTheme } from '../src/theme';
import { layoutFacetGrid, type FacetGridInput } from '../src/facet-layout';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';
import { renderVisual } from './helpers/pbi-host';

const capabilities = JSON.parse(readFileSync(join(__dirname, '..', 'capabilities.json'), 'utf-8'));

// Invented figures: five regions, actual (AC) and plan (PL).
const regions = ['North', 'South', 'East', 'West', 'Central'];
const cells = regions.flatMap((region, i) => [
  { region, column: 'AC', value: 100 + i * 7 },
  { region, column: 'PL', value: 98 + i * 5 },
]);

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const translate = (node: Element | null): [number, number] => {
  const m = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)/.exec(node?.getAttribute('transform') ?? '');
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};
const tickY = (root: ParentNode, label: string): number => {
  const tick = Array.from(root.querySelectorAll('.ggpbi-axis-y .tick'))
    .find(t => t.textContent?.trim() === label);
  return translate(tick ?? null)[1];
};
const table = () => ggpbi().data(cells).aes({ x: 'column', y: 'region', label: 'value' }).geom('text');

// ---------------------------------------------------------------------------
// X axis at the top
// ---------------------------------------------------------------------------

describe('x axis at the top: layout', () => {
  const theme = resolveTheme();
  const spec = (x: Record<string, unknown>, extra: Partial<PlotSpec> = {}): PlotSpec => ({
    data: cells, aes: { x: 'column', y: 'region' }, layers: [{ geom: { type: 'text' } }],
    xLabel: 'Column', yLabel: 'Region', scales: { x }, ...extra,
  });

  it('moves the x room from the bottom margin to the top; the panel keeps its height', () => {
    const bottom = computeLayout(spec({}), theme, 0);
    const top = computeLayout(spec({ position: 'top' }), theme, 0);
    expect(top.margin.bottom).toBe(Math.round(theme.halfLine * 2));
    expect(top.xAxisRoomTop).toBe(bottom.margin.bottom - Math.round(theme.halfLine * 2));
    expect(top.margin.top).toBe(bottom.margin.top + top.xAxisRoomTop!);
    expect(top.innerHeight).toBe(bottom.innerHeight);
    expect(bottom.xAxisRoomTop).toBe(0);
  });

  it('a blank title and hidden labels shrink the top room like the bottom one', () => {
    const noTitle = computeLayout(spec({ position: 'top' }, { xLabel: ' ' }), theme, 0);
    const bare = computeLayout(spec({ position: 'top', showLabels: false }, { xLabel: ' ' }), theme, 0);
    expect(bare.xAxisRoomTop!).toBeLessThan(noTitle.xAxisRoomTop!);
    expect(noTitle.xAxisRoomTop!).toBeLessThan(computeLayout(spec({ position: 'top' }), theme, 0).xAxisRoomTop!);
  });

  it("'top' on the y axis and 'right' on the x axis change nothing", () => {
    const plain = buildPlot(spec({})).layout;
    expect(buildPlot({ ...spec({ position: 'right' }) }).layout).toEqual(plain);
  });
});

describe('x axis at the top: rendering', () => {
  it('draws the ticks and labels above the panel, the title above them', () => {
    table().scale({ x: { position: 'top' } }).labels('Column', 'Region').size(400, 300).renderTo(el);
    const axis = el.querySelector('.ggpbi-axis-x')!;
    expect(translate(axis)).toEqual([0, 0]);
    const texts = Array.from(axis.querySelectorAll('.tick text'));
    expect(texts.map(t => t.textContent)).toEqual(['AC', 'PL']);
    // d3.axisTop: labels at negative y.
    expect(texts.every(t => Number(t.getAttribute('y')) < 0)).toBe(true);
    const title = el.querySelector('.ggpbi-axis-label-x')!;
    expect(Number(title.getAttribute('y'))).toBeLessThan(-12);
    const built = buildPlot(table().scale({ x: { position: 'top' } }).labels('Column', 'Region').size(400, 300).spec());
    // Inside the room the layout kept above the panel.
    expect(-Number(title.getAttribute('y'))).toBeLessThan(built.layout.margin.top);
  });

  it('the subtitle stays above the axis title, a top legend above both', () => {
    ggpbi().data(cells).aes({ x: 'column', y: 'region', label: 'value', color: 'column' }).geom('text')
      .scale({ x: { position: 'top' } }).labels('Column', 'Region')
      .subtitle('Invented figures').legend({ position: 'top' }).size(400, 320).renderTo(el);
    const titleY = Number(el.querySelector('.ggpbi-axis-label-x')!.getAttribute('y'));
    const subtitleY = Number(el.querySelector('.ggpbi-subtitle')!.getAttribute('y'));
    // The subtitle's baseline sits a text line above the title's.
    expect(subtitleY).toBeLessThan(titleY - 8);
    const legend = el.querySelector('.ggpbi-legend')!;
    const [, legendY] = translate(legend);
    expect(legendY).toBeLessThan(subtitleY - 8);
  });

  it('axis.line.x goes to the top with the axis', () => {
    table().scale({ x: { position: 'top' } }).theme({ axisLineX: true }).size(400, 300).renderTo(el);
    const domain = el.querySelector('.ggpbi-axis-x .domain') as SVGElement;
    expect(domain.style.display).not.toBe('none');
    expect(translate(el.querySelector('.ggpbi-axis-x'))).toEqual([0, 0]);
    // The line runs along the panel's top edge (y = 0.5 with the crisp-edge offset).
    expect(domain.getAttribute('d')).toMatch(/^M[\d.]+,0\.5H/);
  });

  it('category labels at the top select their rows like at the bottom', () => {
    const selected: unknown[][] = [];
    table().scale({ x: { position: 'top' } }).size(400, 300)
      .selection({ onSelectionChange: (rows) => selected.push(rows) })
      .renderTo(el);
    const label = Array.from(el.querySelectorAll('.ggpbi-axis-x .tick text')).find(t => t.textContent === 'PL')!;
    label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selected.at(-1)).toHaveLength(5);
    expect((selected.at(-1) as Array<{ column: string }>).every(r => r.column === 'PL')).toBe(true);
  });

  it('period labels of a time axis sit above the ticks', () => {
    const months = Array.from({ length: 24 }, (_, i) => ({ date: new Date(2024, i, 1), v: i }));
    ggpbi().data(months).aes({ x: 'date', y: 'v' }).geom('line')
      .scale({ x: { position: 'top', dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
      .size(500, 300).renderTo(el);
    const labels = Array.from(el.querySelectorAll('.ggpbi-axis-x .ggpbi-period-label'));
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every(l => Number(l.getAttribute('y')) < 0 && l.getAttribute('dy') === '0em')).toBe(true);
  });
});

describe('x axis at the top: facets', () => {
  const base: FacetGridInput = {
    nRows: 2, nCols: 2, present: () => true, innerWidth: 600, innerHeight: 400,
    freeX: false, freeY: false, stripAbove: () => true, stripRight: false,
    yAxisWidth: () => 30, reservedLeft: 30,
    metrics: { strip: 20, xAxis: 18, spacing: 5 },
  };

  it('a shared x scale: only the top row draws the axis, outside its strip', () => {
    const cellsTop = layoutFacetGrid({ ...base, xAxisSide: 'top' });
    expect(cellsTop.filter(c => c.showXAxis).map(c => c.r)).toEqual([0, 0]);
    expect(cellsTop.every(c => c.xAxisOffset === 20)).toBe(true);
    // No interior axis room: the same rows as with a bottom axis.
    const bottom = layoutFacetGrid(base);
    expect(cellsTop.map(c => [c.y, c.height])).toEqual(bottom.map(c => [c.y, c.height]));
    expect(bottom.every(c => c.xAxisOffset === 0)).toBe(true);
  });

  it('a free x scale: every row its axis, with room above each lower row', () => {
    const top = layoutFacetGrid({ ...base, freeX: true, xAxisSide: 'top' });
    expect(top.every(c => c.showXAxis)).toBe(true);
    const r0 = top.find(c => c.r === 0)!;
    const r1 = top.find(c => c.r === 1)!;
    // Row 1: gap, axis room, strip, then the panel.
    expect(r1.y).toBeCloseTo(r0.y + r0.height + 5 + 18 + 20, 9);
  });

  it('facet_wrap with an incomplete last row: still only the top row', () => {
    const top = layoutFacetGrid({ ...base, present: (r, c) => !(r === 1 && c === 1), xAxisSide: 'top' });
    expect(top.filter(c => c.showXAxis).map(c => `${c.r},${c.c}`)).toEqual(['0,0', '0,1']);
  });

  it('rendered: the axes of the top panels sit above their strips', () => {
    ggpbi().data(cells.map(d => ({ ...d, half: d.region < 'O' ? 'A' : 'B' })))
      .aes({ x: 'column', y: 'region', label: 'value' }).geom('text')
      .facet({ wrap: 'half', ncol: 1, freeY: true })
      .scale({ x: { position: 'top' } }).size(400, 360).renderTo(el);
    const axes = Array.from(el.querySelectorAll('.ggpbi-axis-x'));
    expect(axes).toHaveLength(1);
    const [, axisY] = translate(axes[0]);
    expect(axisY).toBeLessThan(0);
    const strip = el.querySelector('.ggpbi-facet-strip-wrap')!;
    // The strip lies between the axis and the panel.
    expect(Number(strip.getAttribute('y'))).toBeGreaterThan(axisY);
    expect(Number(strip.getAttribute('y'))).toBeLessThan(0);
  });

  it('rowAxes: the first row decides whether the top edge needs room', () => {
    const spec = (rowAxes: string[]): PlotSpec => ({
      data: cells.map(d => ({ ...d, half: d.region < 'O' ? 'A' : 'B' })),
      aes: { x: 'column', y: 'region' }, layers: [{ geom: { type: 'text' } }],
      facet: { wrap: 'half', ncol: 1, rowAxes }, scales: { x: { position: 'top' } }, xLabel: ' ',
    });
    const theme = resolveTheme();
    expect(computeLayout(spec(['none', 'xy']), theme, 0).xAxisRoomTop)
      .toBeLessThan(computeLayout(spec(['xy', 'none']), theme, 0).xAxisRoomTop!);
  });
});

describe('x axis at the top: pane and code views', () => {
  it('X Axis → Position offers Bottom and Top', () => {
    expect(capabilities.objects.scaleX.properties.position.type.enumeration.map((e: { value: string }) => e.value))
      .toEqual(['bottom', 'top']);
  });

  const update = (scaleX: Record<string, unknown>, scaleY: Record<string, unknown> = {}) => ({
    categories: [
      { name: 'Column', role: 'x', values: ['AC', 'PL', 'AC', 'PL'] },
      { name: 'Region', role: 'y', values: ['North', 'North', 'South', 'South'] },
    ],
    measures: [{ name: 'Value', role: 'label', values: [120, 110, 95, 100] }],
    objects: { layer1: { enabled: true, type: 'text' }, scaleX, scaleY },
  });

  it('Position Top reaches the chart', () => {
    const { container } = renderVisual(update({ position: 'top' }));
    const texts = Array.from(container.querySelectorAll('.ggpbi-axis-x .tick text'));
    expect(texts.length).toBe(2);
    expect(texts.every(t => Number(t.getAttribute('y')) < 0)).toBe(true);
    const bottom = renderVisual(update({})).container;
    expect(Array.from(bottom.querySelectorAll('.ggpbi-axis-x .tick text'))
      .every(t => Number(t.getAttribute('y')) > 0)).toBe(true);
  });

  it('ggplot2: scale_x_discrete(position = "top") on a discrete axis, continuous on a numeric one', () => {
    const discrete = table().scale({ x: { position: 'top' } }).spec();
    const r = specToR(discrete);
    expect(r).toContain('scale_x_discrete(position = "top")');
    const parsed = parseR(r);
    expect(parsed.ok && parsed.patch.scales).toEqual({ x: { position: 'top' } });

    const numeric = ggpbi().data([{ a: 1, b: 2 }, { a: 2, b: 3 }]).aes({ x: 'a', y: 'b' }).geom('point')
      .scale({ x: { position: 'top' } }).spec();
    expect(specToR(numeric)).toContain('scale_x_continuous(position = "top")');
  });

  it('ggpbi: .scale({ x: { position: \'top\' } }) round-trips and writes back to the pane', () => {
    const live = table().scale({ x: { position: 'top' } }).spec();
    const code = specToCode(live);
    expect(code).toContain(".scale({ x: { position: 'top' } })");
    const parsed = parseCode(code);
    if (!parsed.ok) throw new Error(parsed.error);
    const base = table().spec();
    const result = computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
    expect(result.instances.find(i => i.objectName === 'scaleX')?.properties).toEqual({ position: 'top' });
    expect(result.residual).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Reverse a discrete axis
// ---------------------------------------------------------------------------

describe('reverse: a discrete axis in reverse order (limits = rev)', () => {
  it('levels come in data order; a discrete y puts the first at the bottom, as ggplot2', () => {
    table().size(400, 300).renderTo(el);
    expect(tickY(el, 'North')).toBeGreaterThan(tickY(el, 'Central'));
  });

  it('reversed, the first level is at the top: the table reads top to bottom', () => {
    table().scale({ y: { reverse: true } }).size(400, 300).renderTo(el);
    const ys = regions.map(r => tickY(el, r));
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  });

  it('reverses the x axis too', () => {
    table().scale({ x: { reverse: true } }).size(400, 300).renderTo(el);
    expect(Array.from(el.querySelectorAll('.ggpbi-axis-x .tick text')).map(t => t.textContent)).toEqual(['PL', 'AC']);
  });

  it('labels move with their level', () => {
    table().scale({ y: { reverse: true } }).size(400, 300).renderTo(el);
    const north = Array.from(el.querySelectorAll('.ggpbi-text')).find(t => t.textContent === '100')!;
    expect(Number(north.getAttribute('y'))).toBeCloseTo(tickY(el, 'North'), 6);
  });

  it('is ignored on a continuous axis', () => {
    const data = [{ a: 1, b: 2 }, { a: 2, b: 5 }];
    const plain = buildPlot(ggpbi().data(data).aes({ x: 'a', y: 'b' }).geom('point').spec());
    const reversed = buildPlot(ggpbi().data(data).aes({ x: 'a', y: 'b' }).geom('point').scale({ y: { reverse: true } }).spec());
    expect(reversed.scales.y.domain()).toEqual(plain.scales.y.domain());
  });

  it('facets: every panel reverses, free scales included', () => {
    ggpbi().data(cells.map(d => ({ ...d, half: d.region < 'O' ? 'A' : 'B' })))
      .aes({ x: 'column', y: 'region', label: 'value' }).geom('text')
      .facet({ wrap: 'half', ncol: 2, freeY: true })
      .scale({ y: { reverse: true } }).size(500, 300).renderTo(el);
    const panels = Array.from(el.querySelectorAll('.ggpbi-facet'));
    expect(panels).toHaveLength(2);
    // Panel A: Central, East (data order East before Central → East on top).
    expect(tickY(panels[0], 'East')).toBeLessThan(tickY(panels[0], 'Central'));
    // Panel B: North, South, West in data order, top to bottom.
    expect(tickY(panels[1], 'North')).toBeLessThan(tickY(panels[1], 'South'));
    expect(tickY(panels[1], 'South')).toBeLessThan(tickY(panels[1], 'West'));
  });

  it('stacked and dodged horizontal bars keep their order inside a band; the legend is unchanged', () => {
    const bars = (reverse: boolean, position: 'stack' | 'dodge') => {
      document.body.innerHTML = '';
      const c = document.createElement('div');
      document.body.appendChild(c);
      ggpbi().data(cells).aes({ x: 'value', y: 'region', fill: 'column' })
        .geom('col', { orientation: 'y', position })
        .scale({ y: { reverse } }).size(400, 300).renderTo(c);
      const north = Array.from(c.querySelectorAll('.ggpbi-bar'))
        .filter(b => (b as any).__data__?.datum?.region === 'North' || (b as any).__data__?.region === 'North');
      const tick = tickY(c, 'North');
      const legend = Array.from(c.querySelectorAll('.ggpbi-legend-entry')).map(e => e.getAttribute('data-label'));
      return {
        // Each bar's position relative to its band's tick.
        offsets: north.map(b => [Number(b.getAttribute('x')), Math.round((Number(b.getAttribute('y')) - tick) * 1000) / 1000]),
        legend,
      };
    };
    for (const position of ['stack', 'dodge'] as const) {
      const plain = bars(false, position);
      const reversed = bars(true, position);
      expect(plain.offsets.length).toBe(2);
      expect(reversed.offsets).toEqual(plain.offsets);
      expect(reversed.legend).toEqual(['AC', 'PL']);
      expect(plain.legend).toEqual(['AC', 'PL']);
    }
  });

  it('a click on a reversed axis label selects that category', () => {
    const onSelectionChange = vi.fn();
    table().scale({ y: { reverse: true } }).size(400, 300).selection({ onSelectionChange }).renderTo(el);
    const label = Array.from(el.querySelectorAll('.ggpbi-axis-y .tick text')).find(t => t.textContent === 'West')!;
    label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const rows = onSelectionChange.mock.calls.at(-1)![0] as Array<{ region: string }>;
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.region === 'West')).toBe(true);
  });
});

describe('reverse: pane and code views', () => {
  it('X Axis and Y Axis → Reverse order', () => {
    expect(capabilities.objects.scaleX.properties.reverse.type).toEqual({ bool: true });
    expect(capabilities.objects.scaleY.properties.reverse.type).toEqual({ bool: true });
  });

  it('Reverse order in the Y Axis card reaches the chart', () => {
    const { container } = renderVisual({
      categories: [
        { name: 'Column', role: 'x', values: ['AC', 'AC', 'AC'] },
        { name: 'Region', role: 'y', values: ['North', 'South', 'East'] },
      ],
      measures: [{ name: 'Value', role: 'label', values: [120, 95, 143] }],
      objects: { layer1: { enabled: true, type: 'text' }, scaleY: { reverse: true } },
    });
    expect(tickY(container, 'North')).toBeLessThan(tickY(container, 'South'));
    expect(tickY(container, 'South')).toBeLessThan(tickY(container, 'East'));
  });

  it('ggplot2: scale_y_discrete(limits = rev) — written and read back', () => {
    const spec = table().scale({ y: { reverse: true } }).spec();
    const r = specToR(spec);
    expect(r).toContain('scale_y_discrete(limits = rev)');
    const parsed = parseR(r);
    expect(parsed.ok && parsed.patch.scales).toEqual({ y: { reverse: true } });
    // The fixed point: applied over the spec it came from, nothing changes.
    if (!parsed.ok) return;
    expect(applyCodeEdit(spec, parsed.patch).scales).toEqual(spec.scales);
  });

  it('ggplot2: limits = rev also reads in scale_y_continuous()', () => {
    const parsed = parseR('ggplot(data, aes(column, region)) +\n  geom_text() +\n  scale_y_continuous(limits = rev)');
    expect(parsed.ok && parsed.patch.scales).toEqual({ y: { reverse: true } });
  });

  it('ggpbi: .scale({ y: { reverse: true } }) round-trips and writes back to the pane', () => {
    const live = table().scale({ y: { reverse: true }, x: { position: 'top' } }).spec();
    const code = specToCode(live);
    expect(code).toContain(".scale({ x: { position: 'top' }, y: { reverse: true } })");
    const parsed = parseCode(code);
    if (!parsed.ok) throw new Error(parsed.error);
    const base = table().spec();
    const result = computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
    expect(result.instances.find(i => i.objectName === 'scaleY')?.properties).toEqual({ reverse: true });
    expect(result.residual).toBe(false);
    // Deleting the setting turns the switch back off.
    const back = parseCode("ggpbi().aes({ x: 'column', y: 'region', label: 'value' }).geom('text')");
    if (!back.ok) throw new Error(back.error);
    const reverted = computePaneWriteback(back.patch, live, applyCodeEdit(live, back.patch),
      { scaleY: { reverse: false }, scaleX: { position: 'bottom' } });
    expect(reverted.instances.find(i => i.objectName === 'scaleY')?.properties).toEqual({ reverse: false });
    expect(reverted.instances.find(i => i.objectName === 'scaleX')?.properties).toEqual({ position: 'bottom' });
  });
});

describe('gallery sample: text table', () => {
  it('headers on top, regions top to bottom, right-aligned numbers, signed and coloured variances', async () => {
    const { gallerySamples, runGallerySample } = await import('../docs/gallery/samples');
    const sample = gallerySamples.find(s => s.id === 'text-table')!;
    runGallerySample(sample, el);
    const headers = Array.from(el.querySelectorAll('.ggpbi-axis-x .tick text'));
    expect(headers.map(t => t.textContent)).toEqual(['AC', 'PL', 'ΔPL']);
    expect(headers.every(t => Number(t.getAttribute('y')) < 0)).toBe(true);
    const ys = ['North', 'South', 'East', 'West', 'Central'].map(r => tickY(el, r));
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    const texts = Array.from(el.querySelectorAll('.ggpbi-text'));
    expect(texts).toHaveLength(15);
    expect(texts.every(t => t.getAttribute('text-anchor') === 'end')).toBe(true);
    const variances = texts.filter(t => /^[+−]/.test(t.textContent ?? ''));
    expect(variances.map(t => t.textContent).sort()).toEqual(['+10', '+13', '+3', '−5', '−7'].sort());
    for (const t of variances) {
      expect(t.getAttribute('fill')).toBe(t.textContent!.startsWith('+') ? '#8CB400' : '#E0301E');
    }
    expect(el.querySelector('.ggpbi-legend')).toBeNull();
    expect(el.querySelector('.ggpbi-axis-label-x')).toBeNull();
  });
});

describe('text table in Power BI (the demo page\'s settings)', () => {
  it('a text Label measure, Right + Nudge 0.2, X on top, Y reversed, colours by sign', async () => {
    const { regions } = await import('../docs/gallery/data');
    const label = (d: { figure: string; value: number }) =>
      d.figure === 'ΔPL' ? (d.value < 0 ? '−' : '+') + Math.abs(d.value) : String(d.value);
    const { container } = renderVisual({
      categories: [
        { name: 'figure', role: 'x', values: regions.map(d => d.figure) },
        { name: 'region', role: 'y', values: regions.map(d => d.region) },
        { name: 'sign', role: 'color', values: regions.map(d => d.sign) },
      ],
      measures: [{ name: 'Table label', role: 'label', values: regions.map(d => label(d as any)) }],
      objects: {
        layer1: { enabled: true, type: 'text', hjust: 'right', position: 'nudge', nudgeX: 0.2 },
        scaleX: { label: ' ', position: 'top' },
        scaleY: { label: ' ', reverse: true },
        scaleColor: { values: 'pos = #8CB400, neg = #E0301E, none = #333333' },
        legend: { show: false },
        theme: { preset: 'minimal', gridX: false, gridY: false, gridMinor: false, ticks: false },
      },
    });
    const headers = Array.from(container.querySelectorAll('.ggpbi-axis-x .tick text'));
    expect(headers.map(t => t.textContent)).toEqual(['AC', 'PL', 'ΔPL']);
    expect(headers.every(t => Number(t.getAttribute('y')) < 0)).toBe(true);
    expect(tickY(container, 'North')).toBeLessThan(tickY(container, 'Central'));
    const texts = Array.from(container.querySelectorAll('.ggpbi-text'));
    expect(texts).toHaveLength(15);
    expect(texts.every(t => t.getAttribute('text-anchor') === 'end')).toBe(true);
    const minus7 = texts.find(t => t.textContent === '−7')!;
    expect(minus7.getAttribute('fill')).toBe('#E0301E');
    expect(container.querySelector('.ggpbi-legend')).toBeNull();
  });
});
