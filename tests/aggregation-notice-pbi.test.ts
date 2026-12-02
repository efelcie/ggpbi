/**
 * The "rows may be aggregated" notice, with rows shaped the way Power BI
 * delivers them.
 *
 * Power BI groups by every bound field: the visual receives the distinct
 * combinations, never duplicates. So the field a histogram bins or a bar
 * chart counts is unique per delivered row whenever it is bound alone —
 * exactly the collapsed case the notice exists for. Only a field the chart
 * does not group or measure by (Detail, Label, Size, Tooltips) can show
 * that rows were kept apart.
 */
import { describe, it, expect } from 'vitest';
import { renderVisual, type HarnessUpdate } from './helpers/pbi-host';
import { AGGREGATION_NOTE } from '../src/row-identity';
import { economics, iris, toothGrowth } from '../docs/gallery/data';

const subtitle = (update: HarnessUpdate) => {
  const { container } = renderVisual(update);
  expect(container.querySelector('svg'), container.textContent ?? '').not.toBeNull();
  return container.querySelector('.ggpbi-subtitle')?.textContent ?? '';
};

/** Distinct values, as Power BI sends a column bound on its own. */
const distinct = <T>(values: T[]) => [...new Set(values)];

const psavert = economics.map(r => r.psavert as number);
const species = iris.map(r => r.Species as string);

describe('histogram', () => {
  it('warns when the binned column is bound alone (the demo report case)', () => {
    // 574 months, 115 distinct savings rates: Power BI sends the 115.
    expect(subtitle({
      categories: [{ name: 'psavert', role: 'x', values: distinct(psavert) }],
      measures: [],
    })).toContain(AGGREGATION_NOTE);
  });

  it('is quiet once a unique field sits in Detail', () => {
    expect(subtitle({
      categories: [
        { name: 'psavert', role: 'x', values: psavert },
        { name: 'date', role: 'detail', values: economics.map(r => r.date) },
      ],
      measures: [],
    })).not.toContain(AGGREGATION_NOTE);
  });

  it('still warns when the Detail field is not unique per row', () => {
    // Detail = year: Power BI sends the distinct (rate, year) pairs.
    const pairs = distinct(economics.map(r => `${r.psavert}|${(r.date as Date).getUTCFullYear()}`))
      .map(k => k.split('|').map(Number));
    expect(subtitle({
      categories: [
        { name: 'psavert', role: 'x', values: pairs.map(p => p[0]) },
        { name: 'year', role: 'detail', values: pairs.map(p => p[1]) },
      ],
      measures: [],
    })).toContain(AGGREGATION_NOTE);
  });
});

describe('counted bars', () => {
  it('warn when the counted column is bound alone: every bar would read 1', () => {
    expect(subtitle({
      categories: [{ name: 'Species', role: 'x', values: distinct(species) }],
      measures: [],
    })).toContain(AGGREGATION_NOTE);
  });

  it('warn with a colour but no row identity', () => {
    const pairs = distinct(toothGrowth.map(r => `${r.supp}|${r.dose}`)).map(k => k.split('|'));
    expect(subtitle({
      categories: [
        { name: 'supp', role: 'x', values: pairs.map(p => p[0]) },
        { name: 'dose', role: 'color', values: pairs.map(p => Number(p[1])) },
      ],
      measures: [],
    })).toContain(AGGREGATION_NOTE);
  });

  it('are quiet with a unique field in Detail', () => {
    expect(subtitle({
      categories: [
        { name: 'Species', role: 'x', values: species },
        { name: 'row', role: 'detail', values: iris.map((_, i) => i) },
      ],
      measures: [],
    })).not.toContain(AGGREGATION_NOTE);
  });

  it('are quiet when the notice is switched off', () => {
    expect(subtitle({
      categories: [{ name: 'Species', role: 'x', values: distinct(species) }],
      measures: [],
      objects: { theme: { warnAggregated: false } },
    })).not.toContain(AGGREGATION_NOTE);
  });
});

describe('which fields identify rows', () => {
  it('a unique column in Label does', () => {
    expect(subtitle({
      categories: [
        { name: 'Species', role: 'x', values: species },
        { name: 'row', role: 'label', values: iris.map((_, i) => i) },
      ],
      measures: [],
    })).not.toContain(AGGREGATION_NOTE);
  });

  it('a measure does not, even when every value differs', () => {
    // A boxplot of raw lengths per dose with a Size measure: the sums per
    // (dose, len) pair are all different, yet they are totals, not rows.
    const pairs = distinct(toothGrowth.map(r => `${r.dose}|${r.len}`)).map(k => k.split('|').map(Number));
    expect(subtitle({
      categories: [
        { name: 'dose', role: 'x', values: pairs.map(p => String(p[0])) },
        { name: 'len', role: 'y', values: pairs.map(p => p[1]) },
      ],
      measures: [{ name: 'Sum of row', role: 'size', values: pairs.map((_, i) => i + 0.5) }],
      objects: { layer1: { enabled: true, type: 'boxplot' } },
    })).toContain(AGGREGATION_NOTE);
  });
});

describe('the guide’s try-it on iris', () => {
  const barLabels = (update: HarnessUpdate) =>
    Array.from(renderVisual(update).container.querySelectorAll('.ggpbi-bar'))
      .map(b => b.getAttribute('aria-label')).sort();
  // The demo report names the column SepalLength; the gallery keeps R's name.
  const sepal = iris.map(r => r['Sepal.Length'] as number);
  const row = { name: 'row', role: 'detail', values: iris.map((_, i) => i) };

  it('X = Species alone: three bars of 1 and the notice', () => {
    const update = { categories: [{ name: 'Species', role: 'x', values: distinct(species) }], measures: [] };
    expect(barLabels(update)).toEqual(['setosa: 1', 'versicolor: 1', 'virginica: 1']);
    expect(subtitle(update)).toContain(AGGREGATION_NOTE);
  });

  it('with row in Detail: three bars of 50, no notice', () => {
    const update = { categories: [{ name: 'Species', role: 'x', values: species }, row], measures: [] };
    expect(barLabels(update)).toEqual(['setosa: 50', 'versicolor: 50', 'virginica: 50']);
    expect(subtitle(update)).not.toContain(AGGREGATION_NOTE);
  });

  it('a histogram of SepalLength: notice alone, quiet with row in Detail', () => {
    expect(subtitle({
      categories: [{ name: 'SepalLength', role: 'x', values: distinct(sepal) }],
      measures: [],
    })).toMatch(/^Histogram of SepalLength.*rows may be aggregated/);
    expect(subtitle({
      categories: [{ name: 'SepalLength', role: 'x', values: sepal }, row],
      measures: [],
    })).not.toContain(AGGREGATION_NOTE);
  });
});

describe('charts that do not count rows', () => {
  it('bars of a measure stay quiet', () => {
    expect(subtitle({
      categories: [{ name: 'Species', role: 'x', values: distinct(species) }],
      measures: [{ name: 'Sum of PetalLength', values: [73.1, 213, 277.6] }],
    })).not.toContain(AGGREGATION_NOTE);
  });
});
