/**
 * Fields in the Tooltips well appear as extra Power BI tooltip rows.
 *
 * The well (data role `tooltip`) is labelled "Additional tooltip fields",
 * but the tooltip only ever listed the mapped aesthetics (x, y, color,
 * size, label): a measure in the well reached the rows as key `tooltip`
 * (`tooltip1`, `tooltip2`, … for several) and a "Don't summarize" field
 * under its display name, and neither was read.
 */
import { describe, it, expect } from 'vitest';
import { renderVisual, hoverTooltip } from './helpers/pbi-host';

/** The first six cars of mtcars. */
const WT = [2.62, 2.875, 2.32, 3.215, 3.44, 3.46];
const MPG = [21, 21, 22.8, 21.4, 18.7, 18.1];
const HP = [110, 110, 93, 110, 175, 105];
const QSEC = [16.46, 17.02, 18.61, 19.44, 17.02, 20.22];
const DRAT = [3.9, 3.9, 3.85, 3.08, 3.15, 2.76];

const names = (items: Array<{ displayName: string }>) => items.map(i => i.displayName);

describe('Power BI Tooltips well', () => {
  it('lists a column and a measure from the well after the mapped rows', () => {
    const rendered = renderVisual({
      categories: [
        { name: 'wt', role: 'x', values: WT },
        { name: 'mpg', role: 'y', values: MPG },
        // "Don't summarize": arrives as a category column.
        { name: 'qsec', role: 'tooltip', values: QSEC },
      ],
      measures: [{ name: 'Sum of hp', role: 'tooltip', values: HP }],
    });
    const items = hoverTooltip(rendered);
    expect(names(items)).toEqual(['wt', 'mpg', 'qsec', 'Sum of hp']);
    // The values are those of the hovered car.
    expect(items.map(i => i.value)).toEqual(['2.62', '21', '16.46', '110']);
  });

  it('names several measures in the well by their fields, in well order', () => {
    const rendered = renderVisual({
      categories: [
        { name: 'wt', role: 'x', values: WT },
        { name: 'mpg', role: 'y', values: MPG },
      ],
      measures: [
        { name: 'Sum of hp', role: 'tooltip', values: HP },
        { name: 'Average of drat', role: 'tooltip', values: DRAT },
      ],
    });
    const items = hoverTooltip(rendered);
    expect(names(items)).toEqual(['wt', 'mpg', 'Sum of hp', 'Average of drat']);
    expect(items.map(i => i.value)).toEqual(['2.62', '21', '110', '3.9']);
  });

  it('lists the well next to a Y measure', () => {
    const rendered = renderVisual({
      categories: [{ name: 'wt', role: 'x', values: WT }],
      measures: [
        { name: 'Average of mpg', role: 'y', values: MPG },
        { name: 'Sum of hp', role: 'tooltip', values: HP },
      ],
    });
    expect(names(hoverTooltip(rendered))).toEqual(['wt', 'Average of mpg', 'Sum of hp']);
  });

  it('does not repeat a field that is already a mapped row', () => {
    // mpg sits in Y and in Tooltips: one column with both roles.
    const rendered = renderVisual({
      categories: [
        { name: 'wt', role: 'x', values: WT },
        { name: 'mpg', role: ['y', 'tooltip'], values: MPG },
      ],
      measures: [],
    });
    expect(names(hoverTooltip(rendered))).toEqual(['wt', 'mpg']);
  });
});
