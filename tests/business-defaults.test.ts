/**
 * Theme preset Business charts sets its rules itself until the report sets them
 * (src/business-defaults.ts): values outside their columns (UN 2.3), columns
 * 2/3 of the category (UN 3.1), the value axis from zero and without
 * numbers (SI 3.1), the category axis
 * on the zero line, the legend in stacking order, a space between
 * thousands, year separators and the axis text gap. A property the
 * report writes — whatever its value — wins.
 */
import { describe, it, expect } from 'vitest';
import { renderVisual } from './helpers/pbi-host';
import { businessZeroLimit, businessLayerDefaults, BUSINESS_BAR_WIDTH } from '../src/business-defaults';
import { outsideVjust, outsideHjust } from '../src/geoms/text';
import { themeBusiness } from '../src/theme';
import { computePaneWriteback } from '../src/pane-writeback';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import type { PlotSpec } from '../src/types';

const months = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sales = [653, 1040, 737, -298, 898];

/** Columns with their values in a text layer, as the reports build them. */
const columns = (objects: Record<string, Record<string, unknown>> = {}, values = sales) => renderVisual({
  categories: [{ name: 'Month', role: 'x', values: months }],
  measures: [{ name: 'Sales', values }, { name: 'Sales label', values }],
  objects: {
    layer1: { enabled: true, type: 'bar', yField: 'y1' },
    layer2: { enabled: true, type: 'text', yField: 'y2' },
    legend: { show: false },
    ...objects,
    theme: { preset: 'business', ...objects.theme },
  },
  width: 400,
  height: 240,
}).container;

const dys = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-text')).map(t => t.getAttribute('dy'));

describe('pure pieces', () => {
  it('outside: above 0 and more, below negative values, half the digit height off the end', () => {
    expect(outsideVjust(5)).toBe(-0.51);
    expect(outsideVjust(0)).toBe(-0.51);
    expect(outsideVjust(-5)).toBe(1.54);
    expect(outsideHjust(5, 10).textAnchor).toBe('start');
    expect(outsideHjust(5, 10).dx).toBeCloseTo(3.6, 10);
    expect(outsideHjust(-5, 10).textAnchor).toBe('end');
    expect(outsideHjust(-5, 10).dx).toBeCloseTo(-3.6, 10);
  });

  it('zero limit: min 0 for values at or above zero, max 0 below, nothing across', () => {
    expect(businessZeroLimit([{ y: 3 }, { y: 9 }], ['y'])).toEqual({ min: 0 });
    expect(businessZeroLimit([{ y: -3 }, { y: -9 }], ['y'])).toEqual({ max: 0 });
    expect(businessZeroLimit([{ y: -3 }, { y: 9 }], ['y'])).toEqual({});
    expect(businessZeroLimit([{ y: null }], ['y'])).toEqual({});
  });

  it('layer defaults only where the report card is silent', () => {
    const data = [{ x: 'a', y: 1 }];
    expect(businessLayerDefaults({ type: 'bar' }, {}, 'layer1', data, 'x', 'y')).toEqual({ width: BUSINESS_BAR_WIDTH });
    expect(businessLayerDefaults({ type: 'bar' }, { layer1: { width: 0.9 } }, 'layer1', data, 'x', 'y')).toEqual({});
    expect(businessLayerDefaults({ type: 'text' }, {}, 'layer1', data, 'x', 'y')).toEqual({ vjust: 'outside' });
    expect(businessLayerDefaults({ type: 'text' }, { layer1: { vjust: 'bottom' } }, 'layer1', data, 'x', 'y')).toEqual({});
    // Stacked labels stay in their segments (UN 2.3: centred in the data points).
    expect(businessLayerDefaults({ type: 'text', position: 'stack' }, {}, 'layer1', data, 'x', 'y')).toEqual({ stackVjust: 0.5 });
    expect(businessLayerDefaults({ type: 'text', position: 'stack' }, { layer1: { stackVjust: 1 } }, 'layer1', data, 'x', 'y')).toEqual({});
    // Bars: numbers along x, categories down y.
    expect(businessLayerDefaults({ type: 'text' }, {}, 'layer1', [{ x: 3, y: 'a' }], 'x', 'y')).toEqual({ hjust: 'outside' });
    expect(businessLayerDefaults({ type: 'line', legendLabel: 'AC' }, {}, 'layer1', data, 'x', 'y')).toEqual({ endLegend: true });
  });

  it('the theme elements of the preset', () => {
    const t = themeBusiness(11);
    expect(t.axisLineAtZero).toBe(true);
    expect(t.axisGroupLines).toBe(true);
    // Half the digit height of the 12 px values: 0.36 × 12.
    expect(t.axisTextPadding).toBeCloseTo(4.32, 2);
  });
});

describe('Power BI: Theme preset Business charts without further settings', () => {
  it('values stand above positive columns and below negative ones, half the digit height off', () => {
    expect(dys(columns())).toEqual(['-0.357em', '-0.357em', '-0.357em', '1.078em', '-0.357em']);
  });

  it('a Vertical justification in the report wins', () => {
    expect(dys(columns({ layer2: { enabled: true, type: 'text', yField: 'y2', vjust: 'bottom' } })))
      .toEqual(['0em', '0em', '0em', '0em', '0em']);
  });

  it('columns are 2/3 of their category (UN 3.1); a Width in the report wins', () => {
    const share = (c: HTMLElement) => {
      const rects = Array.from(c.querySelectorAll('.ggpbi-layer-bar rect, rect.ggpbi-bar')) as Element[];
      const ticks = Array.from(c.querySelectorAll('.ggpbi-axis-x .tick'))
        .map(t => Number(/translate\(([-\d.]+)/.exec(t.getAttribute('transform') ?? '')![1]));
      return Number(rects[0].getAttribute('width')) / (ticks[1] - ticks[0]);
    };
    expect(share(columns())).toBeCloseTo(2 / 3, 2);
    // A width is a share of the band (0.9 of the category): 0.9 × 0.9.
    expect(share(columns({ layer1: { enabled: true, type: 'bar', yField: 'y1', width: 0.9 } }))).toBeCloseTo(0.81, 2);
  });

  it('the value axis shows no numbers, with or without values at the data (SI 3.1)', () => {
    expect(columns().querySelectorAll('.ggpbi-axis-y .tick text').length).toBe(0);
    expect(columns({ layer2: { enabled: false } }).querySelectorAll('.ggpbi-axis-y .tick text').length).toBe(0);
    expect(columns({ scaleY: { showLabels: true } }).querySelectorAll('.ggpbi-axis-y .tick text').length).toBeGreaterThan(0);
  });

  it('the category axis lies on the zero line when values go below zero', () => {
    const zero = columns().querySelector('.ggpbi-axis-x-zero');
    expect(zero).not.toBeNull();
    const positive = columns({}, [653, 1040, 737, 298, 898]);
    expect(positive.querySelector('.ggpbi-axis-x-zero')).toBeNull();
  });

  it('a space between thousands: 1 040; a separator in the report wins', () => {
    const labelled = (theme: Record<string, unknown> = {}) => Array.from(columns({
      layer2: { enabled: true, type: 'text', yField: 'y2', labelTemplate: '{y:,.0f}' }, theme,
    }).querySelectorAll('.ggpbi-text')).map(t => t.textContent);
    expect(labelled()[1]).toBe('1\u00A0040');
    expect(labelled({ bigMark: 'none' })[1]).toBe('1040');
  });

  it('the legend lists the series in stacking order, top first; Reverse in the report wins', () => {
    const stacked = (preset: string, legend: Record<string, unknown> = {}) => Array.from(renderVisual({
      categories: [
        { name: 'Year', role: 'x', values: ['FY1', 'FY1', 'FY2', 'FY2'] },
        { name: 'Series', role: 'fill', values: ['Hardware', 'Services', 'Hardware', 'Services'] },
      ],
      measures: [{ name: 'Revenue', values: [3, 2, 4, 2] }],
      objects: { layer1: { enabled: true, type: 'bar', position: 'stack' }, legend: { show: true, ...legend }, theme: { preset } },
    }).container.querySelectorAll('.ggpbi-legend-entry')).map(e => e.textContent);
    expect(stacked('grey')).toEqual(['Hardware', 'Services']);
    expect(stacked('business')).toEqual(['Services', 'Hardware']);
    expect(stacked('business', { reverse: false })).toEqual(['Hardware', 'Services']);
  });

  it('the grey preset keeps ggplot2: labels centred on the column end, no zero line', () => {
    const grey = renderVisual({
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Sales', values: sales }, { name: 'Sales label', values: sales }],
      objects: {
        layer1: { enabled: true, type: 'bar', yField: 'y1' },
        layer2: { enabled: true, type: 'text', yField: 'y2' },
      },
    }).container;
    expect(dys(grey).every(d => d === '0.35em')).toBe(true);
    expect(grey.querySelector('.ggpbi-axis-x-zero')).toBeNull();
    expect(grey.querySelectorAll('.ggpbi-axis-y .tick text').length).toBeGreaterThan(0);
  });
});

describe('code write-back', () => {
  it("vjust / hjust 'outside' become the pane's Outside", () => {
    const base: PlotSpec = { data: [{ c: 'a', v: 1 }], aes: { x: 'c', y: 'v' }, layers: [{ geom: { type: 'text' } }] };
    const parsed = parseCode("ggpbi().aes({ x: 'c', y: 'v' }).geom('text', { vjust: 'outside', hjust: 'outside' })");
    if (!parsed.ok) throw new Error(parsed.error);
    const wb = computePaneWriteback(parsed.patch, base, applyCodeEdit(base, parsed.patch), {});
    expect(wb.instances.find(i => i.objectName === 'layer1')?.properties).toMatchObject({ vjust: 'outside', hjust: 'outside' });
  });
});

describe('the scale makes room for the values at the data', () => {
  const line = (values: number[], preset = 'grey') => {
    const c = renderVisual({
      categories: [{ name: 'Month', role: 'x', values: ['Aug', 'Sep', 'Oct', 'Nov'] }],
      measures: [{ name: 'Sales', values }],
      objects: { layer1: { enabled: true, type: 'line', yField: 'y1', endLabel: true, endPoint: true }, theme: { preset } },
      width: 300,
      height: 120,
    }).container;
    const point = Number(c.querySelector('.ggpbi-end-point')!.getAttribute('cy'));
    const label = Number(c.querySelector('.ggpbi-end-label')!.getAttribute('y'));
    return { point, label };
  };

  it('a line rising to its end keeps room above it: the end value stands over the point', () => {
    for (const preset of ['grey', 'business']) {
      const { point, label } = line([600, 700, 900, 1150], preset);
      expect(label).toBeLessThan(point);
    }
  });

  it('a line falling to its end keeps room below it: the end value stands under the point', () => {
    const { point, label } = line([1150, 900, 700, 600]);
    expect(label).toBeGreaterThan(point);
  });

  it('column values stay inside a small panel, above and below', () => {
    const c = columns({}, [653, 1150, 737, -298]);
    const h = Number(c.querySelector('rect.ggpbi-panel')!.getAttribute('height'));
    for (const t of Array.from(c.querySelectorAll('.ggpbi-text'))) {
      const fs = parseFloat(t.getAttribute('font-size') ?? '12') || 12;
      const baseline = Number(t.getAttribute('y')) + parseFloat(t.getAttribute('dy')!) * fs;
      expect(baseline - 0.75 * fs).toBeGreaterThanOrEqual(-0.5);
      expect(baseline).toBeLessThanOrEqual(h + 0.5);
    }
  });
});

describe('outside labels make way for other layers', () => {
  // AC columns with their values outside, and a previous-year line just
  // above (and, in November, just below) the columns: where the values
  // would stand.
  const chart = (withLine: boolean) => renderVisual({
    categories: [{ name: 'Month', role: 'x', values: ['Aug', 'Sep', 'Oct', 'Nov'] }],
    measures: [
      { name: 'AC', values: [653, 1150, 737, -298] },
      { name: 'Label', values: [653, 1150, 737, -298] },
      { name: 'PY', values: [720, 1220, 760, -340] },
    ],
    objects: {
      layer1: { enabled: true, type: 'bar', yField: 'y1' },
      layer2: { enabled: true, type: 'text', yField: 'y2' },
      ...(withLine ? { layer3: { enabled: true, type: 'line', yField: 'y3' } } : {}),
      theme: { preset: 'business' },
    },
    width: 300,
    height: 160,
  }).container;

  const boxes = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-text')).map(t => {
    const fs = parseFloat(t.getAttribute('font-size') ?? '12') || 12;
    const base = Number(t.getAttribute('y')) + parseFloat(t.getAttribute('dy')!) * fs;
    return { text: t.textContent, y0: base - 0.8 * fs, y1: base + 0.2 * fs };
  });
  const linePoints = (c: HTMLElement) => (c.querySelector('.ggpbi-layer-line path')!.getAttribute('d') ?? '')
    .match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 1);

  it('no value label covers the line at its own category, and all stay in the panel', () => {
    const c = chart(true);
    const h = Number(c.querySelector('rect.ggpbi-panel')!.getAttribute('height'));
    const ys = linePoints(c);
    boxes(c).forEach((b, i) => {
      expect(ys[i] < b.y0 || ys[i] > b.y1, `${b.text} over the line`).toBe(true);
      expect(b.y0).toBeGreaterThanOrEqual(-0.5);
      expect(b.y1).toBeLessThanOrEqual(h + 0.5);
    });
  });

  it('labels move away from their column: above the line over a positive one, below it under a negative one', () => {
    const c = chart(true);
    const ys = linePoints(c);
    const [aug, , , nov] = boxes(c);
    expect(aug.y1).toBeLessThan(ys[0]);
    expect(nov.y0).toBeGreaterThan(ys[3]);
  });

  it('without the line the labels keep their place off the column end', () => {
    const dys = Array.from(chart(false).querySelectorAll('.ggpbi-text')).map(t => t.getAttribute('dy'));
    expect(dys).toEqual(['-0.357em', '-0.357em', '-0.357em', '1.078em']);
  });
});

describe('category labels at the zero line (EX 1.1-2)', () => {
  const v = [653, 1040, -298, 898];
  const render = (x: unknown[], values = v, scaleX = {}) => renderVisual({
    categories: [{ name: 'Month', role: 'x', values: x }],
    measures: [{ name: 'AC', values }, { name: 'Label', values }],
    objects: {
      layer1: { enabled: true, type: 'bar', yField: 'y1' },
      layer2: { enabled: true, type: 'text', yField: 'y2' },
      scaleX,
      theme: { preset: 'business' },
    },
    width: 320,
    height: 200,
  }).container;
  const axisY = (c: HTMLElement) =>
    Number(/translate\(0,([-\d.]+)\)/.exec(c.querySelector('.ggpbi-axis-x')!.getAttribute('transform')!)![1]);

  it('the x axis and its labels move to the zero line; a downward column has its name above it', () => {
    const c = render(['Aug', 'Sep', 'Nov', 'Dec']);
    const zero = Number(c.querySelector('.ggpbi-axis-x-zero')!.getAttribute('y1'));
    expect(axisY(c)).toBeCloseTo(zero, 5);
    const above = Array.from(c.querySelectorAll('.ggpbi-axis-x .ggpbi-axis-label-above')).map(t => t.textContent);
    expect(above).toEqual(['Nov']);
    const shift = Number(/translate\(0,([-\d.]+)\)/.exec(
      c.querySelector('.ggpbi-axis-label-above')!.getAttribute('transform')!)![1]);
    expect(shift).toBeLessThan(0);
  });

  it('without negative values the axis stays at the panel bottom', () => {
    const c = render(['Aug', 'Sep', 'Nov', 'Dec'], [653, 1040, 298, 898]);
    const h = Number(c.querySelector('rect.ggpbi-panel')!.getAttribute('height'));
    expect(axisY(c)).toBeCloseTo(h, 5);
    expect(c.querySelector('.ggpbi-axis-label-above')).toBeNull();
  });

  it('month names over years: the month of a downward column goes above, the year row stays below', () => {
    const x = [7, 8, 10, 0].map((m, i) => new Date(Date.UTC(i < 3 ? 2025 : 2026, m, 1)));
    const c = render(x, v, { dateFormat: 'year', dateBreaks: '1 year', dateLabelPosition: 'periodMonths' });
    const above = Array.from(c.querySelectorAll('.ggpbi-axis-label-above')).map(t => t.textContent);
    expect(above).toEqual(['Nov']);
    const years = Array.from(c.querySelectorAll('.ggpbi-period-label:not(.ggpbi-period-month)'));
    expect(years.length).toBeGreaterThan(0);
    for (const y of years) expect(y.getAttribute('transform')).toBeNull();
  });
});

describe('IBCS date axis: months over years, each year at its line', () => {
  const months = [7, 8, 9, 10, 11, 0, 1, 2, 3].map((m, i) => new Date(Date.UTC(i < 5 ? 2025 : 2026, m, 1)));
  const v = [653, 1040, 737, 298, 898, 985, 1150, 984, 943];
  const render = (theme: Record<string, unknown>, scaleX: Record<string, unknown> = {}) => renderVisual({
    categories: [{ name: 'Month', role: 'x', values: months }],
    measures: [{ name: 'AC', values: v }],
    objects: { layer1: { enabled: true, type: 'bar', yField: 'y1' }, scaleX, theme },
    width: 420,
    height: 220,
  }).container;
  const texts = (c: HTMLElement, sel: string) => Array.from(c.querySelectorAll(sel)).map(t => t.textContent);

  it('with nothing set: a month row, the year line and 2026 at it', () => {
    const c = render({ preset: 'business' });
    expect(texts(c, '.ggpbi-period-month')).toEqual(['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr']);
    expect(texts(c, '.ggpbi-period-label:not(.ggpbi-period-month)')).toEqual(['2026']);
    expect(c.querySelectorAll('.ggpbi-axis-group-line')).toHaveLength(1);
  });

  it('a report that sets a date setting keeps its own axis', () => {
    const c = render({ preset: 'business' }, { dateBreaks: '3 months' });
    expect(c.querySelector('.ggpbi-period-month')).toBeNull();
  });

  it('the grey preset keeps the plain date axis', () => {
    expect(render({}).querySelector('.ggpbi-period-month')).toBeNull();
  });
});

describe('the axis gap follows the value font (half its digit height)', () => {
  const padOf = (objects: Record<string, unknown>) => {
    const c = renderVisual({
      categories: [{ name: 'Month', role: 'x', values: ['Aug', 'Sep'] }],
      measures: [{ name: 'AC', values: [5, 7] }, { name: 'Label', values: [5, 7] }],
      objects: { layer1: { enabled: true, type: 'bar', yField: 'y1' }, ...objects },
      width: 300,
      height: 160,
    }).container;
    return Number(c.querySelector('.ggpbi-axis-x .tick text')!.getAttribute('y'));
  };

  it('values in 24 px: the month names 0.36 × 24 off the axis', () => {
    const pad = padOf({ layer2: { enabled: true, type: 'text', yField: 'y2', size: 24 }, theme: { preset: 'business' } });
    expect(pad).toBeCloseTo(8.64, 2);
  });

  it('no text layer: the axis text size decides', () => {
    expect(padOf({ theme: { preset: 'business', axisTextSize: 20 } })).toBeCloseTo(7.2, 2);
  });

  it('a report that sets the gap keeps it', () => {
    expect(padOf({ theme: { preset: 'business', axisTextPadding: 10 } })).toBeCloseTo(10, 5);
  });
});
