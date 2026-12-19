/**
 * Numeric hjust / vjust on text layers — ggplot2's geom_text(hjust = 1):
 * which point of the label sits on its position. Right-aligned numbers in
 * a table column are hjust = 1 plus position_nudge(x =) into the band.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as d3 from 'd3';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { textToScene, hjustAnchor, vjustDy } from '../src/geoms/text';
import { ggpbi } from '../src/index';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { specToCode } from '../src/codegen';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec, TextGeomConfig } from '../src/types';
import { renderVisual } from './helpers/pbi-host';

const capabilities = JSON.parse(readFileSync(join(__dirname, '..', 'capabilities.json'), 'utf-8'));

const xs = d3.scaleLinear().domain([0, 10]).range([0, 200]);
const ys = d3.scaleLinear().domain([0, 10]).range([100, 0]);
const pt = (x: number, y: number, label: string) => ({ x, y, label, data: {} }) as any;
const one = (config: Partial<TextGeomConfig>, label = 'abcd') =>
  textToScene([pt(5, 5, label)], xs, ys, { type: 'text', ...config }, undefined, 200, 100)[0] as any;

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

describe('hjustAnchor / vjustDy', () => {
  it('0, 0.5 and 1 are the exact anchors start, middle, end — no shift', () => {
    expect(hjustAnchor(0, 50)).toEqual({ textAnchor: 'start', dx: 0 });
    expect(hjustAnchor(0.5, 50)).toEqual({ textAnchor: 'middle', dx: 0 });
    expect(hjustAnchor(1, 50)).toEqual({ textAnchor: 'end', dx: 0 });
  });

  it('other values take the nearest anchor and shift by the rest of the width', () => {
    // hjust = -0.1: start anchor, a tenth of the width to the right.
    expect(hjustAnchor(-0.1, 50).textAnchor).toBe('start');
    expect(hjustAnchor(-0.1, 50).dx).toBeCloseTo(5, 9);
    // hjust = 1.2: end anchor, a fifth of the width to the left.
    expect(hjustAnchor(1.2, 50).textAnchor).toBe('end');
    expect(hjustAnchor(1.2, 50).dx).toBeCloseTo(-10, 9);
    expect(hjustAnchor(0.6, 50)).toEqual({ textAnchor: 'middle', dx: expect.closeTo(-5, 9) });
  });

  it('vjust moves the baseline by 0.7 em per unit; 0.5 is the default 0.35 em', () => {
    expect(vjustDy(0)).toBe('0em');
    expect(vjustDy(0.5)).toBe('0.35em');
    expect(vjustDy(1)).toBe('0.7em');
    expect(vjustDy(-0.5)).toBe('-0.35em');
  });
});

describe('textToScene: numeric hjust / vjust', () => {
  it('hjust = 1 right-aligns: the text ends on its position', () => {
    const node = one({ hjust: 1 });
    expect(node.textAnchor).toBe('end');
    expect(node.dx).toBeUndefined();
    expect(node.x).toBe(100);
  });

  it('hjust = 0 left-aligns and overrides textAnchor', () => {
    expect(one({ hjust: 0, textAnchor: 'end' }).textAnchor).toBe('start');
  });

  it('hjust = -0.1 shifts by the estimated width (0.6 em per character)', () => {
    const node = one({ hjust: -0.1, size: 10 }, 'abcd');
    expect(node.textAnchor).toBe('start');
    // 4 characters × 10 px × 0.6 = 24 px; a tenth of it to the right.
    expect(node.dx).toBeCloseTo(2.4, 9);
  });

  it('vjust = 0 puts the text above its position, 1 below, and overrides dy', () => {
    expect(one({ vjust: 0, dy: '2em' }).dy).toBe('0em');
    expect(one({ vjust: 1 }).dy).toBe('0.7em');
  });

  it("'inward' still works", () => {
    expect(one({ hjust: 'inward' }).textAnchor).toBe('end'); // x = 100 is not left of the centre
    expect(one({ vjust: 'inward' }).dy).toBe('-0.5em');
  });

  it('check_overlap judges the right-aligned box, not a centred one', () => {
    // 'wide' ends at 100 px (box ~71–100 px). 'n' ends at 112 px (box
    // ~105–112 px): apart when right-aligned, overlapping when centred.
    const labels = [pt(5, 5, 'wide'), pt(5.6, 5, 'n')];
    const right = textToScene(labels, xs, ys, { type: 'text', checkOverlap: true, hjust: 1 }, undefined, 200, 100);
    expect(right.map(n => (n as any).text)).toEqual(['wide', 'n']);
    const centred = textToScene(labels, xs, ys, { type: 'text', checkOverlap: true }, undefined, 200, 100);
    expect(centred.map(n => (n as any).text)).toEqual(['wide']);
  });

  it('repel places labels itself and ignores hjust', () => {
    const nodes = textToScene([pt(5, 5, 'a')], xs, ys, { type: 'text', repel: true, hjust: 1 }, undefined, 200, 100);
    expect((nodes.find(n => n.type === 'text') as any).textAnchor).toBe('middle');
  });
});

describe('right-aligned in a category band: hjust = 1 + position_nudge(x = 0.4)', () => {
  const cells = [
    { column: 'AC', region: 'North', value: 120 },
    { column: 'PL', region: 'North', value: 110 },
    { column: 'AC', region: 'South', value: 95 },
    { column: 'PL', region: 'South', value: 100 },
  ];

  it('each label ends 0.4 category steps right of its band centre', () => {
    const plot = ggpbi()
      .data(cells)
      .aes({ x: 'column', y: 'region', label: 'value' })
      .geom('text', { hjust: 1, position: 'nudge', nudgeX: 0.4 })
      .size(400, 200);
    plot.renderTo(el);
    const layer = el.querySelector('.ggpbi-layer-text')!;
    const shift = /translate\(([-\d.]+),([-\d.]+)\)/.exec(layer.getAttribute('transform') ?? '');
    expect(shift).not.toBeNull();
    const texts = Array.from(el.querySelectorAll('.ggpbi-text'));
    expect(texts).toHaveLength(4);
    expect(texts.every(t => t.getAttribute('text-anchor') === 'end')).toBe(true);

    // The band scale the pipeline trained: x positions are band centres.
    const ticks = Array.from(el.querySelectorAll('.ggpbi-axis-x .tick'))
      .map(t => Number(/translate\(([-\d.]+)/.exec(t.getAttribute('transform') ?? '')![1]));
    const step = ticks[1] - ticks[0];
    expect(Number(shift![1])).toBeCloseTo(0.4 * step, 6);
    // Both AC labels share one right edge: right-aligned digits.
    const acX = texts.filter(t => t.textContent === '120' || t.textContent === '95')
      .map(t => Number(t.getAttribute('x')) + Number(shift![1]));
    expect(acX[0]).toBeCloseTo(acX[1], 9);
    expect(acX[0]).toBeCloseTo(ticks[0] + 0.4 * step, 6);
  });
});

describe('code views: hjust / vjust', () => {
  const spec = (geom: Record<string, unknown>): PlotSpec => ({
    aes: { x: 'column', y: 'region', label: 'value' },
    layers: [{ geom: { type: 'text', ...geom } as never }],
  });

  it('ggplot2: writes geom_text(hjust = 1, position = position_nudge(x = 0.4)) and reads it back', () => {
    const r = specToR(spec({ hjust: 1, vjust: 0, position: 'nudge', nudgeX: 0.4 }));
    expect(r).toContain('geom_text(hjust = 1, vjust = 0, position = position_nudge(x = 0.4))');
    const parsed = parseR(r);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.layers[0].opts).toEqual({ hjust: 1, vjust: 0, position: 'nudge', nudgeX: 0.4 });
  });

  it('ggplot2: hjust = "inward" and fractional values round-trip', () => {
    const r = specToR(spec({ hjust: 'inward', vjust: -0.5 }));
    expect(r).toContain('geom_text(hjust = "inward", vjust = -0.5)');
    const parsed = parseR(r);
    expect(parsed.ok && parsed.patch.layers[0].opts).toEqual({ hjust: 'inward', vjust: -0.5 });
  });

  it('ggpbi: .geom(\'text\', { hjust: 1 }) round-trips', () => {
    const live = spec({ hjust: 1, vjust: 1 });
    const code = specToCode(live);
    expect(code).toContain("hjust: 1, vjust: 1");
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(live, parsed.patch);
    expect(merged.layers[0].geom).toMatchObject({ hjust: 1, vjust: 1 });
  });
});

describe('Format Pane: Horizontal / Vertical justification', () => {
  it('every layer card offers left, center, right, outside, inward and above, bottom, middle, top, below, outside, inward', () => {
    for (let i = 1; i <= 6; i++) {
      const props = capabilities.objects[`layer${i}`].properties;
      expect(props.hjust.type.enumeration.map((e: { value: string }) => e.value))
        .toEqual(['left', 'center', 'right', 'outside', 'inward']);
      expect(props.vjust.type.enumeration.map((e: { value: string }) => e.value))
        .toEqual(['above', 'bottom', 'middle', 'top', 'below', 'outside', 'inward']);
    }
  });

  const update = (layer1: Record<string, unknown>) => ({
    categories: [
      { name: 'Column', role: 'x', values: ['AC', 'PL'] },
      { name: 'Region', role: 'y', values: ['North', 'North'] },
    ],
    measures: [{ name: 'Value', role: 'label', values: [120, 110] }],
    objects: { layer1: { enabled: true, type: 'text', ...layer1 } },
  });

  it('Right reaches the chart as hjust = 1 (text-anchor end), Top as vjust = 1', () => {
    const { container } = renderVisual(update({ hjust: 'right', vjust: 'top' }));
    const texts = Array.from(container.querySelectorAll('.ggpbi-text'));
    expect(texts.map(t => t.textContent)).toEqual(['120', '110']);
    expect(texts.every(t => t.getAttribute('text-anchor') === 'end')).toBe(true);
    expect(texts.every(t => t.getAttribute('dy') === '0.7em')).toBe(true);
  });

  it('Center / Middle (the defaults) leave the labels centred', () => {
    const { container } = renderVisual(update({}));
    const texts = Array.from(container.querySelectorAll('.ggpbi-text'));
    expect(texts.every(t => t.getAttribute('text-anchor') === 'middle')).toBe(true);
    expect(texts.every(t => t.getAttribute('dy') === '0.35em')).toBe(true);
  });

  it('Left and Inward reach the chart', () => {
    const left = renderVisual(update({ hjust: 'left' })).container;
    expect(left.querySelector('.ggpbi-text')!.getAttribute('text-anchor')).toBe('start');
    const inward = renderVisual(update({ hjust: 'inward', vjust: 'inward' })).container;
    // AC sits left of the panel centre, PL right of it.
    expect(Array.from(inward.querySelectorAll('.ggpbi-text')).map(t => t.getAttribute('text-anchor')))
      .toEqual(['start', 'end']);
  });

  // A value label over a column: ggplot2 has no gap of its own (vjust = 0
  // touches the column); Above is its usual vjust = -0.5, Below 1.5. The
  // Business charts preset takes half the digit height: -0.51 / 1.54.
  it('Above / Below: vjust -0.5 / 1.5, a gap of 0.35 em off the column end', () => {
    const above = renderVisual(update({ vjust: 'above' })).container;
    expect(Array.from(above.querySelectorAll('.ggpbi-text')).map(t => t.getAttribute('dy')))
      .toEqual(['-0.35em', '-0.35em']);
    const below = renderVisual(update({ vjust: 'below' })).container;
    // Baseline 1.05 em below the point, the digits' top (0.7 em up) 0.35 em below it.
    expect(below.querySelector('.ggpbi-text')!.getAttribute('dy')).toBe('1.05em');
  });

  it('Above / Below under the Business charts preset: vjust -0.51 / 1.54, a gap of half the digit height', () => {
    const business = (vjust: string) => {
      const u = update({ vjust });
      return renderVisual({ ...u, objects: { ...u.objects, theme: { preset: 'business' } } }).container;
    };
    expect(business('above').querySelector('.ggpbi-text')!.getAttribute('dy')).toBe('-0.357em');
    expect(business('below').querySelector('.ggpbi-text')!.getAttribute('dy')).toBe('1.078em');
    // Bottom stays ggplot2's vjust = 0 under every preset: no gap.
    expect(business('bottom').querySelector('.ggpbi-text')!.getAttribute('dy')).toBe('0em');
  });

  it('write-back: 0 / 0.5 / 1 / -0.5 / 1.5 / inward become the pane words; 0.2 stays an overlay', () => {
    const base: PlotSpec = {
      data: [{ c: 'AC', r: 'North', v: 1 }],
      aes: { x: 'c', y: 'r', label: 'v' },
      layers: [{ geom: { type: 'text' } }],
    };
    const writeback = (code: string) => {
      const parsed = parseCode(code);
      if (!parsed.ok) throw new Error(parsed.error);
      return computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
    };
    const exact = writeback("ggpbi().aes({ x: 'c', y: 'r', label: 'v' }).geom('text', { hjust: 1, vjust: 0 })");
    expect(exact.instances.find(i => i.objectName === 'layer1')?.properties)
      .toMatchObject({ type: 'text', hjust: 'right', vjust: 'bottom' });
    expect(exact.residual).toBe(false);
    const inward = writeback("ggpbi().aes({ x: 'c', y: 'r', label: 'v' }).geom('text', { hjust: 'inward', vjust: 0.5 })");
    expect(inward.instances.find(i => i.objectName === 'layer1')?.properties)
      .toMatchObject({ hjust: 'inward', vjust: 'middle' });
    for (const [vjust, word] of [[-0.5, 'above'], [-0.51, 'above'], [1.5, 'below'], [1.54, 'below']] as const) {
      const outside = writeback(`ggpbi().aes({ x: 'c', y: 'r', label: 'v' }).geom('text', { vjust: ${vjust} })`);
      expect(outside.instances.find(i => i.objectName === 'layer1')?.properties).toMatchObject({ vjust: word });
      expect(outside.residual).toBe(false);
    }
    const between = writeback("ggpbi().aes({ x: 'c', y: 'r', label: 'v' }).geom('text', { hjust: 0.2 })");
    expect(between.residual).toBe(true);
  });
});

describe('signed numbers: labelTemplate {label:+,.0f} (R label_number(style_positive = "plus"))', () => {
  const variances = [
    { region: 'North', delta: 13 },
    { region: 'South', delta: -7 },
    { region: 'East', delta: 0 },
    { region: 'West', delta: 1234 },
  ];

  it('writes "+13", "−7" with U+2212, "+0" and "+1,234"', () => {
    ggpbi().data(variances).aes({ x: 'region', y: 'delta', label: 'delta' })
      .geom('text', { labelTemplate: '{label:+,.0f}' }).size(400, 200).renderTo(el);
    const texts = Array.from(el.querySelectorAll('.ggpbi-text')).map(t => t.textContent);
    expect(texts).toEqual(['+13', '−7', '+0', '+1,234']);
  });

  it('works on a numeric Label measure in Power BI (Label template in the layer card)', () => {
    const { container } = renderVisual({
      categories: [{ name: 'Region', role: 'x', values: ['North', 'South'] }],
      measures: [
        { name: 'Delta', values: [13, -7] },
        { name: 'Delta label', role: 'label', values: [13, -7] },
      ],
      objects: { layer1: { enabled: true, type: 'text', labelTemplate: '{label:+,.0f}' } },
    });
    expect(Array.from(container.querySelectorAll('.ggpbi-text')).map(t => t.textContent))
      .toEqual(['+13', '−7']);
  });

  it('a text label (a DAX FORMAT measure) is shown as it comes: the spec formats numbers only', () => {
    const { container } = renderVisual({
      categories: [{ name: 'Region', role: 'x', values: ['North', 'South'] }],
      measures: [
        { name: 'Delta', values: [13, -7] },
        { name: 'Delta label', role: 'label', values: ['+13', '-7'] },
      ],
      objects: { layer1: { enabled: true, type: 'text', labelTemplate: '{label:+,.0f}' } },
    });
    expect(Array.from(container.querySelectorAll('.ggpbi-text')).map(t => t.textContent))
      .toEqual(['+13', '-7']);
  });
});
