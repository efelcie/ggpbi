/**
 * A legend from the layers themselves — ggplot2's constant mapped to
 * colour, one per layer:
 *
 *   geom_line(aes(y = ac, colour = "Actual")) +
 *   geom_line(aes(y = pl, colour = "Plan"), linetype = "dashed") +
 *   scale_colour_manual(values = c(Actual = "#416B84", Plan = "#5B8DB8"))
 *
 * Each layer draws its own measure in its own colour; `legendLabel` names
 * it in the legend.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ggpbi } from '../src/index';
import { buildPlot } from '../src/pipeline';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { GgpbiFormattingSettings } from '../src/formatting-settings';
import type { PlotSpec, GeomConfig } from '../src/types';

// Invented monthly figures: actual, prior year and plan.
const rows = [
  { month: 1, ac: 120, py: 100, pl: 90, empty: null },
  { month: 2, ac: 130, py: 105, pl: 90, empty: null },
  { month: 3, ac: 125, py: 110, pl: 95, empty: null },
];

const line = (y: string, opts: Partial<GeomConfig>) =>
  ({ geom: { type: 'line', ...opts } as GeomConfig, aes: { y } });

/** The three-line chart of the ggplot2 example. */
const threeLines = (extra: Partial<PlotSpec> = {}): PlotSpec => ({
  data: rows,
  aes: { x: 'month', y: 'ac' },
  layers: [
    line('ac', { color: '#416B84', legendLabel: 'Actual' }),
    line('py', { color: '#A19F9D', legendLabel: 'Prior' }),
    line('pl', { color: '#5B8DB8', linetype: 'dashed', legendLabel: 'Plan' }),
  ],
  width: 600,
  height: 400,
  ...extra,
});

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const render = (spec: PlotSpec) => {
  const b = ggpbi().data(spec.data!).aes(spec.aes).size(600, 400);
  for (const layer of spec.layers) b.layer(layer);
  if (spec.legendPosition) {
    b.legend({
      position: spec.legendPosition,
      ...(spec.legendJustification !== undefined && { justification: spec.legendJustification }),
      ...(spec.legendPositionInside && { positionInside: spec.legendPositionInside }),
    });
  }
  return b.renderTo(el);
};

const labels = () => [...el.querySelectorAll('.ggpbi-legend-entry')].map(e => e.getAttribute('data-label'));

describe('legend entries from layer labels', () => {
  it('one entry per labelled layer, in layer order, in the layer colour', () => {
    const { legend } = buildPlot(threeLines());
    expect(legend.aes).toBe('layer');
    expect(legend.title).toBe('');
    expect(legend.entries.map(e => [e.label, e.color])).toEqual([
      ['Actual', '#416B84'], ['Prior', '#A19F9D'], ['Plan', '#5B8DB8'],
    ]);
    expect(legend.width).toBeGreaterThan(0);
  });

  it('line keys for lines, dashed for a dashed layer', () => {
    const { legend } = buildPlot(threeLines());
    expect(legend.entries.map(e => e.shape)).toEqual(['line', 'line', 'line']);
    expect(legend.entries.map(e => e.linetype)).toEqual([undefined, undefined, 'dashed']);
  });

  it('the key follows the geom: bar → square, point → circle', () => {
    const { legend } = buildPlot({
      ...threeLines(),
      layers: [
        { geom: { type: 'bar', color: '#404040', legendLabel: 'Actual' }, aes: { y: 'ac' } },
        { geom: { type: 'point', color: '#E66C37', legendLabel: 'Plan' }, aes: { y: 'py' } },
      ],
    });
    expect(legend.entries.map(e => [e.label, e.shape])).toEqual([['Actual', 'square'], ['Plan', 'circle']]);
  });

  it('the same label on two layers is one entry (ggplot2 merges them)', () => {
    const spec = threeLines();
    spec.layers[1].geom.legendLabel = 'Actual';
    const { legend } = buildPlot(spec);
    expect(legend.entries.map(e => e.label)).toEqual(['Actual', 'Plan']);
    expect(legend.entries[0].color).toBe('#416B84');
  });

  it('a layer without a label has no entry; no labels at all, no legend', () => {
    const spec = threeLines();
    delete spec.layers[1].geom.legendLabel;
    expect(buildPlot(spec).legend.entries.map(e => e.label)).toEqual(['Actual', 'Plan']);
    for (const l of spec.layers) delete l.geom.legendLabel;
    const none = buildPlot(spec).legend;
    expect(none.entries).toEqual([]);
    expect(none.width).toBe(0);
  });

  it('a layer without data has no entry — no key for a line that is not there', () => {
    const spec = threeLines();
    spec.layers.push(line('empty', { color: '#C62828', legendLabel: 'Forecast' }));
    expect(buildPlot(spec).legend.entries.map(e => e.label)).toEqual(['Actual', 'Prior', 'Plan']);
  });

  it('a Color field keeps its own legend — layer labels do not mix in', () => {
    const data = rows.map((r, i) => ({ ...r, g: i % 2 ? 'odd' : 'even' }));
    const { legend } = buildPlot(threeLines({ data, aes: { x: 'month', y: 'ac', color: 'g' } }));
    expect(legend.aes).toBe('color');
    expect(legend.entries.map(e => e.label).sort()).toEqual(['even', 'odd']);
  });

  it('showLegend: false hides it', () => {
    expect(buildPlot(threeLines({ showLegend: false })).legend.entries).toEqual([]);
  });
});

describe('drawing the layer legend', () => {
  it('draws the keys without a title, the dashed one dashed', () => {
    render(threeLines());
    const legend = el.querySelector('.ggpbi-legend')!;
    expect(legend.getAttribute('data-aes')).toBe('layer');
    expect(labels()).toEqual(['Actual', 'Prior', 'Plan']);
    expect(legend.querySelector('.ggpbi-legend-title')).toBeNull();
    const keys = [...legend.querySelectorAll('.ggpbi-legend-entry line')];
    expect(keys.map(k => k.getAttribute('stroke'))).toEqual(['#416B84', '#A19F9D', '#5B8DB8']);
    expect(keys[0].getAttribute('stroke-dasharray')).toBeNull();
    expect(keys[2].getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('works inside the panel, in the named corner', () => {
    render(threeLines({ legendPosition: 'inside', legendJustification: 'top left' }));
    expect(el.querySelector('.ggpbi-legend-background')).not.toBeNull();
    expect(labels()).toEqual(['Actual', 'Prior', 'Plan']);
  });

  it('works in a row below the panel', () => {
    render(threeLines({ legendPosition: 'bottom' }));
    expect(el.querySelector('.ggpbi-legend')!.getAttribute('data-direction')).toBe('horizontal');
    expect(labels()).toEqual(['Actual', 'Prior', 'Plan']);
  });

  it('a click on an entry selects nothing and does not throw', () => {
    render(threeLines());
    const entry = el.querySelector('.ggpbi-legend-entry')!;
    expect(() => entry.dispatchEvent(new MouseEvent('click', { bubbles: true }))).not.toThrow();
    // Not wired for click-to-select: no field value stands behind it.
    expect(entry.getAttribute('style') ?? '').not.toContain('cursor: pointer');
  });
});

describe('code views', () => {
  it('ggplot2: aes(colour = "…") per layer and the colours in scale_colour_manual()', () => {
    const r = specToR(threeLines());
    expect(r).toContain('geom_line(aes(colour = "Actual"))');
    expect(r).toContain('geom_line(aes(colour = "Plan"), linetype = "dashed")');
    // ggplot2 sorts constant levels; breaks = keeps the layer order.
    expect(r).toContain('scale_colour_manual(values = c(Actual = "#416B84", Prior = "#A19F9D", Plan = "#5B8DB8"), breaks = c("Actual", "Prior", "Plan"))');
  });

  it('ggplot2 code reads back: labels and colours land on their layers', () => {
    const parsed = parseR(specToR(threeLines()));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.layers.map(l => [l.opts.legendLabel, l.opts.color, l.opts.linetype])).toEqual([
      ['Actual', '#416B84', undefined], ['Prior', '#A19F9D', undefined], ['Plan', '#5B8DB8', 'dashed'],
    ]);
    // The manual scale was the layer colours — nothing left over.
    expect(parsed.patch.scales?.color).toBeUndefined();
    const merged = applyCodeEdit(threeLines(), parsed.patch);
    expect(merged.layers.map(l => l.geom.legendLabel)).toEqual(['Actual', 'Prior', 'Plan']);
  });

  it('ggplot2 code pasted the usual way (no breaks) reads too', () => {
    const parsed = parseR([
      'ggplot(data, aes(month, ac)) +',
      '  geom_line(aes(colour = "Actual")) +',
      '  geom_line(aes(colour = "Plan"), linetype = "dashed") +',
      '  scale_colour_manual(values = c(Actual = "#416B84", Plan = "#5B8DB8"))',
    ].join('\n'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.layers.map(l => [l.opts.legendLabel, l.opts.color])).toEqual([
      ['Actual', '#416B84'], ['Plan', '#5B8DB8'],
    ]);
  });

  it('other per-layer aesthetics are still refused, not misread', () => {
    expect(parseR('ggplot(data, aes(month, ac)) +\n  geom_line(aes(y = pl))').ok).toBe(false);
    expect(parseR('ggplot(data, aes(month, ac)) +\n  geom_line(aes(colour = region))').ok).toBe(false);
  });

  it('the ggpbi dialect round-trips legendLabel', () => {
    const code = specToCode(threeLines());
    expect(code).toContain("legendLabel: 'Plan'");
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(threeLines(), parsed.patch);
    expect(merged.layers.map(l => l.geom.legendLabel)).toEqual(['Actual', 'Prior', 'Plan']);
  });

  it('a code edit writes the label to the layer card', () => {
    const live = threeLines();
    const parsed = parseCode(`ggpbi().aes({ x: 'month', y: 'ac' }).geom('line', { color: '#416B84', legendLabel: 'Revenue' })`);
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(live, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'layer1')?.properties).toMatchObject({ legendLabel: 'Revenue' });
  });
});

describe('Format Pane: Layer → Legend label', () => {
  it('every layer card has the slice, and capabilities.json the property', () => {
    const caps = JSON.parse(readFileSync(resolve(__dirname, '..', 'capabilities.json'), 'utf-8'));
    const model = new GgpbiFormattingSettings();
    expect(model.layers.length).toBe(6);
    model.layers.forEach((card, i) => {
      expect(card.legendLabel.name).toBe('legendLabel');
      expect(caps.objects[`layer${i + 1}`].properties.legendLabel.type).toEqual({ text: true });
    });
  });

  const host = async (objects: Record<string, Record<string, unknown>>) => {
    const { renderVisual, solid } = await import('./helpers/pbi-host');
    return renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: rows.map(r => r.month) }],
      measures: [
        { name: 'AC', values: rows.map(r => r.ac) },
        { name: 'PY', values: rows.map(r => r.py) },
        { name: 'PL', values: rows.map(r => r.pl) },
        { name: 'Forecast', values: rows.map(() => null) },
      ],
      objects: {
        layer1: { enabled: true, type: 'line', fill: solid('#416B84'), legendLabel: 'Actual' },
        layer2: { enabled: true, type: 'line', fill: solid('#A19F9D'), legendLabel: 'Prior' },
        layer3: { enabled: true, type: 'line', fill: solid('#5B8DB8'), lineStyle: 'dashed', legendLabel: 'Plan' },
        layer4: { enabled: true, type: 'line', fill: solid('#C62828'), legendLabel: 'Forecast' },
        ...objects,
      },
    }).container;
  };

  it('labelled layers draw a legend; the empty fourth measure gets no key', async () => {
    const c = await host({});
    const entries = [...c.querySelectorAll('.ggpbi-legend-entry')];
    expect(entries.map(e => e.getAttribute('data-label'))).toEqual(['Actual', 'Prior', 'Plan']);
    expect(entries[2].querySelector('line')!.getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('inside the panel, top left', async () => {
    const c = await host({ legend: { position: 'inside', justification: 'topLeft' } });
    expect(c.querySelector('.ggpbi-legend-background')).not.toBeNull();
    const entry = c.querySelector('.ggpbi-legend-entry')!;
    expect(() => entry.dispatchEvent(new MouseEvent('click', { bubbles: true }))).not.toThrow();
  });
});

describe('with a Color field, the label survives the ggplot2 view', () => {
  it('rides along as legendLabel = "…" and reads back', () => {
    const data = rows.map((r, i) => ({ ...r, g: i % 2 ? 'odd' : 'even' }));
    const spec = threeLines({ data, aes: { x: 'month', y: 'ac', color: 'g' } });
    const r = specToR(spec);
    expect(r).toContain('geom_line(colour = "#5B8DB8", linetype = "dashed", legendLabel = "Plan")');
    expect(r).not.toContain('scale_colour_manual');
    const parsed = parseR(r);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.layers.map(l => l.opts.legendLabel)).toEqual(['Actual', 'Prior', 'Plan']);
  });
});
