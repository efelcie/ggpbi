/**
 * Legend layout and labels from the data — ggplot2's guide_legend():
 *
 *   guides(colour = guide_legend(nrow = 2, byrow = FALSE, reverse = TRUE))
 *
 * - nrow / ncol: the keys in a grid (a top or bottom legend is one row by
 *   default, a left, right or inside legend one column). ggplot2 fills
 *   the grid column by column (byrow = FALSE) unless byrow = TRUE.
 * - reverse: the keys in reverse order — the layer drawn last (on top)
 *   listed first.
 * - A layer's legendLabel may name a field, '{Share}': the label then
 *   comes from the data and follows the filters.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { buildPlot } from '../src/pipeline';
import { renderWithState } from '../src/render';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { GgpbiFormattingSettings } from '../src/formatting-settings';
import { resolveLegendGrid } from '../src/legend';
import type { PlotSpec, GeomConfig } from '../src/types';

// Invented monthly figures: actual, prior year, plan, forecast, and a
// text field that names the plan's basis (the same on every row).
const rows = [
  { month: 1, ac: 120, py: 100, pl: 90, fc: 118, basis: 'Plan 7%', blank: null },
  { month: 2, ac: 130, py: 105, pl: 90, fc: 127, basis: 'Plan 7%', blank: null },
  { month: 3, ac: 125, py: 110, pl: 95, fc: 131, basis: 'Plan 7%', blank: null },
];

const line = (y: string, opts: Partial<GeomConfig>) =>
  ({ geom: { type: 'line', ...opts } as GeomConfig, aes: { y } });

/** Four labelled lines; the main one (Actual) drawn last, on top. */
const fourLines = (extra: Partial<PlotSpec> = {}): PlotSpec => ({
  data: rows,
  aes: { x: 'month', y: 'ac' },
  layers: [
    line('py', { color: '#A19F9D', legendLabel: 'Prior' }),
    line('pl', { color: '#5B8DB8', linetype: 'dashed', legendLabel: 'Plan' }),
    line('fc', { color: '#E66C37', legendLabel: 'Forecast' }),
    line('ac', { color: '#404040', legendLabel: 'Actual' }),
  ],
  width: 400,
  height: 300,
  ...extra,
});

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const draw = (spec: PlotSpec) => renderWithState(el, spec).svg;

/** Each drawn entry's label and the position of its label text. */
const drawn = () => [...el.querySelectorAll('.ggpbi-legend-entry')].map(e => {
  const t = e.querySelector('text')!;
  return { label: e.getAttribute('data-label'), x: Number(t.getAttribute('x')), y: Number(t.getAttribute('y')) };
});

/** Distinct values, ascending. */
const levels = (vs: number[]) => [...new Set(vs.map(v => Math.round(v * 100) / 100))].sort((a, b) => a - b);

describe('guide_legend(nrow =, ncol =): the grid', () => {
  it('ggplot2 defaults: a row for top/bottom, a column for the sides', () => {
    expect(resolveLegendGrid(4, 'horizontal', {})).toEqual({ nrow: 1, ncol: 4, byrow: false });
    expect(resolveLegendGrid(4, 'vertical', {})).toEqual({ nrow: 4, ncol: 1, byrow: false });
  });

  it('nrow alone sets the columns, ncol alone the rows', () => {
    expect(resolveLegendGrid(4, 'horizontal', { nrow: 2 })).toMatchObject({ nrow: 2, ncol: 2 });
    expect(resolveLegendGrid(5, 'horizontal', { nrow: 2 })).toMatchObject({ nrow: 2, ncol: 3 });
    expect(resolveLegendGrid(4, 'vertical', { ncol: 2 })).toMatchObject({ nrow: 2, ncol: 2 });
    // More rows than keys: no empty rows.
    expect(resolveLegendGrid(2, 'horizontal', { nrow: 4 })).toMatchObject({ nrow: 2, ncol: 1 });
    // Too small a grid grows rows rather than losing keys.
    expect(resolveLegendGrid(5, 'horizontal', { nrow: 1, ncol: 2 })).toMatchObject({ nrow: 3, ncol: 2 });
  });

  it('bottom, nrow = 2: column by column by default (byrow = FALSE)', () => {
    draw(fourLines({ legendPosition: 'bottom', legendNrow: 2 }));
    const e = drawn();
    expect(e.map(d => d.label)).toEqual(['Prior', 'Plan', 'Forecast', 'Actual']);
    expect(levels(e.map(d => d.y))).toHaveLength(2);
    expect(levels(e.map(d => d.x))).toHaveLength(2);
    // Prior over Plan in the first column, Forecast over Actual in the second.
    expect(e[0].x).toBe(e[1].x);
    expect(e[0].y).toBeLessThan(e[1].y);
    expect(e[2].x).toBeGreaterThan(e[0].x);
    expect(e[2].y).toBe(e[0].y);
  });

  it('byrow = TRUE fills row by row', () => {
    draw(fourLines({ legendPosition: 'bottom', legendNrow: 2, legendByrow: true }));
    const e = drawn();
    // Prior and Plan side by side in the first row.
    expect(e[0].y).toBe(e[1].y);
    expect(e[1].x).toBeGreaterThan(e[0].x);
    expect(e[2].y).toBeGreaterThan(e[0].y);
    expect(e[2].x).toBe(e[0].x);
  });

  it('columns line up: the second column starts after the widest label of the first', () => {
    draw(fourLines({ legendPosition: 'bottom', legendNrow: 2 }));
    const e = drawn();
    const oneRow = (() => {
      document.body.innerHTML = '';
      el = document.createElement('div');
      document.body.appendChild(el);
      draw(fourLines({ legendPosition: 'bottom' }));
      return drawn();
    })();
    // Two columns are narrower than one row of four.
    expect(e[2].x).toBeLessThan(oneRow[2].x);
    expect(e[2].x).toBe(e[3].x);
  });

  it('a column legend with ncol = 2: two columns of two', () => {
    draw(fourLines({ legendNcol: 2 }));
    const e = drawn();
    expect(levels(e.map(d => d.x))).toHaveLength(2);
    expect(levels(e.map(d => d.y))).toHaveLength(2);
  });

  it('the inside legend box fits its grid', () => {
    draw(fourLines({ legendPosition: 'inside', legendJustification: 'top left', legendNcol: 2 }));
    const bg = el.querySelector('.ggpbi-legend-background')!;
    const e = drawn();
    const width = Number(bg.getAttribute('width'));
    const height = Number(bg.getAttribute('height'));
    // Two rows of keys: the box is lower than a column of four would be.
    document.body.innerHTML = '';
    el = document.createElement('div');
    document.body.appendChild(el);
    draw(fourLines({ legendPosition: 'inside', legendJustification: 'top left' }));
    const single = el.querySelector('.ggpbi-legend-background')!;
    expect(height).toBeLessThan(Number(single.getAttribute('height')));
    expect(width).toBeGreaterThan(Number(single.getAttribute('width')));
    expect(e).toHaveLength(4);
  });
});

describe('room for the extra rows', () => {
  it('a two-row bottom legend takes more room below the panel', () => {
    const one = buildPlot(fourLines({ legendPosition: 'bottom' })).layout;
    const two = buildPlot(fourLines({ legendPosition: 'bottom', legendNrow: 2 })).layout;
    expect(two.legendRoom!.bottom).toBeGreaterThan(one.legendRoom!.bottom);
    expect(two.innerHeight).toBeLessThan(one.innerHeight);
    const top = buildPlot(fourLines({ legendPosition: 'top', legendNrow: 2 })).layout;
    expect(top.legendRoom!.top).toBe(two.legendRoom!.bottom);
  });

  it('a two-column side legend takes more width', () => {
    const one = buildPlot(fourLines()).layout;
    const two = buildPlot(fourLines({ legendNcol: 2 })).layout;
    expect(two.legendRoom!.right).toBeGreaterThan(one.legendRoom!.right);
  });

  it('phone chart: two stacked facet panels, legend in two rows under the bar panel, nothing clipped', () => {
    const data = rows.flatMap(r => [
      { ...r, panel: 'a' },
      { ...r, panel: 'b' },
    ]);
    const spec: PlotSpec = {
      ...fourLines({ data, width: 240, height: 220 }),
      facet: { wrap: 'panel', ncol: 1, heights: [3, 1] },
      legendPosition: 'bottom',
      legendNrow: 2,
      legendReverse: true,
    };
    const svg = draw(spec);
    const legend = el.querySelector('.ggpbi-legend')!;
    const built = buildPlot(spec);
    const { margin, innerHeight, height } = built.layout;
    const m = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(legend.getAttribute('transform')!)!;
    const top = margin.top + Number(m[2]);
    const fontSize = built.theme.legendTextSize;
    const lastRowBaseline = Math.max(...drawn().map(d => d.y));
    // Below the panels, and its last row inside the visual.
    expect(top).toBeGreaterThanOrEqual(margin.top + innerHeight);
    expect(top + lastRowBaseline + fontSize * 0.3).toBeLessThanOrEqual(height);
    expect(Number(svg.getAttribute('height'))).toBe(220);
    // Left-aligned with the panel, the main line first.
    expect(Number(m[1])).toBe(0);
    expect(drawn().map(d => d.label)).toEqual(['Actual', 'Forecast', 'Plan', 'Prior']);
  });
});

describe('guide_legend(reverse = TRUE)', () => {
  it('lists the layer drawn last first', () => {
    const { legend } = buildPlot(fourLines({ legendReverse: true }));
    expect(legend.entries.map(e => e.label)).toEqual(['Actual', 'Forecast', 'Plan', 'Prior']);
    // Keys keep their own look.
    expect(legend.entries[2].linetype).toBe('dashed');
  });

  it('reverses a Color field legend too', () => {
    const data = rows.map((r, i) => ({ ...r, g: ['a', 'b', 'c'][i] }));
    const { legend } = buildPlot({ data, aes: { x: 'month', y: 'ac', color: 'g' }, layers: [{ geom: { type: 'point' } }], legendReverse: true });
    expect(legend.entries.map(e => e.label)).toEqual(['c', 'b', 'a']);
  });
});

describe('a legend label from the data', () => {
  it('{field} takes the field\'s value', () => {
    const spec = fourLines();
    spec.layers[1].geom.legendLabel = '{basis}';
    expect(buildPlot(spec).legend.entries.map(e => e.label)).toEqual(['Prior', 'Plan 7%', 'Forecast', 'Actual']);
  });

  it('text around the placeholder stays; a number takes a d3 format', () => {
    const data = rows.map(r => ({ ...r, share: 0.0712 }));
    const spec = fourLines({ data });
    spec.layers[1].geom.legendLabel = 'Plan ({share:.0%} of sales)';
    expect(buildPlot(spec).legend.entries[1].label).toBe('Plan (7% of sales)');
  });

  it('the first value on the layer\'s own rows, else any row', () => {
    const data = [
      { month: 1, ac: 120, pl: null, basis: 'all months' },
      { month: 2, ac: 130, pl: 90, basis: 'with plan' },
      { month: 3, ac: 125, pl: 95, basis: 'with plan' },
    ];
    const spec: PlotSpec = {
      data,
      aes: { x: 'month', y: 'ac' },
      layers: [
        line('pl', { legendLabel: '{basis}' }),
        line('ac', { legendLabel: 'Actual {note}' }),
      ],
    };
    // The plan layer has no row for month 1.
    expect(buildPlot(spec).legend.entries[0].label).toBe('with plan');
    // A text that is blank where the layer has data: another row's value.
    const sparse = data.map((d, i) => ({ ...d, basis: i === 0 ? 'only here' : null }));
    expect(buildPlot({ ...spec, data: sparse }).legend.entries[0].label).toBe('only here');
  });

  it('a blank label is no key — like a layer without data', () => {
    const spec = fourLines();
    spec.layers[1].geom.legendLabel = '{blank}';
    expect(buildPlot(spec).legend.entries.map(e => e.label)).toEqual(['Prior', 'Forecast', 'Actual']);
    // Any blank placeholder blanks the label: no "Plan ( of sales)".
    spec.layers[1].geom.legendLabel = 'Plan ({blank} of sales)';
    expect(buildPlot(spec).legend.entries.map(e => e.label)).toEqual(['Prior', 'Forecast', 'Actual']);
  });

  it('a name that is no field stays as typed, so a typo shows', () => {
    const spec = fourLines();
    spec.layers[1].geom.legendLabel = '{basi}';
    expect(buildPlot(spec).legend.entries[1].label).toBe('{basi}');
  });

  it('names the field by its display name when the data key differs (Power BI)', () => {
    const data = rows.map(r => ({ ...r, tooltip1: r.basis }));
    const spec = fourLines({ data, dataFieldNames: { tooltip1: 'Plan basis' } });
    spec.layers[1].geom.legendLabel = '{Plan basis}';
    expect(buildPlot(spec).legend.entries[1].label).toBe('Plan 7%');
  });

  it('two layers resolving to the same text share one key', () => {
    const spec = fourLines();
    spec.layers[1].geom.legendLabel = '{basis}';
    spec.layers[2].geom.legendLabel = 'Plan 7%';
    expect(buildPlot(spec).legend.entries.map(e => e.label)).toEqual(['Prior', 'Plan 7%', 'Actual']);
  });
});

describe('code views', () => {
  const settings = { legendPosition: 'bottom' as const, legendNrow: 2, legendReverse: true };

  it('ggplot2: guides(colour = guide_legend(nrow = 2, reverse = TRUE))', () => {
    const r = specToR(fourLines(settings));
    expect(r).toContain('guides(colour = guide_legend(nrow = 2, reverse = TRUE))');
    expect(r).toContain('theme(legend.position = "bottom")');
  });

  it('ggplot2 code reads back', () => {
    const parsed = parseR(specToR(fourLines({ ...settings, legendByrow: true, legendNcol: 2 })));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(fourLines(), parsed.patch);
    expect(merged).toMatchObject({ legendPosition: 'bottom', legendNrow: 2, legendNcol: 2, legendByrow: true, legendReverse: true });
  });

  it('ggplot2: guides(fill = …) and color = … read the same; other guides are refused', () => {
    const base = 'ggplot(data, aes(month, ac)) +\n  geom_line() +\n  ';
    for (const g of ['guides(fill = guide_legend(ncol = 3))', 'guides(color = guide_legend(ncol = 3))']) {
      const p = parseR(base + g);
      expect(p.ok).toBe(true);
      if (p.ok) expect(applyCodeEdit(fourLines(), p.patch).legendNcol).toBe(3);
    }
    expect(parseR(base + 'guides(colour = guide_colourbar())').ok).toBe(false);
    expect(parseR(base + 'guides(colour = guide_legend(title.position = "top"))').ok).toBe(false);
  });

  it('a label from the data stays the template in both views', () => {
    const spec = fourLines();
    spec.layers[1].geom.legendLabel = '{basis}';
    expect(specToR(spec)).toContain('geom_line(aes(colour = "{basis}"), linetype = "dashed")');
    expect(specToCode(spec)).toContain("legendLabel: '{basis}'");
  });

  it('ggpbi: .legend({ position, nrow, reverse }) round-trips', () => {
    const code = specToCode(fourLines(settings));
    expect(code).toContain(".legend({ position: 'bottom', nrow: 2, reverse: true })");
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(applyCodeEdit(fourLines(), parsed.patch)).toMatchObject(settings);
  });

  it('right-hand legend with only reverse: no theme(), just guides()', () => {
    const r = specToR(fourLines({ legendReverse: true }));
    expect(r).toContain('guides(colour = guide_legend(reverse = TRUE))');
    expect(r).not.toContain('legend.position');
    expect(specToCode(fourLines({ legendReverse: true }))).toContain('.legend({ reverse: true })');
  });

  it('a code edit writes nrow, byrow and reverse to the Legend card', () => {
    const live = fourLines();
    const parsed = parseR(specToR(fourLines({ ...settings, legendByrow: true })));
    if (!parsed.ok) throw new Error(parsed.error);
    const merged = applyCodeEdit(live, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'legend')?.properties).toMatchObject({
      position: 'bottom', nrow: 2, byrow: true, reverse: true,
    });
  });
});

describe('Format Pane: Legend → Rows, Columns, Fill by row, Reverse', () => {
  it('the card has the slices, capabilities.json the properties', () => {
    const caps = JSON.parse(readFileSync(resolve(__dirname, '..', 'capabilities.json'), 'utf-8'));
    const props = caps.objects.legend.properties;
    expect(props.nrow.type).toEqual({ numeric: true });
    expect(props.ncol.type).toEqual({ numeric: true });
    expect(props.byrow.type).toEqual({ bool: true });
    expect(props.reverse.type).toEqual({ bool: true });
    const card = new GgpbiFormattingSettings().legend;
    expect([card.nrow.name, card.ncol.name, card.byrow.name, card.reverse.name]).toEqual(['nrow', 'ncol', 'byrow', 'reverse']);
  });

  const host = async (objects: Record<string, Record<string, unknown>>, measures: Array<{ name: string; role?: string; values: unknown[] }> = []) => {
    const { renderVisual, solid } = await import('./helpers/pbi-host');
    return renderVisual({
      width: 400, height: 300,
      categories: [{ name: 'month', role: 'x', values: rows.map(r => r.month) }],
      measures: [
        { name: 'PY', values: rows.map(r => r.py) },
        { name: 'PL', values: rows.map(r => r.pl) },
        { name: 'FC', values: rows.map(r => r.fc) },
        { name: 'AC', values: rows.map(r => r.ac) },
        ...measures,
      ],
      objects: {
        layer1: { enabled: true, type: 'line', fill: solid('#A19F9D'), legendLabel: 'Prior' },
        layer2: { enabled: true, type: 'line', fill: solid('#5B8DB8'), lineStyle: 'dashed', legendLabel: 'Plan' },
        layer3: { enabled: true, type: 'line', fill: solid('#E66C37'), legendLabel: 'Forecast' },
        layer4: { enabled: true, type: 'line', fill: solid('#404040'), legendLabel: 'Actual' },
        ...objects,
      },
    }).container;
  };

  const entriesIn = (c: HTMLElement) => [...c.querySelectorAll('.ggpbi-legend-entry')].map(e => {
    const t = e.querySelector('text')!;
    return { label: e.getAttribute('data-label'), y: Number(t.getAttribute('y')) };
  });

  it('bottom, two rows, reversed', async () => {
    const c = await host({ legend: { position: 'bottom', nrow: 2, reverse: true } });
    const e = entriesIn(c);
    expect(e.map(d => d.label)).toEqual(['Actual', 'Forecast', 'Plan', 'Prior']);
    expect(levels(e.map(d => d.y))).toHaveLength(2);
  });

  it('0 rows / 0 columns is automatic: one row at the bottom', async () => {
    const c = await host({ legend: { position: 'bottom', nrow: 0, ncol: 0 } });
    expect(levels(entriesIn(c).map(d => d.y))).toHaveLength(1);
  });

  it('a text measure in Tooltips names a layer: {display name}', async () => {
    const c = await host(
      { layer2: { enabled: true, type: 'line', legendLabel: '{Plan basis}' } },
      [{ name: 'Plan basis', role: 'tooltip', values: rows.map(r => r.basis) }],
    );
    expect(entriesIn(c).map(d => d.label)).toEqual(['Prior', 'Plan 7%', 'Forecast', 'Actual']);
  });

  it('the text measure blank under the filter: no key for that layer', async () => {
    const c = await host(
      { layer2: { enabled: true, type: 'line', legendLabel: '{Plan basis}' } },
      [{ name: 'Plan basis', role: 'tooltip', values: rows.map(() => null) }],
    );
    expect(entriesIn(c).map(d => d.label)).toEqual(['Prior', 'Forecast', 'Actual']);
  });
});
