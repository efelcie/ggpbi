/**
 * A field in the Tooltips well is not plotted, so it must not change
 * which chart gets drawn.
 *
 * Power BI delivers Tooltips-well measures as value columns, next to the
 * Y, X, Size and Label measures. The visual used to treat *any* value
 * column as "the chart has a measure": a category in X plus a Tooltips
 * measure then skipped the counted-bars path, looked for a Y field that
 * was never there and showed `"<measure>" is missing from the data`.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderVisual, hoverTooltip } from './helpers/pbi-host';
import { isPlottedValueColumn, fromDataView, dropTextOnlyRows } from '../src/powerbi';

const species = ['setosa', 'setosa', 'versicolor', 'virginica'];
const sepalLength = [5.1, 4.9, 7.0, 6.3];
const tooltipMeasure = { name: 'Sum of Sepal.Length', role: 'tooltip', values: sepalLength };

beforeEach(() => {
  document.body.innerHTML = '';
});

/** Every bar's position and size, sorted: stacking order may differ. */
const barShape = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-bar'))
  .map(b => ['x', 'y', 'width', 'height'].map(a => Number(b.getAttribute(a)).toFixed(2)).join(','))
  .sort();

describe('a Tooltips-well measure does not change the chart', () => {
  it('a category in X still draws counted bars', () => {
    const { container } = renderVisual({
      categories: [{ name: 'Species', role: 'x', values: species }],
      measures: [tooltipMeasure],
    });
    expect(container.textContent).not.toMatch(/is missing from the data/);
    const bars = container.querySelectorAll('.ggpbi-bar');
    expect(bars.length).toBe(3);
    // Counts, not sums: setosa appears twice, the others once.
    const heights = Array.from(bars).map(b => Number(b.getAttribute('height')));
    expect(Math.max(...heights)).toBeCloseTo(2 * Math.min(...heights), 5);
  });

  it('a counted bar lists no Tooltips row: it stands for many rows', () => {
    const rendered = renderVisual({
      categories: [{ name: 'Species', role: 'x', values: species }],
      measures: [tooltipMeasure],
    });
    const items = hoverTooltip(rendered, '.ggpbi-bar');
    expect(items.map(i => i.displayName)).toEqual(['Species', 'count']);
  });

  it('draws the same bars as the chart without the Tooltips measure', () => {
    const bare = renderVisual({
      categories: [{ name: 'Species', role: 'x', values: species }],
      measures: [],
    }).container;
    const withTooltip = renderVisual({
      categories: [{ name: 'Species', role: 'x', values: species }],
      measures: [tooltipMeasure],
    }).container;
    const shape = (c: HTMLElement) => Array.from(c.querySelectorAll('.ggpbi-bar'))
      .map(b => `${b.getAttribute('x')},${b.getAttribute('y')},${b.getAttribute('height')}`);
    expect(shape(withTooltip)).toEqual(shape(bare));
  });

  // With a measure present, Power BI sends Color as a series grouping:
  // one value column per colour, a cell for every category × colour pair,
  // null where the pair has no rows. Those null cells are not rows.
  it('Color sent as a series still counts each row once, per colour', () => {
    const row = [1, 2, 3, 4];
    const colour = ['g1', 'g2', 'g1', 'g2'];
    const bare = renderVisual({
      categories: [
        { name: 'Species', role: 'x', values: species },
        { name: 'row', role: 'detail', values: row },
        { name: 'G', role: 'color', values: colour },
      ],
      measures: [],
    }).container;
    const withTooltip = renderVisual({
      categories: [
        { name: 'Species', role: 'x', values: species },
        { name: 'row', role: 'detail', values: row },
      ],
      seriesField: 'G',
      measures: ['g1', 'g2'].map(g => ({
        ...tooltipMeasure,
        group: g,
        values: sepalLength.map((v, i) => (colour[i] === g ? v : null)),
      })),
    }).container;
    expect(withTooltip.textContent).not.toMatch(/undefined/);
    expect(barShape(withTooltip)).toEqual(barShape(bare));
    expect(barShape(withTooltip)).toHaveLength(4);
  });

  it('Color sent as a series leaves a histogram as it is without the measure', () => {
    const values = Array.from({ length: 40 }, (_, i) => 4 + i * 0.1);
    const row = values.map((_, i) => i + 1);
    const colour = values.map((_, i) => (i % 3 === 0 ? 'g1' : 'g2'));
    const bare = renderVisual({
      categories: [
        { name: 'Sepal.Length', role: 'x', values },
        { name: 'row', role: 'detail', values: row },
        { name: 'G', role: 'color', values: colour },
      ],
      measures: [],
    }).container;
    const withTooltip = renderVisual({
      categories: [
        { name: 'Sepal.Length', role: 'x', values },
        { name: 'row', role: 'detail', values: row },
      ],
      seriesField: 'G',
      measures: ['g1', 'g2'].map(g => ({
        name: 'Sum of Petal.Length', role: 'tooltip', group: g,
        values: values.map((v, i) => (colour[i] === g ? v / 2 : null)),
      })),
    }).container;
    expect(barShape(withTooltip).length).toBeGreaterThan(1);
    expect(barShape(withTooltip)).toEqual(barShape(bare));
  });

  it('a numeric X with few values still draws the same counted bars', () => {
    const cyl = [4, 4, 6, 8, 8, 8];
    const row = cyl.map((_, i) => i + 1);
    const bare = renderVisual({
      categories: [
        { name: 'cyl', role: 'x', values: cyl },
        { name: 'row', role: 'detail', values: row },
      ],
      measures: [],
    }).container;
    const withTooltip = renderVisual({
      categories: [
        { name: 'cyl', role: 'x', values: cyl },
        { name: 'row', role: 'detail', values: row },
      ],
      measures: [{ name: 'Sum of mpg', role: 'tooltip', values: [22.8, 24.4, 21.0, 18.7, 14.3, 16.4] }],
    }).container;
    expect(barShape(withTooltip)).toHaveLength(3);
    expect(barShape(withTooltip)).toEqual(barShape(bare));
  });

  it('a numeric column in X still draws a histogram', () => {
    const values = Array.from({ length: 40 }, (_, i) => 4 + i * 0.1);
    const { container } = renderVisual({
      categories: [{ name: 'Sepal.Length', role: 'x', values }],
      measures: [{ name: 'Sum of Petal.Length', role: 'tooltip', values: values.map(v => v / 2) }],
    });
    expect(container.textContent).not.toMatch(/is missing from the data/);
    expect(container.querySelectorAll('.ggpbi-bar').length).toBeGreaterThan(1);
  });

  it('a Y measure without a category still draws its boxplot', () => {
    const { container } = renderVisual({
      categories: [],
      measures: [
        { name: 'Sum of Sepal.Length', role: 'y', values: [sepalLength.reduce((a, b) => a + b, 0)] },
        { name: 'Sum of Petal.Length', role: 'tooltip', values: [14.6] },
      ],
    });
    expect(container.textContent).not.toMatch(/is missing from the data/);
    expect(container.querySelectorAll('.ggpbi-boxplot-box').length).toBe(1);
  });

  it('only a Tooltips measure shows the landing page, not an error', () => {
    const { container } = renderVisual({ categories: [], measures: [tooltipMeasure] });
    expect(container.textContent).not.toMatch(/is missing from the data/);
    expect(container.textContent).toMatch(/Drag any field onto X or Y/);
  });
});

describe('fromDataView dropEmptySeriesCells', () => {
  const grouped = {
    categorical: {
      categories: [{ source: { displayName: 'Species' }, values: ['setosa', 'versicolor'] }],
      values: Object.assign([
        { source: { displayName: 'T', roles: { tooltip: true }, groupName: 'g1' }, values: [1, null] },
        { source: { displayName: 'T', roles: { tooltip: true }, groupName: 'g2' }, values: [null, null] },
      ], { source: { displayName: 'G' } }),
    },
  } as any;

  it('keeps every category × series cell by default', () => {
    expect(fromDataView(grouped)).toHaveLength(4);
  });

  it('skips cells whose values are all null when asked', () => {
    const rows = fromDataView(grouped, { dropEmptySeriesCells: true });
    expect(rows.map(r => [r.Species, r.G])).toEqual([['setosa', 'g1']]);
  });
});

describe('isPlottedValueColumn', () => {
  it('a Tooltips-only column is not plotted', () => {
    expect(isPlottedValueColumn({ tooltip: true })).toBe(false);
    // Text fields: only fill {Field} in the title and labels
    expect(isPlottedValueColumn({ text: true })).toBe(false);
  });

  it('X, Y, Size and Label columns are plotted', () => {
    for (const role of ['x', 'y', 'size', 'label']) {
      expect(isPlottedValueColumn({ [role]: true })).toBe(true);
    }
  });

  it('a column in Y and Tooltips is plotted', () => {
    expect(isPlottedValueColumn({ y: true, tooltip: true })).toBe(true);
  });

  it('a column without role metadata counts as plotted', () => {
    expect(isPlottedValueColumn(undefined)).toBe(true);
    expect(isPlottedValueColumn({})).toBe(true);
    expect(isPlottedValueColumn({ tooltip: false })).toBe(true);
  });
});

describe('dropTextOnlyRows', () => {
  const months = (text: boolean) => ({
    categorical: {
      categories: [{ source: { displayName: 'Month', roles: { x: true } }, values: ['2015-01', '2025-01', '2025-02', '2029-12'] }],
      values: [
        { source: { displayName: 'Sales', roles: { y: true } }, values: [null, 10, 12, null] },
        ...(text ? [{ source: { displayName: 'Title', roles: { text: true } }, values: ['Sales in EUR', 'Sales in EUR', 'Sales in EUR', 'Sales in EUR'] }] : []),
      ],
    },
  }) as any;

  it('a text measure does not make rows of its own: the x range stays where the data is', () => {
    const dv = months(true);
    const rows = dropTextOnlyRows(fromDataView(dv), dv);
    expect(rows.map(r => r.Month)).toEqual(['2025-01', '2025-02']);
    expect(rows[0].Title).toBe('Sales in EUR');
  });

  it('without a text measure the rows stay as they are', () => {
    const dv = months(false);
    expect(dropTextOnlyRows(fromDataView(dv), dv)).toHaveLength(4);
  });
});
