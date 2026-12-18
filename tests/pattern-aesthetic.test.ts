import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { patternRange, createPatternScale, parseManualValues, formatManualValues } from '../src/discrete-scale';
import { barsToScene } from '../src/geoms/bar';
import { rangeToScene } from '../src/geoms/range';
import { computeLegendInfo } from '../src/pipeline';
import { resolveTheme } from '../src/theme';
import { parseR } from '../src/r-parse';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { Selection } from '../src/selection';
import type { BoundPoint } from '../src/bind-data';
import type { PlotSpec } from '../src/types';
import * as d3 from 'd3';

// Invented months with a scenario: actual, plan, forecast.
const rows = [
  { month: 'Jan', scenario: 'AC', value: 86, unit: 'North' },
  { month: 'Feb', scenario: 'AC', value: 75, unit: 'South' },
  { month: 'Mar', scenario: 'FC', value: 97, unit: 'North' },
  { month: 'Apr', scenario: 'FC', value: 92, unit: 'South' },
  { month: 'May', scenario: 'PL', value: 93, unit: 'North' },
];
const DARK = '#404040';
const WHITE = '#FFFFFF';
const fillValues = { AC: DARK, FC: WHITE, PL: WHITE };

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const bars = (root: ParentNode = el) => [...root.querySelectorAll('.ggpbi-bar')];
const patterns = (root: ParentNode = el) => [...root.querySelectorAll('pattern')];
const urlId = (fill: string | null) => /^url\(#(.+)\)$/.exec(fill ?? '')?.[1];

function drawScenarios(extra: (b: ReturnType<typeof ggpbi>) => ReturnType<typeof ggpbi> = b => b, target = el) {
  return extra(ggpbi()
    .data(rows)
    .aes({ x: 'month', y: 'value', fill: 'scenario', pattern: 'scenario' })
    .geom('col', { alpha: 1 })
    .scale({ fill: { values: fillValues }, pattern: { values: { FC: 'stripe' } } })
    .size(500, 300))
    .renderTo(target);
}

describe('pattern scale — a pattern per level', () => {
  it('without values: none, stripe, crosshatch in level order, then repeat', () => {
    expect(patternRange(['a', 'b', 'c', 'd', 'e'])).toEqual(['none', 'stripe', 'crosshatch', 'none', 'stripe']);
  });
  it('named values pick by level; levels without a value are plain', () => {
    expect(patternRange(['AC', 'FC', 'PL'], { values: { FC: 'stripe', PL: 'crosshatch' } }))
      .toEqual(['none', 'stripe', 'crosshatch']);
  });
  it('positional values pick by order; levels past the end are plain', () => {
    expect(patternRange(['a', 'b', 'c'], { values: ['stripe', 'none'] })).toEqual(['stripe', 'none', 'none']);
  });
  it('an unknown pattern name draws plain', () => {
    expect(patternRange(['a'], { values: { a: 'circle' } })).toEqual(['none']);
    expect(patternRange(['a'], { values: { a: ' Stripe ' } })).toEqual(['stripe']);
  });
  it('a logical field matches TRUE / FALSE', () => {
    expect(patternRange(['true', 'false'], { values: { TRUE: 'stripe' } })).toEqual(['stripe', 'none']);
  });
  it('a level the training data did not have is plain', () => {
    const scale = createPatternScale(rows, 'scenario');
    expect(scale.domain()).toEqual(['AC', 'FC', 'PL']);
    expect(scale('PY')).toBe('none');
  });
  it('the pane text form reads and writes like the colour scales', () => {
    expect(parseManualValues('FC = stripe, PL = none')).toEqual({ FC: 'stripe', PL: 'none' });
    expect(formatManualValues({ FC: 'stripe', PL: 'none' })).toBe('FC = stripe, PL = none');
  });
});

describe('scene builders: bars and crossbars carry the pattern', () => {
  const band = d3.scaleBand().domain(['Jan', 'Feb']).range([0, 200]);
  const lin = d3.scaleLinear().domain([0, 100]).range([100, 0]);
  const scale = (level: string) => (level === 'FC' ? 'stripe' : level === 'XX' ? 'crosshatch' : 'none') as never;
  const pts = (pattern: string[]): BoundPoint[] =>
    pattern.map((p, i) => ({ x: ['Jan', 'Feb'][i], y: 50, pattern: p, datum: {} }));

  it('a striped level gets the layer parameters, a plain one none', () => {
    const nodes = barsToScene(pts(['FC', 'AC']), band, lin, { type: 'bar', position: 'identity' },
      undefined, 200, undefined, undefined, { patternScale: scale, patternInk: '#000000' });
    expect(nodes[0].style.pattern).toEqual({ type: 'stripe', angle: 45, spacing: 6, density: 0.35, colour: '#000000' });
    expect(nodes[1].style.pattern).toBeUndefined();
  });
  it('patternAngle, patternSpacing, patternDensity and patternColour override the defaults', () => {
    const nodes = barsToScene(pts(['XX']), band, lin, {
      type: 'bar', position: 'identity', patternAngle: -30, patternSpacing: 10, patternDensity: 0.5, patternColour: '#C00000',
    }, undefined, 200, undefined, undefined, { patternScale: scale });
    expect(nodes[0].style.pattern).toEqual({ type: 'crosshatch', angle: -30, spacing: 10, density: 0.5, colour: '#C00000' });
  });
  it('the bar keeps its fill colour as the background', () => {
    const nodes = barsToScene(pts(['FC']), band, lin, { type: 'bar', position: 'identity' },
      undefined, 200, undefined, () => WHITE, { patternScale: scale });
    expect(nodes[0].style.fill).toBeDefined();
  });
  it('a crossbar box takes the pattern too', () => {
    const p: BoundPoint[] = [{ x: 'Jan', y: 50, ymin: 0, ymax: 50, pattern: 'FC', datum: {} }];
    const nodes = rangeToScene(p, band, lin, { type: 'crossbar', fatten: 0 }, undefined, 200, undefined, undefined,
      { patternScale: scale, patternInk: '#333333' });
    const box = nodes.find(n => n.class === 'ggpbi-crossbar')!;
    expect(box.style.pattern?.type).toBe('stripe');
    expect(box.style.fill).toBe('none');
  });
});

describe('rendering: one <pattern> per combination, fill="url(#…)"', () => {
  it('striped bars point at a pattern that paints their own fill under the stripes', () => {
    drawScenarios();
    const fills = bars().map(b => b.getAttribute('fill'));
    expect(fills[0]).toBe(DARK);
    expect(fills[1]).toBe(DARK);
    expect(urlId(fills[2])).toBeDefined();
    expect(fills[2]).toBe(fills[3]);
    expect(fills[4]).toBe(WHITE);
    const p = el.querySelector(`pattern#${urlId(fills[2])}`)!;
    expect(p.getAttribute('patternUnits')).toBe('userSpaceOnUse');
    expect(p.getAttribute('patternTransform')).toBe('rotate(-45)');
    expect(p.querySelector('.ggpbi-pattern-bg')?.getAttribute('fill')).toBe(WHITE);
    expect(p.querySelectorAll('.ggpbi-pattern-stripe')).toHaveLength(1);
    expect(bars()[2].getAttribute('data-pattern')).toBe('stripe');
  });

  it('emits one <pattern> per distinct pattern × background, however many bars use it', () => {
    drawScenarios(b => b.scale({
      fill: { values: { AC: DARK, FC: WHITE, PL: '#A6A6A6' } },
      pattern: { values: { FC: 'stripe', PL: 'stripe', AC: 'crosshatch' } },
    }));
    // AC crosshatch on dark, FC stripe on white, PL stripe on grey: three.
    // The legend keys reuse them — no extra elements.
    const all = patterns();
    expect(all).toHaveLength(3);
    expect(new Set(all.map(p => p.id)).size).toBe(3);
    const crosshatch = all.find(p => p.getAttribute('data-pattern') === 'crosshatch')!;
    expect(crosshatch.querySelectorAll('.ggpbi-pattern-stripe')).toHaveLength(2);
    expect(crosshatch.querySelector('.ggpbi-pattern-bg')?.getAttribute('fill')).toBe(DARK);
  });

  it('ids stay unique across two visuals on one page and across re-renders', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    document.body.append(a, b);
    drawScenarios(x => x, a);
    drawScenarios(x => x, b);
    drawScenarios(x => x, b);
    const ids = patterns(document).map(p => p.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    // Every bar's url() resolves inside its own SVG.
    for (const root of [a, b]) {
      for (const bar of bars(root)) {
        const id = urlId(bar.getAttribute('fill'));
        if (id) expect(bar.ownerSVGElement!.querySelector(`pattern#${id}`)).not.toBeNull();
      }
    }
  });

  it('stacked bars keep each pattern level its own segment', () => {
    const stacked = [
      { month: 'Jan', scenario: 'AC', value: 50 }, { month: 'Jan', scenario: 'FC', value: 30 },
      { month: 'Feb', scenario: 'AC', value: 40 }, { month: 'Feb', scenario: 'FC', value: 20 },
    ];
    ggpbi().data(stacked)
      .aes({ x: 'month', y: 'value', pattern: 'scenario' })
      .geom('col', { position: 'stack' })
      .scale({ pattern: { values: { FC: 'stripe' } } })
      .size(400, 300).renderTo(el);
    const b = bars();
    expect(b).toHaveLength(4);
    expect(b.filter(x => x.getAttribute('data-pattern') === 'stripe')).toHaveLength(2);
    // The FC segment sits on top of the AC one, not over it.
    const [ac, fc] = [b[0], b[1]].map(x => ({ y: Number(x.getAttribute('y')), h: Number(x.getAttribute('height')) }));
    expect(fc.y + fc.h).toBeCloseTo(ac.y, 5);
  });

  it('dodged bars split by the pattern level like by colour', () => {
    const dodged = [
      { month: 'Jan', scenario: 'AC', value: 50 }, { month: 'Jan', scenario: 'FC', value: 30 },
    ];
    ggpbi().data(dodged)
      .aes({ x: 'month', y: 'value', pattern: 'scenario' })
      .geom('col', { position: 'dodge' })
      .size(400, 300).renderTo(el);
    const [first, second] = bars();
    expect(Number(second.getAttribute('x'))).toBeGreaterThan(Number(first.getAttribute('x')));
    // Default scale: the first level plain, the second striped.
    expect(first.getAttribute('data-pattern')).toBeNull();
    expect(second.getAttribute('data-pattern')).toBe('stripe');
  });

  it('a crossbar layer renders its box with the pattern', () => {
    ggpbi().data([{ step: 'A', lo: 0, hi: 10, kind: 'FC' }, { step: 'B', lo: 10, hi: 14, kind: 'AC' }])
      .aes({ x: 'step', y: 'hi', ymin: 'lo', ymax: 'hi', pattern: 'kind' })
      .geom('crossbar', { fatten: 0 })
      .scale({ pattern: { values: { FC: 'crosshatch' } } })
      .size(400, 300).renderTo(el);
    const boxes = [...el.querySelectorAll('.ggpbi-crossbar')];
    expect(boxes[0].getAttribute('data-pattern')).toBe('crosshatch');
    expect(boxes[1].getAttribute('data-pattern')).toBeNull();
    // fill = NA: no background rect, the stripes over nothing.
    const p = el.querySelector(`pattern#${urlId(boxes[0].getAttribute('fill'))}`)!;
    expect(p.querySelector('.ggpbi-pattern-bg')).toBeNull();
  });

  it('other geoms ignore the pattern aesthetic — no patterns, no guide', () => {
    ggpbi().data(rows).aes({ x: 'month', y: 'value', pattern: 'scenario' }).geom('point').size(400, 300).renderTo(el);
    expect(patterns()).toHaveLength(0);
    expect(el.querySelector('.ggpbi-legend')).toBeNull();
    expect([...el.querySelectorAll('.ggpbi-point')].every(p => !p.getAttribute('fill')?.startsWith('url'))).toBe(true);
  });
});

describe('legend', () => {
  const theme = resolveTheme();
  it('one field in Fill and Pattern: one guide whose keys draw the pattern', () => {
    const spec: PlotSpec = {
      data: rows, aes: { x: 'month', y: 'value', fill: 'scenario', pattern: 'scenario' },
      layers: [{ geom: { type: 'col', strokeWidth: 1 } }],
      scales: { fill: { values: fillValues }, pattern: { values: { FC: 'stripe' } } },
    };
    const info = computeLegendInfo(spec, rows, theme);
    expect(info.aes).toBe('fill');
    expect(info.pattern).toBeUndefined();
    expect(info.entries.map(e => [e.label, e.color, e.pattern?.type])).toEqual([
      ['AC', DARK, undefined], ['FC', WHITE, 'stripe'], ['PL', WHITE, undefined],
    ]);
    // The layer's outline frames the white keys.
    expect(info.entries.every(e => e.stroke === '#333333')).toBe(true);
  });

  it('the rendered keys use the same <pattern> as the bars', () => {
    drawScenarios();
    const legend = el.querySelector('.ggpbi-legend[data-aes="fill"]')!;
    const fcKey = legend.querySelector('.ggpbi-legend-entry[data-label="FC"] rect')!;
    expect(fcKey.getAttribute('fill')).toBe(bars()[2].getAttribute('fill'));
    expect(el.querySelectorAll('.ggpbi-legend')).toHaveLength(1);
  });

  it('a pattern field of its own gets its own guide below', () => {
    ggpbi().data(rows)
      .aes({ x: 'month', y: 'value', fill: 'unit', pattern: 'scenario' })
      .geom('col')
      .scale({ pattern: { values: { FC: 'stripe' } } })
      .size(500, 300).renderTo(el);
    const guides = [...el.querySelectorAll('.ggpbi-legend')];
    expect(guides.map(g => g.getAttribute('data-aes'))).toEqual(['fill', 'pattern']);
    const fcKey = guides[1].querySelector('.ggpbi-legend-entry[data-label="FC"] rect')!;
    expect(fcKey.getAttribute('fill')).toMatch(/^url\(#/);
    expect(guides[1].querySelector('.ggpbi-legend-title')?.textContent).toBe('scenario');
  });

  it('pattern alone: the guide names the pattern field, keys in the bar colour', () => {
    const spec: PlotSpec = {
      data: rows, aes: { x: 'month', y: 'value', pattern: 'scenario' },
      layers: [{ geom: { type: 'col', color: DARK, patternColour: WHITE } }],
    };
    const info = computeLegendInfo(spec, rows, theme);
    expect(info.aes).toBe('pattern');
    expect(info.title).toBe('scenario');
    expect(info.entries.map(e => [e.color, e.pattern?.type, e.pattern?.colour])).toEqual([
      [DARK, undefined, undefined], [DARK, 'stripe', WHITE], [DARK, 'crosshatch', WHITE],
    ]);
  });

  it('a click on a pattern key selects its rows', () => {
    let picked: unknown[] = [];
    ggpbi().data(rows)
      .aes({ x: 'month', y: 'value', pattern: 'scenario' })
      .geom('col')
      .selection({ onSelectionChange: (sel: unknown[]) => { picked = sel; } })
      .size(500, 300).renderTo(el);
    const key = el.querySelector('.ggpbi-legend[data-aes="pattern"] .ggpbi-legend-entry[data-label="FC"]')!;
    key.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect((picked as Array<{ scenario: string }>).map(r => r.scenario)).toEqual(['FC', 'FC']);
  });
});

describe('selection on patterned bars', () => {
  it('fade dims a patterned bar like any other', () => {
    drawScenarios();
    const all = bars();
    const sel = new Selection({ style: 'fade', alpha: 0.3 });
    sel.attach(d3.selectAll(all as Element[]) as never);
    sel.select([(d3.select(all[0]).datum() as { datum: unknown }).datum as never]);
    expect(all[2].getAttribute('fill')).toMatch(/^url\(#/);
    expect((all[2] as SVGElement).style.opacity).toBe('0.3');
  });
  it('grey turns a patterned bar grey and gives the pattern back when cleared', () => {
    drawScenarios();
    const all = bars();
    const own = all[2].getAttribute('fill');
    const sel = new Selection({ style: 'grey' });
    sel.attach(d3.selectAll(all as Element[]) as never);
    sel.select([(d3.select(all[0]).datum() as { datum: unknown }).datum as never]);
    expect(all[2].getAttribute('fill')).toBe('#BEBEBE');
    sel.clear();
    expect(all[2].getAttribute('fill')).toBe(own);
  });
});

describe('ggplot2 dialect: geom_col_pattern + scale_pattern_manual', () => {
  const spec: PlotSpec = {
    data: rows,
    aes: { x: 'month', y: 'value', fill: 'scenario', pattern: 'scenario' },
    layers: [{ geom: { type: 'col', patternAngle: 30, patternSpacing: 8, patternDensity: 0.5, patternColour: '#000000' } }],
    scales: { fill: { values: fillValues }, pattern: { values: { FC: 'stripe', AC: 'none' } } },
  };
  it('writes the ggpattern geom, its pattern_* arguments and the manual scale', () => {
    const r = specToR(spec);
    expect(r).toContain('aes(x = month, y = value, fill = scenario, pattern = scenario)');
    expect(r).toContain('geom_col_pattern(pattern_angle = 30, pattern_spacing = 8, pattern_density = 0.5, pattern_colour = "#000000")');
    expect(r).toContain('scale_pattern_manual(values = c(FC = "stripe", AC = "none"))');
  });
  it('plain geoms stay plain without a pattern', () => {
    expect(specToR({ ...spec, aes: { x: 'month', y: 'value' }, layers: [{ geom: { type: 'col' } }], scales: {} }))
      .toContain('geom_col()');
  });
  it('round-trips through R', () => {
    const parsed = parseR(specToR(spec));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.aes).toMatchObject({ pattern: 'scenario', fill: 'scenario' });
    expect(parsed.patch.layers[0]).toEqual({
      type: 'col',
      opts: { patternAngle: 30, patternSpacing: 8, patternDensity: 0.5, patternColour: '#000000' },
    });
    expect(parsed.patch.scales?.pattern).toEqual({ values: { FC: 'stripe', AC: 'none' } });
  });
  it('reads geom_bar_pattern / geom_crossbar_pattern and pattern_color', () => {
    const parsed = parseR(`ggplot(data, aes(x = month, pattern = scenario)) +
  geom_bar_pattern(stat = "identity", pattern_color = "red") +
  geom_crossbar_pattern() +
  scale_pattern_manual(values = c("stripe", "crosshatch"))`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.layers.map(l => l.type)).toEqual(['col', 'crossbar']);
    expect(parsed.patch.layers[0].opts).toEqual({ patternColour: 'red' });
    expect(parsed.patch.scales?.pattern).toEqual({ values: ['stripe', 'crosshatch'] });
  });
  it('refuses a pattern ggpbi does not draw', () => {
    const parsed = parseR('ggplot(data, aes(x = a, y = b, pattern = kind)) +\n  geom_col_pattern() +\n  scale_pattern_manual(values = c(FC = "circle"))');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('"circle"');
    expect(parsed.line).toBe(3);
  });
});

describe('ggpbi dialect and Format Pane write-back', () => {
  const live: PlotSpec = {
    data: rows,
    aes: { x: 'month', y: 'value', pattern: 'scenario' },
    layers: [{ geom: { type: 'col' } }],
  };
  it('writes .aes({ pattern }) and .scale({ pattern: { values } }) and reads them back', () => {
    const code = specToCode({
      ...live,
      layers: [{ geom: { type: 'col', patternAngle: 30 } }],
      scales: { pattern: { values: { FC: 'stripe' } } },
    });
    expect(code).toContain(".aes({ x: 'month', y: 'value', pattern: 'scenario' })");
    expect(code).toContain(".geom('col', { patternAngle: 30 })");
    expect(code).toContain(".scale({ pattern: { values: { FC: 'stripe' } } })");
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.scales?.pattern).toEqual({ values: { FC: 'stripe' } });
    expect(parsed.patch.layers?.[0]).toMatchObject({ type: 'col', opts: { patternAngle: 30 } });
  });
  it('the pattern scale lands in the Pattern scale card, the parameters in the layer card', () => {
    const code = specToCode({
      ...live,
      layers: [{ geom: { type: 'col', patternSpacing: 8, patternColour: '#000000' } }],
      scales: { pattern: { values: { FC: 'stripe', PL: 'none' } } },
    });
    const parsed = parseCode(code);
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(live, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'scalePattern')?.properties)
      .toEqual({ values: 'FC = stripe, PL = none' });
    expect(wb.instances.find(i => i.objectName === 'layer1')?.properties).toMatchObject({
      patternSpacing: 8, patternColour: { solid: { color: '#000000' } },
    });
    expect(wb.residual).toBe(false);
  });
  it('deleting the scale in code empties the card', () => {
    const withScale: PlotSpec = { ...live, scales: { pattern: { values: { FC: 'stripe' } } } };
    const parsed = parseCode(specToCode(live));
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(withScale, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, withScale, merged, {});
    expect(wb.instances.find(i => i.objectName === 'scalePattern')?.properties).toEqual({ values: '' });
  });
});

describe('Power BI: the Pattern well and the Pattern scale card', () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr'];
  const scenario = ['AC', 'AC', 'FC', 'FC'];

  it('a column in Pattern hatches the bars the card names', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [
        { name: 'month', role: 'x', values: months },
        { name: 'scenario', role: 'pattern', values: scenario },
      ],
      measures: [{ name: 'Sales', values: [86, 75, 97, 92] }],
      objects: {
        layer1: { enabled: true, type: 'bar', patternAngle: 30, patternColour: { solid: { color: '#C00000' } } },
        scalePattern: { values: 'FC = stripe' },
      },
    });
    const kinds = bars(container).map(b => b.getAttribute('data-pattern'));
    expect(kinds).toEqual([null, null, 'stripe', 'stripe']);
    const p = container.querySelector(`pattern#${urlId(bars(container)[2].getAttribute('fill'))}`)!;
    expect(p.getAttribute('patternTransform')).toBe('rotate(-30)');
    expect(p.querySelector('.ggpbi-pattern-stripe')?.getAttribute('fill')).toBe('#C00000');
    const legend = container.querySelector('.ggpbi-legend[data-aes="pattern"]');
    expect(legend?.textContent).toContain('scenario');
  });

  it('a text measure in Pattern works the same way, its guide named after the measure', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months }],
      measures: [
        { name: 'Sales', values: [86, 75, 97, 92] },
        { name: 'Scenario', role: 'pattern', values: scenario as never },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar' },
        scalePattern: { values: 'FC = crosshatch' },
      },
    });
    expect(bars(container).map(b => b.getAttribute('data-pattern'))).toEqual([null, null, 'crosshatch', 'crosshatch']);
    expect(container.querySelector('.ggpbi-legend[data-aes="pattern"]')?.textContent).toContain('Scenario');
  });

  it('the business-chart page: one column in Fill and Pattern, plan and actual/forecast as two layers', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    // Long rows: month × scenario; pl only on PL rows, acfc on the others.
    const long = [
      ['Jan', 'PL', 85, null], ['Jan', 'AC', null, 86],
      ['Feb', 'PL', 80, null], ['Feb', 'FC', null, 75],
    ] as const;
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [
        { name: 'month', role: 'x', values: long.map(r => r[0]) },
        { name: 'scenario', role: ['fill', 'pattern'], values: long.map(r => r[1]) },
      ],
      measures: [
        { name: 'Sum of pl', values: long.map(r => r[2]) },
        { name: 'Sum of acfc', values: long.map(r => r[3]) },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar', alpha: 1, width: 0.55, position: 'nudge', nudgeX: -0.08, strokeWidth: 1 },
        layer2: { enabled: true, type: 'bar', alpha: 1, width: 0.55, position: 'nudge', nudgeX: 0.08, strokeWidth: 1 },
        scaleFill: { values: `AC = ${DARK}, PL = ${WHITE}, FC = ${WHITE}` },
        scalePattern: { values: 'FC = stripe' },
      },
    });
    const layer = (i: number) => [...container.querySelectorAll(`[data-layer="${i}"] .ggpbi-bar`)];
    // Each layer draws only the rows where its own value is present.
    expect(layer(0)).toHaveLength(2);
    expect(layer(1)).toHaveLength(2);
    expect(layer(0).map(b => b.getAttribute('fill'))).toEqual([WHITE, WHITE]);
    expect(layer(0).every(b => b.getAttribute('stroke') === '#333333')).toBe(true);
    expect(layer(1)[0].getAttribute('fill')).toBe(DARK);
    expect(layer(1)[1].getAttribute('data-pattern')).toBe('stripe');
    // One merged guide.
    expect([...container.querySelectorAll('.ggpbi-legend')].map(g => g.getAttribute('data-aes'))).toEqual(['fill']);
  });
});
