import { describe, it, expect, vi } from 'vitest';
import { ggpbi } from '../src/index';
import { breakOffset } from '../src/panel';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';
import { renderVisual } from './helpers/pbi-host';

/**
 * Period labels on a time axis: each label sits in the middle of the
 * data it names — the year "2025" over the months of 2025 — instead of on
 * the break where the year starts, the way a Power BI hierarchy axis
 * centres its years. A partial year at the start ("2023" over two
 * months) gets its own label. Tapping a label selects every row of that
 * period; tapping again clears.
 */

// 36 month-ends, Nov 2023 .. Oct 2026 (local time, like the axis).
const months = Array.from({ length: 36 }, (_, i) => new Date(2023, 10 + i + 1, 0));
const rows = months.map((month, i) => ({ month, v: 10 + (i % 7), __selectionId: `sid-${i}` }));

function mockManager() {
  let current: string[] = [];
  return {
    select: vi.fn((ids: string | string[], multi: boolean) => {
      const arr = Array.isArray(ids) ? ids : [ids];
      if (!multi && arr.length === current.length && arr.every(id => current.includes(id))) current = [];
      else current = [...arr];
      return Promise.resolve([...current]);
    }),
    clear: vi.fn(() => { current = []; return Promise.resolve(); }),
    get state() { return current; },
  };
}

function draw(opts: { manager?: ReturnType<typeof mockManager>; dateBreaks?: string; position?: 'break' | 'period' } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let b = ggpbi()
    .data(rows as any)
    .aes({ x: 'month', y: 'v' })
    .geom('bar')
    .scale({ x: { dateLabels: 'year', dateBreaks: opts.dateBreaks ?? '1 year', dateLabelPosition: opts.position ?? 'period' } })
    .size(900, 300);
  if (opts.manager) b = b.selection({ selectionManager: opts.manager as any });
  return b.renderTo(container);
}

const barCentre = (b: Element) => Number(b.getAttribute('x')) + Number(b.getAttribute('width')) / 2;
const labelsOf = (svg: SVGSVGElement) => Array.from(svg.querySelectorAll('.ggpbi-axis-x .ggpbi-period-label'));

describe('period labels on a time axis', () => {
  it('label each year in the middle of its months, the partial first year included', () => {
    const svg = draw();
    const labels = labelsOf(svg);
    expect(labels.map(l => l.textContent)).toEqual(['2023', '2024', '2025', '2026']);
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar')).map(barCentre);
    // Bars by year: 2023 = 0..1, 2024 = 2..13, 2025 = 14..25, 2026 = 26..35.
    const spans: Array<[number, number]> = [[0, 1], [2, 13], [14, 25], [26, 35]];
    labels.forEach((l, k) => {
      const [first, last] = spans[k];
      expect(Number(l.getAttribute('x')), l.textContent!).toBeCloseTo((bars[first] + bars[last]) / 2, 6);
    });
  });

  it('keeps the tick marks on the breaks and drops the labels there', () => {
    const svg = draw();
    const ticks = Array.from(svg.querySelectorAll('.ggpbi-axis-x .tick'));
    expect(ticks).toHaveLength(3); // 1 Jan 2024, 2025, 2026
    for (const t of ticks) expect(t.querySelector('text')).toBeNull();
  });

  it('works with automatic breaks too', () => {
    const svg = draw({ dateBreaks: '' });
    const texts = labelsOf(svg).map(l => l.textContent);
    expect(texts.length).toBeGreaterThan(0);
    // Every label names a period that has data, in order, without repeats.
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('the default stays a label on each break', () => {
    const svg = draw({ position: 'break' });
    expect(labelsOf(svg)).toHaveLength(0);
    expect(Array.from(svg.querySelectorAll('.ggpbi-axis-x .tick text')).map(t => t.textContent))
      .toEqual(['2024', '2025', '2026']);
  });

  it('tapping a year selects its months; tapping again clears', async () => {
    const manager = mockManager();
    const svg = draw({ manager });
    const y2025 = labelsOf(svg).find(l => l.textContent === '2025')!;
    y2025.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    expect(manager.state).toEqual(rows.filter(r => r.month.getFullYear() === 2025).map(r => r.__selectionId));
    y2025.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    expect(manager.state).toEqual([]);
  });
});

describe('in the Power BI visual and the code views', () => {
  it('X Axis → Date label position reaches the chart', () => {
    const { container } = renderVisual({
      width: 900, height: 300,
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Orders', values: rows.map(r => r.v) }],
      objects: {
        layer1: { enabled: true, type: 'bar', yField: 'y1' },
        scaleX: { dateFormat: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' },
      },
    });
    const labels = Array.from(container.querySelectorAll('.ggpbi-axis-x .ggpbi-period-label'))
      .map(l => l.textContent);
    expect(labels).toEqual(['2023', '2024', '2025', '2026']);
  });

  const spec = {
    data: [{ month: months[0], v: 1 }],
    aes: { x: 'month', y: 'v' },
    layers: [{ geom: { type: 'bar' } }],
    scales: { x: { dateBreaks: '1 year', dateLabelPosition: 'period' } },
  } as PlotSpec;

  it('R: date_label_position round-trips', () => {
    const code = specToR(spec, {});
    expect(code).toContain('date_label_position = "period"');
    const parsed = parseR(code);
    expect(parsed.ok === true && parsed.patch.scales).toEqual(spec.scales);
  });

  it('a code edit writes it back to the pane', () => {
    const parsed = parseCode([
      'ggpbi()',
      "  .aes({ x: 'month', y: 'v' })",
      "  .geom('bar')",
      "  .scale({ x: { dateBreaks: '1 year', dateLabelPosition: 'period' } })",
      '  .renderTo(element);',
    ].join('\n'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok !== true) return;
    const live: PlotSpec = { data: spec.data, aes: spec.aes, layers: spec.layers };
    const result = computePaneWriteback(parsed.patch, live, applyCodeEdit(live, parsed.patch), {});
    expect(result.instances.find(i => i.objectName === 'scaleX')?.properties)
      .toEqual({ dateBreaks: '1 year', dateLabelPosition: 'period' });
    expect(result.residual).toBe(false);
  });
});

describe('breakOffset: the step between breaks, in calendar units', () => {
  it('steps whole years and months, not a fixed number of days', () => {
    const years = [new Date(2024, 0, 1), new Date(2025, 0, 1), new Date(2026, 0, 1)];
    const step = breakOffset(years)!;
    expect(step(years[0], -1)).toEqual(new Date(2023, 0, 1));
    expect(step(years[2], 1)).toEqual(new Date(2027, 0, 1));
    const quarters = [new Date(2024, 0, 1), new Date(2024, 3, 1), new Date(2024, 6, 1)];
    expect(breakOffset(quarters)!(quarters[0], -1)).toEqual(new Date(2023, 9, 1));
  });

  it('cannot tell a step from a single break', () => {
    expect(breakOffset([new Date(2024, 0, 1)])).toBeUndefined();
  });
});

/**
 * 'periodMonths': the period labels with a line of short month names
 * above them whenever every month has room — twelve months yes, thirty-six
 * no — so one chart serves a one-year and a three-year range. Tapping a
 * month name selects that month.
 */
describe('period labels with month names (periodMonths)', () => {
  function drawMonths(n: number, opts: { manager?: ReturnType<typeof mockManager>; theme?: Record<string, unknown>; width?: number } = {}) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    let b = ggpbi()
      .data(rows.slice(rows.length - n) as any)
      .aes({ x: 'month', y: 'v' })
      .geom('bar')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'periodMonths' } })
      .format({ locale: 'en-US' })
      .theme(opts.theme ?? {})
      .size(opts.width ?? 900, 300);
    if (opts.manager) b = b.selection({ selectionManager: opts.manager as any });
    return b.renderTo(container);
  }
  const monthsOf = (svg: SVGSVGElement) => Array.from(svg.querySelectorAll('.ggpbi-axis-x .ggpbi-period-month'));
  const yearsOf = (svg: SVGSVGElement) => labelsOf(svg).filter(l => !l.classList.contains('ggpbi-period-month'));

  it('names every month under its bar when twelve months have room', () => {
    const svg = drawMonths(12);
    const names = monthsOf(svg);
    expect(names.map(l => l.textContent)).toEqual(['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar')).map(barCentre);
    names.forEach((l, i) => expect(Number(l.getAttribute('x'))).toBeCloseTo(bars[i], 0));
  });

  it('puts the years one line below the month names', () => {
    const svg = drawMonths(12);
    const year = yearsOf(svg).find(l => l.textContent === '2026')!;
    const month = monthsOf(svg)[0];
    expect(Number(year.getAttribute('y'))).toBeGreaterThan(Number(month.getAttribute('y')));
  });

  it('gives the panel up one text line for the month names', () => {
    const panelHeight = (svg: SVGSVGElement) => Number(/,([\d.]+)\)/.exec(svg.querySelector('.ggpbi-axis-x')!.getAttribute('transform')!)![1]);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const plain = ggpbi().data(rows.slice(24) as any).aes({ x: 'month', y: 'v' }).geom('bar')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } }).size(900, 300).renderTo(container);
    expect(panelHeight(drawMonths(12))).toBeLessThan(panelHeight(plain));
  });

  it('keeps to the years alone when thirty-six months have no room', () => {
    const svg = drawMonths(36, { width: 600 });
    expect(monthsOf(svg).length).toBe(0);
    expect(yearsOf(svg).map(l => l.textContent)).toEqual(['2023', '2024', '2025', '2026']);
    // and takes no extra line: the same panel as 'period'
    const container = document.createElement('div');
    document.body.appendChild(container);
    const plain = ggpbi().data(rows as any).aes({ x: 'month', y: 'v' }).geom('bar')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } }).size(600, 300).renderTo(container);
    const h = (s: SVGSVGElement) => s.querySelector('.ggpbi-axis-x')!.getAttribute('transform');
    expect(h(svg)).toBe(h(plain));
  });

  it('selects the month whose name is tapped', async () => {
    const manager = mockManager();
    const svg = drawMonths(12, { manager });
    const jan = monthsOf(svg).find(l => l.textContent === 'Jan')!;
    jan.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
    expect(manager.state).toEqual(['sid-26']); // 31 January 2026
  });

  it('draws the group line past both lines of labels', () => {
    const len = (svg: SVGSVGElement) => Number(svg.querySelector('.ggpbi-axis-group-line')!.getAttribute('y2'));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const plain = ggpbi().data(rows.slice(24) as any).aes({ x: 'month', y: 'v' }).geom('bar')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
      .theme({ axisGroupLines: true }).size(900, 300).renderTo(container);
    expect(len(drawMonths(12, { theme: { axisGroupLines: true } }))).toBeGreaterThan(len(plain));
  });
});
