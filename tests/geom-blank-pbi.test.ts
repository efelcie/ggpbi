/**
 * The Blank layer type in Power BI: a second measure in Y, a layer set to
 * Blank, and the value axis reaches that measure without anything drawn
 * for it (#352, same scale across visuals).
 */
import { describe, it, expect } from 'vitest';
import { renderVisual, hoverTooltip, type HarnessUpdate } from './helpers/pbi-host';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const capabilities = JSON.parse(readFileSync(join(__dirname, '..', 'capabilities.json'), 'utf-8'));

// Invented monthly actuals and the largest value of a sibling chart.
const update = (layer2: Record<string, unknown>): HarnessUpdate => ({
  categories: [{ name: 'Month', role: 'x', values: ['Jan', 'Feb'] }],
  measures: [
    { name: 'AC', values: [40, 55] },
    { name: 'Scale max', values: [120, 120] },
  ],
  objects: {
    layer1: { enabled: true, type: 'bar', yField: 'y1' },
    layer2: { enabled: true, yField: 'y2', ...layer2 },
  },
});

const yTicks = (container: HTMLElement): number[] =>
  Array.from(container.querySelectorAll('.ggpbi-axis-y .tick text'))
    .map(t => Number(String(t.textContent).replace(/[^\d.-]/g, '')));

describe('Blank (scale only) layer type', () => {
  it('every layer card offers Blank (scale only)', () => {
    for (let i = 1; i <= 6; i++) {
      const values = capabilities.objects[`layer${i}`].properties.type.type.enumeration;
      expect(values).toContainEqual({ value: 'blank', displayName: 'Blank (scale only)' });
    }
  });

  it('Blank layer: the y axis reaches the Scale max measure, two bars drawn', () => {
    const { container } = renderVisual(update({ type: 'blank' }));
    expect(container.querySelectorAll('.ggpbi-bar')).toHaveLength(2);
    expect(Math.max(...yTicks(container))).toBeGreaterThanOrEqual(120);
    // Nothing besides the two bars is a mark.
    expect(container.querySelectorAll('.ggpbi-point, .ggpbi-line, .ggpbi-text')).toHaveLength(0);
  });

  it('without the Blank layer the axis stops near the bars', () => {
    const { container } = renderVisual(update({ enabled: false }));
    expect(Math.max(...yTicks(container))).toBeLessThan(120);
  });

  it('Blank layer adds no tooltip row for its measure', () => {
    const rendered = renderVisual(update({ type: 'blank' }));
    const rows = hoverTooltip(rendered, '.ggpbi-bar');
    expect(rows.map(r => r.displayName)).not.toContain('Scale max');
  });

  it('pane write-back keeps a blank layer', () => {
    const base: PlotSpec = {
      data: [{ m: 'a', ac: 1, cap: 2 }],
      aes: { x: 'm', y: 'ac' },
      layers: [{ geom: { type: 'col' } }],
    };
    const parsed = parseCode("ggpbi().aes({ x: 'm', y: 'ac' }).geom('col').geom('blank')");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(base, parsed.patch);
    const result = computePaneWriteback(parsed.patch, base, merged, {});
    expect(result.instances.find(i => i.objectName === 'layer2')?.properties)
      .toMatchObject({ enabled: true, type: 'blank' });
    expect(result.residual).toBe(false);
  });
});
