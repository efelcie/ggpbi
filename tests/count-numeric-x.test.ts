/**
 * A numeric column with few values in X, and nothing else, draws counted
 * bars — ggplot2's `ggplot(mtcars, aes(cyl)) + geom_bar()`.
 *
 * The visual counts such a column instead of binning it (few distinct
 * values), but the automatic layer type used to look at the counts it had
 * just made: numeric x against a numeric count read as a scatter, and the
 * chart showed three points.
 */
import { describe, it, expect } from 'vitest';
import { renderVisual } from './helpers/pbi-host';
import { mtcars } from '../docs/gallery/data';

const cylWithName = (objects?: Record<string, Record<string, unknown>>) => {
  const { container } = renderVisual({
    categories: [
      { name: 'cyl', role: 'x', values: mtcars.map(c => c.cyl) },
      { name: 'name', role: 'detail', values: mtcars.map(c => c.name) },
    ],
    measures: [],
    objects,
  });
  const svg = container.querySelector('svg');
  expect(svg, container.textContent ?? '').not.toBeNull();
  return svg!;
};

const barLabels = (svg: SVGSVGElement) =>
  Array.from(svg.querySelectorAll('.ggpbi-bar')).map(b => b.getAttribute('aria-label')).sort();
const xTicks = (svg: SVGSVGElement) =>
  Array.from(svg.querySelectorAll('.ggpbi-axis-x .tick text')).map(t => t.textContent?.trim());

describe('X = cyl, Detail = name (mtcars)', () => {
  it('Auto draws three counted bars: 11, 7 and 14 cars', () => {
    const svg = cylWithName();
    expect(barLabels(svg)).toEqual(['4: 11', '6: 7', '8: 14']);
    expect(svg.querySelectorAll('.ggpbi-point')).toHaveLength(0);
  });

  it('bars sit on a continuous axis at 4, 6 and 8, like geom_bar()', () => {
    const svg = cylWithName();
    const centres = Array.from(svg.querySelectorAll('.ggpbi-bar'))
      .map(b => Number(b.getAttribute('x')) + Number(b.getAttribute('width')) / 2)
      .sort((a, b) => a - b);
    // Evenly spaced because 4, 6, 8 are: the gap is the value distance.
    expect(centres[1] - centres[0]).toBeCloseTo(centres[2] - centres[1], 5);
    expect(xTicks(svg)).toEqual(['4', '6', '8']);
  });

  it('Auto picks the same as an explicit Bar layer', () => {
    expect(barLabels(cylWithName())).toEqual(
      barLabels(cylWithName({ layer1: { enabled: true, type: 'bar' } })),
    );
  });

  it('an explicit Point or Line layer still wins over Auto', () => {
    const points = cylWithName({ layer1: { enabled: true, type: 'point' } });
    expect(points.querySelectorAll('.ggpbi-point')).toHaveLength(3);
    expect(points.querySelectorAll('.ggpbi-bar')).toHaveLength(0);

    const line = cylWithName({ layer1: { enabled: true, type: 'line' } });
    expect(line.querySelectorAll('.ggpbi-line')).toHaveLength(1);
    expect(line.querySelectorAll('.ggpbi-bar')).toHaveLength(0);
  });
});

describe('numeric columns with many values', () => {
  it('still bin into a histogram', () => {
    // mpg: 25 distinct values over 32 cars → stat_bin, not one bar per value.
    const { container } = renderVisual({
      categories: [
        { name: 'mpg', role: 'x', values: mtcars.map(c => c.mpg) },
        { name: 'name', role: 'detail', values: mtcars.map(c => c.name) },
      ],
      measures: [],
    });
    expect(container.querySelector('.ggpbi-subtitle')?.textContent).toMatch(/^Histogram of mpg/);
  });
});
