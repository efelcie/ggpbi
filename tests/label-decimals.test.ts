import { describe, it, expect } from 'vitest';
import { ggpbi } from '../src/index';
import { formatBreaksAs } from '../src/breaks';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';
import { renderVisual, solid } from './helpers/pbi-host';

/**
 * labelDecimals: a fixed number of decimals on every tick label — Power
 * BI's "Value decimal places", ggplot2's label_number(accuracy = 0.1).
 * The axis of a stock app reads 7.0M, 8.0M, 9.0M; its end and year-end
 * values keep the same decimals (6.6M).
 */

describe('formatBreaksAs with fixed decimals', () => {
  const M = [7e6, 8e6, 9e6, 10e6];
  it('compact, display units, grouped, plain, percent', () => {
    expect(formatBreaksAs(M, 'compact', { decimals: 1 })).toEqual(['7.0M', '8.0M', '9.0M', '10.0M']);
    expect(formatBreaksAs(M, 'auto', { unit: 'millions', decimals: 1 })).toEqual(['7.0M', '8.0M', '9.0M', '10.0M']);
    expect(formatBreaksAs([1000, 2000], 'thousands', { decimals: 2 })).toEqual(['1,000.00', '2,000.00']);
    expect(formatBreaksAs([0.5, 1], 'auto', { decimals: 2 })).toEqual(['0.50', '1.00']);
    expect(formatBreaksAs([0.95, 1], 'percent', { decimals: 1 })).toEqual(['95.0%', '100.0%']);
    expect(formatBreaksAs([2.5e6, 5e6], 'compact', { decimals: 0 })).toEqual(['3M', '5M']);
  });

  it('follows the locale', () => {
    expect(formatBreaksAs(M, 'compact', { decimals: 1, locale: 'de-DE' })).toEqual(['7,0M', '8,0M', '9,0M', '10,0M']);
  });

  it('without it the breaks decide, as before', () => {
    expect(formatBreaksAs(M, 'compact', {})).toEqual(['7M', '8M', '9M', '10M']);
  });
});

const months = Array.from({ length: 36 }, (_, i) => new Date(2023, 10 + i + 1, 0));
const rows = months.map((month, i) => ({ month, ltm: 6.5e6 + i * 0.1e6 }));

describe('on a chart', () => {
  it('the axis reads 7.0M … and the year-end values keep one decimal', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const svg = ggpbi()
      .data(rows as any)
      .aes({ x: 'month', y: 'ltm' })
      .geom('line', { endPoint: true, endLabel: true, endMarksAt: 'yearEnds' })
      .scale({ y: { labels: 'compact', labelDecimals: 1 } })
      .size(900, 400)
      .renderTo(container);
    const ticks = Array.from(svg.querySelectorAll('.ggpbi-axis-y .tick text')).map(t => t.textContent);
    expect(ticks.length).toBeGreaterThan(1);
    for (const t of ticks) expect(t).toMatch(/^\d+\.0M$/);
    const values = Array.from(svg.querySelectorAll('.ggpbi-end-label')).map(t => t.textContent);
    expect(values).toEqual(['6.6M', '7.8M', '9.0M']);
  });
});

describe('in the Power BI visual and the code views', () => {
  it('Y Axis → Decimal places reaches the axis', () => {
    const { container } = renderVisual({
      width: 900, height: 400,
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Sales LTM', values: rows.map(r => r.ltm) }],
      objects: {
        layer1: { enabled: true, type: 'line', yField: 'y1', fill: solid('#416B84') },
        scaleY: { labelFormat: 'compact', labelDecimals: '1' },
      },
    });
    const ticks = Array.from(container.querySelectorAll('.ggpbi-axis-y .tick text')).map(t => t.textContent);
    expect(ticks.length).toBeGreaterThan(1);
    for (const t of ticks) expect(t).toMatch(/^\d+\.0M$/);
  });

  const spec = {
    data: [{ month: months[0], ltm: 1 }],
    aes: { x: 'month', y: 'ltm' },
    layers: [{ geom: { type: 'line' } }],
    scales: { y: { labels: 'compact', labelDecimals: 1 } },
  } as PlotSpec;

  it('R: label_decimals round-trips', () => {
    const code = specToR(spec, {});
    expect(code).toContain('label_decimals = 1');
    const parsed = parseR(code);
    expect(parsed.ok === true && parsed.patch.scales).toEqual(spec.scales);
  });

  it('a code edit writes it back to the pane', () => {
    const parsed = parseCode([
      'ggpbi()',
      "  .aes({ x: 'month', y: 'ltm' })",
      "  .geom('line')",
      "  .scale({ y: { labels: 'compact', labelDecimals: 1 } })",
      '  .renderTo(element);',
    ].join('\n'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    const live: PlotSpec = { data: spec.data, aes: spec.aes, layers: spec.layers };
    const result = computePaneWriteback(parsed.patch, live, applyCodeEdit(live, parsed.patch), {});
    expect(result.instances.find(i => i.objectName === 'scaleY')?.properties)
      .toEqual({ labelFormat: 'compact', labelDecimals: '1' });
    expect(result.residual).toBe(false);
  });
});
