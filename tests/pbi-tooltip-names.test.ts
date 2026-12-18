/**
 * Power BI tooltip rows are named by the fields the report author dragged
 * in, not by the visual's internal data keys.
 *
 * The converter keys rows by role: a raw ("Don't summarize") Y field
 * becomes `yRaw1`, a Y measure `y1`, an X measure `x`, the Size and Label
 * wells `size` and `label`. Seen in Power BI Desktop: a point chart with
 * mtcars wt on X, mpg on Y and hp on Size showed the tooltip rows
 * "wt", "yRaw1" and "size" instead of "wt", "mpg" and "hp".
 */
import { describe, it, expect } from 'vitest';
import { renderVisual, hoverTooltip } from './helpers/pbi-host';

/** The first six cars of mtcars. */
const MODEL = ['Mazda RX4', 'Mazda RX4 Wag', 'Datsun 710', 'Hornet 4 Drive', 'Hornet Sportabout', 'Valiant'];
const WT = [2.62, 2.875, 2.32, 3.215, 3.44, 3.46];
const MPG = [21, 21, 22.8, 21.4, 18.7, 18.1];
const HP = [110, 110, 93, 110, 175, 105];
const CYL = ['6', '6', '4', '6', '8', '6'];

const names = (items: Array<{ displayName: string }>) => items.map(i => i.displayName);

describe('Power BI tooltip row names', () => {
  it('names raw X, Y and Size fields by their display names', () => {
    // The reported chart: every field on "Don't summarize", so Power BI
    // hands all three over as category columns.
    const rendered = renderVisual({
      categories: [
        { name: 'wt', role: 'x', values: WT },
        { name: 'mpg', role: 'y', values: MPG },
        { name: 'hp', role: 'size', values: HP },
      ],
      measures: [],
    });
    const items = hoverTooltip(rendered);
    expect(names(items)).toEqual(['wt', 'mpg', 'hp']);
    // The values stay those of the hovered row.
    expect(items.map(i => i.value)).toEqual(['2.62', '21', '110']);
  });

  it('names Y and Size measures by their display names', () => {
    const rendered = renderVisual({
      categories: [{ name: 'wt', role: 'x', values: WT }],
      measures: [
        { name: 'Average of mpg', role: 'y', values: MPG },
        { name: 'Sum of hp', role: 'size', values: HP },
      ],
    });
    expect(names(hoverTooltip(rendered))).toEqual(['wt', 'Average of mpg', 'Sum of hp']);
  });

  it('names an X measure by its display name', () => {
    const rendered = renderVisual({
      categories: [{ name: 'model', role: 'detail', values: MODEL }],
      measures: [
        { name: 'Average of wt', role: 'x', values: WT },
        { name: 'Average of mpg', role: 'y', values: MPG },
      ],
    });
    expect(names(hoverTooltip(rendered))).toEqual(['Average of wt', 'Average of mpg']);
  });

  it('names the Label well and a colour column by their display names', () => {
    const rendered = renderVisual({
      categories: [
        { name: 'wt', role: 'x', values: WT },
        { name: 'mpg', role: 'y', values: MPG },
        { name: 'cyl', role: 'color', values: CYL },
        { name: 'model', role: 'label', values: MODEL },
      ],
      measures: [],
    });
    expect(names(hoverTooltip(rendered))).toEqual(['wt', 'mpg', 'cyl', 'model']);
  });

  it('names the counted bar height "count"', () => {
    // Only a category in X: the visual counts rows per category.
    const rendered = renderVisual({
      categories: [{ name: 'Species', role: 'x', values: ['setosa', 'setosa', 'versicolor', 'virginica'] }],
      measures: [],
    });
    expect(names(hoverTooltip(rendered, '.ggpbi-bar'))).toEqual(['Species', 'count']);
  });
});
