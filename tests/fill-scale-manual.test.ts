import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import {
  parseManualValues, formatManualValues, discreteRange, createDiscreteScale, MANUAL_NA_VALUE,
} from '../src/discrete-scale';
import { computeLegendInfo } from '../src/pipeline';
import { resolveTheme } from '../src/theme';
import { parseR } from '../src/r-parse';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';

// Invented monthly variances: actual minus previous year, with its sign.
const months = [
  { month: 'Jan', delta: 4, sign: 'pos', unit: 'A' },
  { month: 'Feb', delta: -3, sign: 'neg', unit: 'A' },
  { month: 'Mar', delta: 6, sign: 'pos', unit: 'B' },
  { month: 'Apr', delta: -2, sign: 'neg', unit: 'B' },
];
const GREEN = '#8CB400';
const RED = '#E0301E';

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const barFills = () => [...el.querySelectorAll('.ggpbi-bar')].map(b => b.getAttribute('fill'));

describe('parseManualValues — the Format Pane text of values =', () => {
  it('reads named values', () => {
    expect(parseManualValues(`pos = ${GREEN}, neg = ${RED}`)).toEqual({ pos: GREEN, neg: RED });
  });
  it('reads colours in level order', () => {
    expect(parseManualValues(`${GREEN}; ${RED}`)).toEqual([GREEN, RED]);
  });
  it('accepts line breaks, quoted names and names with spaces or "="', () => {
    expect(parseManualValues(`'AC < PY' = red\n"a = b" = blue`)).toEqual({ 'AC < PY': 'red', 'a = b': 'blue' });
  });
  it('is undefined when empty', () => {
    expect(parseManualValues('')).toBeUndefined();
    expect(parseManualValues('  ')).toBeUndefined();
    expect(parseManualValues(undefined)).toBeUndefined();
  });
  it('takes values all by name once one is named, as ggplot2 does', () => {
    expect(parseManualValues(`pos = ${GREEN}, ${RED}`)).toEqual({ pos: GREEN });
  });
  it('formatManualValues is its inverse', () => {
    const named = { pos: GREEN, neg: RED };
    expect(parseManualValues(formatManualValues(named))).toEqual(named);
    expect(parseManualValues(formatManualValues([GREEN, RED]))).toEqual([GREEN, RED]);
    expect(formatManualValues(undefined)).toBe('');
  });
});

describe('discreteRange — a colour per level', () => {
  const palette = ['#111111', '#222222', '#333333'];
  it('uses the palette in level order without values', () => {
    expect(discreteRange(['a', 'b'], palette)).toEqual(['#111111', '#222222']);
  });
  it('named values pick by level; unnamed levels are grey50 (na.value)', () => {
    expect(discreteRange(['pos', 'neg', 'zero'], palette, { values: { pos: GREEN, neg: RED } }))
      .toEqual([GREEN, RED, MANUAL_NA_VALUE]);
  });
  it('positional values pick by order; levels past the end are grey50', () => {
    expect(discreteRange(['a', 'b', 'c'], palette, { values: [GREEN, RED] }))
      .toEqual([GREEN, RED, MANUAL_NA_VALUE]);
  });
  it('a logical field matches ggplot2 names TRUE/FALSE', () => {
    expect(discreteRange(['true', 'false'], palette, { values: { TRUE: GREEN, FALSE: RED } }))
      .toEqual([GREEN, RED]);
  });
  it('a level the training data did not have is grey50, not the next palette colour', () => {
    const scale = createDiscreteScale(months, 'sign', palette, { values: { pos: GREEN, neg: RED } });
    expect(scale('elsewhere')).toBe(MANUAL_NA_VALUE);
  });
});

describe('aes(fill) + scale_fill_manual on bars', () => {
  it('fills each bar by its sign', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'delta', fill: 'sign' })
      .geom('col')
      .scale({ fill: { values: { pos: GREEN, neg: RED } } })
      .size(600, 400)
      .renderTo(el);
    expect(barFills()).toEqual([GREEN, RED, GREEN, RED]);
  });

  it('positional values follow the data order of the levels', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'delta', fill: 'sign' })
      .geom('col')
      .scale({ fill: { values: [GREEN, RED] } })
      .size(600, 400)
      .renderTo(el);
    expect(barFills()).toEqual([GREEN, RED, GREEN, RED]);
  });

  it('without values the palette fills by level', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'delta', fill: 'sign' }).geom('col').size(600, 400).renderTo(el);
    const fills = barFills();
    expect(fills[0]).toBe(fills[2]);
    expect(fills[1]).toBe(fills[3]);
    expect(fills[0]).not.toBe(fills[1]);
  });

  it('draws a fill guide titled by the field, with square keys', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'delta', fill: 'sign' })
      .geom('col')
      .scale({ fill: { values: { pos: GREEN, neg: RED } } })
      .size(600, 400)
      .renderTo(el);
    const legend = el.querySelector('.ggpbi-legend[data-aes="fill"]');
    expect(legend).not.toBeNull();
    expect(legend!.textContent).toContain('sign');
    const entries = [...legend!.querySelectorAll('.ggpbi-legend-entry')].map(e => e.getAttribute('data-label'));
    expect(entries).toEqual(['pos', 'neg']);
  });

  it('colour then draws the outline, fill the inside, as in ggplot2', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'delta', fill: 'sign', color: 'unit' })
      .geom('col')
      .scale({ fill: { values: { pos: GREEN, neg: RED } }, color: { values: { A: '#000000', B: '#0000FF' } } })
      .size(600, 400)
      .renderTo(el);
    const bars = [...el.querySelectorAll('.ggpbi-bar')];
    expect(bars.map(b => b.getAttribute('fill'))).toEqual([GREEN, RED, GREEN, RED]);
    expect(bars.map(b => b.getAttribute('stroke'))).toEqual(['#000000', '#000000', '#0000FF', '#0000FF']);
    // Two guides, one per scale.
    expect(el.querySelectorAll('.ggpbi-legend[data-aes="color"]')).toHaveLength(1);
    expect(el.querySelectorAll('.ggpbi-legend[data-aes="fill"]')).toHaveLength(1);
  });

  it('lastFill still wins for the last bar', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'delta', fill: 'sign' })
      .geom('col', { lastFill: '#123456' })
      .scale({ fill: { values: { pos: GREEN, neg: RED } } })
      .size(600, 400)
      .renderTo(el);
    expect(barFills()).toEqual([GREEN, RED, GREEN, '#123456']);
  });

  it('colour alone still fills, as before', () => {
    ggpbi()
      .data(months)
      .aes({ x: 'month', y: 'delta', color: 'sign' })
      .geom('col')
      .scale({ color: { values: { pos: GREEN, neg: RED } } })
      .size(600, 400)
      .renderTo(el);
    expect(barFills()).toEqual([GREEN, RED, GREEN, RED]);
  });

  it('fill groups dodge like colour groups', () => {
    const rows = [
      { month: 'Jan', v: 3, kind: 'a' }, { month: 'Jan', v: 5, kind: 'b' },
      { month: 'Feb', v: 4, kind: 'a' }, { month: 'Feb', v: 2, kind: 'b' },
    ];
    ggpbi().data(rows).aes({ x: 'month', y: 'v', fill: 'kind' }).geom('col', { position: 'dodge' }).size(600, 400).renderTo(el);
    const xs = [...el.querySelectorAll('.ggpbi-bar')].map(b => parseFloat(b.getAttribute('x')!));
    expect(new Set(xs).size).toBe(4);
  });
});

describe('computeLegendInfo', () => {
  const theme = resolveTheme();
  const spec = (over: Partial<PlotSpec>): PlotSpec => ({
    aes: { x: 'month', y: 'delta' }, layers: [{ geom: { type: 'bar' } }], ...over,
  });
  it('the fill guide takes the field label (a Power BI measure name)', () => {
    const info = computeLegendInfo(
      spec({ aes: { x: 'month', y: 'delta', fill: 'sign' }, fieldLabels: { fill: 'Delta PY sign' } }),
      months, theme,
    );
    expect(info.title).toBe('Delta PY sign');
    expect(info.aes).toBe('fill');
  });
  it('one field in Color and Fill shares one guide in the fill colours', () => {
    const info = computeLegendInfo(
      spec({ aes: { x: 'month', y: 'delta', fill: 'sign', color: 'sign' }, scales: { fill: { values: { pos: GREEN, neg: RED } } } }),
      months, theme,
    );
    expect(info.fill).toBeUndefined();
    expect(info.entries.map(e => e.color)).toEqual([GREEN, RED]);
  });
});

describe('ggplot2 dialect: scale_fill_manual / scale_colour_manual', () => {
  const base: PlotSpec = {
    aes: { x: 'month', y: 'delta', fill: 'sign' },
    layers: [{ geom: { type: 'col' } }],
  };
  it('writes named values as c(name = "colour")', () => {
    const r = specToR({ ...base, scales: { fill: { values: { pos: GREEN, neg: RED } } } });
    expect(r).toContain(`scale_fill_manual(values = c(pos = "${GREEN}", neg = "${RED}"))`);
    expect(r).toContain('fill = sign');
  });
  it('quotes level names that are not R names', () => {
    const r = specToR({ ...base, scales: { fill: { values: { 'AC < PY': RED } } } });
    expect(r).toContain(`c("AC < PY" = "${RED}")`);
  });
  it('quotes reserved words: a logical field names its levels "TRUE" and "FALSE"', () => {
    const r = specToR({ ...base, scales: { fill: { values: { TRUE: GREEN, FALSE: RED } } } });
    expect(r).toContain(`c("TRUE" = "${GREEN}", "FALSE" = "${RED}")`);
    const back = parseR(r);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.patch.scales?.fill).toEqual({ values: { TRUE: GREEN, FALSE: RED } });
  });
  it('writes positional values and the colour scale', () => {
    const r = specToR({ ...base, scales: { color: { values: [GREEN, RED] } } });
    expect(r).toContain(`scale_colour_manual(values = c("${GREEN}", "${RED}"))`);
  });
  it('reads scale_fill_manual back, named and by position', () => {
    const named = parseR(`ggplot(data, aes(month, delta, fill = sign)) +\n  geom_col() +\n  scale_fill_manual(values = c(pos = "${GREEN}", "neg" = "${RED}"))`);
    expect(named.ok).toBe(true);
    if (!named.ok) return;
    expect(named.patch.scales?.fill).toEqual({ values: { pos: GREEN, neg: RED } });
    const positional = parseR(`ggplot(data, aes(month, delta, colour = sign)) +\n  geom_col() +\n  scale_color_manual(values = c("${GREEN}", "${RED}"))`);
    expect(positional.ok).toBe(true);
    if (!positional.ok) return;
    expect(positional.patch.scales?.color).toEqual({ values: [GREEN, RED] });
  });
  it('round-trips through R', () => {
    const spec: PlotSpec = { ...base, scales: { fill: { values: { pos: GREEN, neg: RED } } } };
    const res = parseR(specToR(spec));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.patch.scales?.fill).toEqual({ values: { pos: GREEN, neg: RED } });
  });
});

describe('ggpbi dialect and Format Pane write-back', () => {
  const live: PlotSpec = {
    data: months,
    aes: { x: 'month', y: 'delta', fill: 'sign' },
    layers: [{ geom: { type: 'col' } }],
  };
  it('writes .scale({ fill: { values } }) and reads it back', () => {
    const code = specToCode({ ...live, scales: { fill: { values: { pos: GREEN, neg: RED } } } });
    expect(code).toContain('fill: { values: {');
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.scales?.fill).toEqual({ values: { pos: GREEN, neg: RED } });
  });
  it('a manual fill scale in code lands in the Fill scale card', () => {
    const code = specToCode({ ...live, scales: { fill: { values: { pos: GREEN, neg: RED } } } });
    const parsed = parseCode(code);
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(live, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'scaleFill')?.properties)
      .toEqual({ values: `pos = ${GREEN}, neg = ${RED}` });
    expect(wb.residual).toBe(false);
  });
  it('deleting the scale in code empties the card', () => {
    const withScale: PlotSpec = { ...live, scales: { fill: { values: { pos: GREEN } } } };
    const parsed = parseCode(specToCode(live));
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(withScale, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, withScale, merged, {});
    expect(wb.instances.find(i => i.objectName === 'scaleFill')?.properties).toEqual({ values: '' });
  });
});

describe('Power BI: the Fill well and the Fill scale card', () => {
  it('a text measure in Fill colours the bars by its value', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
      measures: [
        { name: 'Delta PY', values: months.map(m => m.delta) },
        { name: 'Delta PY sign', role: 'fill', values: months.map(m => m.sign) as never },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar' },
        scaleFill: { values: `pos = ${GREEN}, neg = ${RED}` },
      },
    });
    const fills = [...container.querySelectorAll('.ggpbi-bar')].map(b => b.getAttribute('fill'));
    expect(fills).toEqual([GREEN, RED, GREEN, RED]);
    // The guide names the measure, not the internal key.
    const legend = container.querySelector('.ggpbi-legend[data-aes="fill"]');
    expect(legend?.textContent).toContain('Delta PY sign');
  });

  it('a column in Fill works the same way', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [
        { name: 'month', role: 'x', values: months.map(m => m.month) },
        { name: 'sign', role: 'fill', values: months.map(m => m.sign) },
      ],
      measures: [{ name: 'Delta PY', values: months.map(m => m.delta) }],
      objects: {
        layer1: { enabled: true, type: 'bar' },
        scaleFill: { values: `pos = ${GREEN}, neg = ${RED}` },
      },
    });
    const fills = [...container.querySelectorAll('.ggpbi-bar')].map(b => b.getAttribute('fill'));
    expect(fills).toEqual([GREEN, RED, GREEN, RED]);
  });

  it('the Color scale card colours a Color field that arrives as series', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'dose', role: 'x', values: ['0.5', '1', '2'] }],
      seriesField: 'supp',
      measures: [
        { name: 'len', group: 'OJ', values: [13, 22, 26] },
        { name: 'len', group: 'VC', values: [8, 17, 26] },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar', position: 'dodge' },
        scaleColor: { values: 'OJ = #E69F00, VC = #56B4E9' },
      },
    });
    const fills = new Set([...container.querySelectorAll('.ggpbi-bar')].map(b => b.getAttribute('fill')));
    expect(fills).toEqual(new Set(['#E69F00', '#56B4E9']));
  });

  it('the Color scale card colours a Color field', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [
        { name: 'month', role: 'x', values: months.map(m => m.month) },
        { name: 'sign', role: 'color', values: months.map(m => m.sign) },
      ],
      measures: [{ name: 'Delta PY', values: months.map(m => m.delta) }],
      objects: {
        layer1: { enabled: true, type: 'bar' },
        scaleColor: { values: `${GREEN}, ${RED}` },
      },
    });
    const fills = [...container.querySelectorAll('.ggpbi-bar')].map(b => b.getAttribute('fill'));
    expect(fills).toEqual([GREEN, RED, GREEN, RED]);
  });
});
