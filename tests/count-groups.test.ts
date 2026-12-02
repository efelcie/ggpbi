/**
 * Counted bars keep their colour and facet groups.
 *
 * A category in X and no measure draws counted bars (ggplot2's
 * `geom_bar()`). The count has to run per x × colour × facet panel, like
 * `stat_count` does per group and PANEL: bars stack per colour, and every
 * facet panel counts its own rows. Detail identifies rows — it keeps them
 * apart for counting but is not a group of its own.
 */
import { describe, it, expect } from 'vitest';
import { countRows } from '../src/powerbi';
import { SOURCE_ROWS } from '../src/mark-rows';
import { toothGrowth } from '../docs/gallery/data';
import { renderVisual, type HarnessCategory } from './helpers/pbi-host';

describe('countRows', () => {
  const rows = [
    { Species: 'a', G: 'g1', detail: 'r1', __selectionId: 1 },
    { Species: 'a', G: 'g1', detail: 'r2', __selectionId: 2 },
    { Species: 'a', G: 'g2', detail: 'r3', __selectionId: 3 },
    { Species: 'b', G: 'g1', detail: 'r4', __selectionId: 4 },
  ];

  it('counts once per combination of the group fields, in first-seen order', () => {
    expect(countRows(rows, ['Species', 'G'])).toEqual([
      { Species: 'a', G: 'g1', __count: 2, [SOURCE_ROWS]: [rows[0], rows[1]] },
      { Species: 'a', G: 'g2', __count: 1, [SOURCE_ROWS]: [rows[2]] },
      { Species: 'b', G: 'g1', __count: 1, [SOURCE_ROWS]: [rows[3]] },
    ]);
  });

  it('carries no single row’s Detail value or selection id onto a count', () => {
    const counts = countRows(rows, ['Species']);
    expect(counts).toHaveLength(2);
    for (const counted of counts) {
      expect(Object.keys(counted).sort()).toEqual(['Species', '__count']);
    }
  });
});

const draw = (categories: HarnessCategory[]) => {
  const { container } = renderVisual({ categories, measures: [] });
  const svg = container.querySelector('svg');
  expect(svg, container.textContent ?? '').not.toBeNull();
  return svg!;
};

/** Bar heights in pixels, in drawing order. */
const barHeights = (root: Element) =>
  Array.from(root.querySelectorAll('.ggpbi-bar')).map(b => Number(b.getAttribute('height')));

/** Bar heights relative to the smallest bar, so a count of 2 reads as 2. */
const relativeHeights = (root: Element) => {
  const heights = barHeights(root);
  const unit = Math.min(...heights);
  return heights.map(h => Math.round(h / unit)).sort((a, b) => a - b);
};

const legendLabels = (svg: SVGSVGElement) =>
  Array.from(svg.querySelectorAll('.ggpbi-legend-entry')).map(e => e.textContent?.trim());

describe('counted bars in Power BI', () => {
  const species = { name: 'Species', role: 'x', values: ['a', 'a', 'a', 'b', 'c'] };

  it('count per x and colour, stacked like geom_bar(aes(fill = G))', () => {
    const svg = draw([
      species,
      { name: 'G', role: 'color', values: ['g1', 'g1', 'g2', 'g1', 'g2'] },
    ]);
    // a/g1 = 2, a/g2 = 1, b/g1 = 1, c/g2 = 1
    expect(relativeHeights(svg)).toEqual([1, 1, 1, 2]);
    expect(legendLabels(svg)).toEqual(['g1', 'g2']);
    expect(svg.textContent).not.toContain('undefined');

    // The two colours of "a" stack: one segment starts where the other ends.
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar')).map(b => ({
      x: Number(b.getAttribute('x')),
      y: Number(b.getAttribute('y')),
      height: Number(b.getAttribute('height')),
    }));
    const firstX = bars[0].x;
    const [top, bottom] = bars.filter(b => b.x === firstX).sort((p, q) => p.y - q.y);
    expect(bottom, 'two segments at the first x').toBeDefined();
    expect(top.y + top.height).toBeCloseTo(bottom.y, 5);
  });

  it('count per facet panel, one panel per facet value', () => {
    const svg = draw([
      species,
      { name: 'F', role: 'facet', values: ['f1', 'f1', 'f2', 'f1', 'f2'] },
    ]);
    const strips = Array.from(svg.querySelectorAll('.ggpbi-facet-strip-wrap'))
      .map(s => s.textContent?.trim());
    expect(strips).toEqual(['f1', 'f2']);
    const panels = Array.from(svg.querySelectorAll('.ggpbi-facet'));
    // f1: a = 2, b = 1 · f2: a = 1, c = 1
    expect(panels.map(p => p.querySelectorAll('.ggpbi-bar').length)).toEqual([2, 2]);
    const [f1, f2] = panels.map(barHeights);
    const unit = Math.min(...f1, ...f2);
    expect(f1.map(h => Math.round(h / unit)).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(f2.map(h => Math.round(h / unit)).sort((a, b) => a - b)).toEqual([1, 1]);
    expect(svg.textContent).not.toContain('undefined');
  });

  it('count per colour within each facet panel', () => {
    const svg = draw([
      species,
      { name: 'G', role: 'color', values: ['g1', 'g2', 'g1', 'g1', 'g1'] },
      { name: 'F', role: 'facet', values: ['f1', 'f1', 'f1', 'f2', 'f2'] },
    ]);
    const panels = Array.from(svg.querySelectorAll('.ggpbi-facet'));
    // f1: a/g1 = 2, a/g2 = 1 · f2: b/g1 = 1, c/g1 = 1
    expect(panels.map(p => p.querySelectorAll('.ggpbi-bar').length)).toEqual([2, 2]);
    expect(legendLabels(svg)).toEqual(['g1', 'g2']);
  });

  it('Detail keeps rows apart but is not a group: one bar per x', () => {
    // Two rows of "a" arrive separately because Detail tells them apart;
    // they still add up to one bar of 2, not two bars of 1.
    const svg = draw([
      { name: 'Species', role: 'x', values: ['a', 'a', 'b'] },
      { name: 'id', role: 'detail', values: ['r1', 'r2', 'r3'] },
    ]);
    expect(relativeHeights(svg)).toEqual([1, 2]);
  });

  describe('the guide’s try-it on ToothGrowth', () => {
    // docs/guide.md, "Counted bars by colour and facet":
    // X = supp, Color or Facet = dose, Detail = row.
    const supp = { name: 'supp', role: 'x', values: toothGrowth.map(r => r.supp) };
    const row = { name: 'row', role: 'detail', values: toothGrowth.map((_, i) => i) };
    const dose = (role: string) => ({ name: 'dose', role, values: toothGrowth.map(r => r.dose) });
    const barLabels = (root: Element) =>
      Array.from(root.querySelectorAll('.ggpbi-bar')).map(b => b.getAttribute('aria-label'));

    it('X = supp with Detail: two bars of 30', () => {
      expect(barLabels(draw([supp, row])).sort()).toEqual(['OJ: 30', 'VC: 30']);
    });

    it('a click on the OJ bar selects its 30 rows and fades VC', () => {
      const { container, visual } = renderVisual({ categories: [supp, row], measures: [] });
      const selected: string[][] = [];
      (visual as any).selectionManager.select = (ids: { getKey(): string }[]) => {
        selected.push(ids.map(id => id.getKey()).sort());
        return Promise.resolve([]);
      };
      const bars = Array.from(container.querySelectorAll<SVGElement>('.ggpbi-bar'));
      const byLabel = (l: string) => bars.find(b => b.getAttribute('aria-label') === l)!;
      byLabel('OJ: 30').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const ojRows = toothGrowth.flatMap((r, i) => (r.supp === 'OJ' ? [`id-${i}`] : [])).sort();
      expect(ojRows).toHaveLength(30);
      expect(selected).toEqual([ojRows]);
      expect(byLabel('VC: 30').style.opacity).not.toBe('');
    });

    it('Color = dose: two bars of 30 pigs, each stacked 10 + 10 + 10', () => {
      const svg = draw([supp, dose('color'), row]);
      expect(barLabels(svg).sort()).toEqual([
        'OJ: 10', 'OJ: 10', 'OJ: 10', 'VC: 10', 'VC: 10', 'VC: 10',
      ]);
      expect(legendLabels(svg)).toEqual(['0.5', '1', '2']);
    });

    it('Facet = dose: three panels, each counting its own 10 + 10', () => {
      const svg = draw([supp, dose('facet'), row]);
      const strips = Array.from(svg.querySelectorAll('.ggpbi-facet-strip-wrap'))
        .map(s => s.textContent?.trim());
      expect(strips).toEqual(['0.5', '1', '2']);
      const panels = Array.from(svg.querySelectorAll('.ggpbi-facet'));
      for (const panel of panels) {
        expect(barLabels(panel).sort()).toEqual(['OJ: 10', 'VC: 10']);
      }
    });

    it('without Detail every combination arrives once and counts 1', () => {
      // What Power BI sends when nothing identifies a row: the distinct
      // (supp, dose) pairs. The guide warns about exactly this.
      const pairs = [...new Set(toothGrowth.map(r => `${r.supp}|${r.dose}`))].map(k => k.split('|'));
      const svg = draw([
        { name: 'supp', role: 'x', values: pairs.map(p => p[0]) },
        { name: 'dose', role: 'color', values: pairs.map(p => Number(p[1])) },
      ]);
      expect(barLabels(svg).every(l => /: 1$/.test(l ?? ''))).toBe(true);
    });
  });

  it('Detail with a colour: counts per x and colour only', () => {
    const svg = draw([
      { name: 'Species', role: 'x', values: ['a', 'a', 'a', 'b'] },
      { name: 'G', role: 'color', values: ['g1', 'g1', 'g2', 'g1'] },
      { name: 'id', role: 'detail', values: ['r1', 'r2', 'r3', 'r4'] },
    ]);
    // a/g1 = 2, a/g2 = 1, b/g1 = 1
    expect(relativeHeights(svg)).toEqual([1, 1, 2]);
  });
});

describe('a click on counted bars selects the rows they count', () => {
  // Like a summed bar (#323): a counted bar stands for every row it adds
  // up, so Power BI cross-filters by all of their selection ids.
  const render = (categories: HarnessCategory[]) => {
    const { container, visual } = renderVisual({ categories, measures: [] });
    const selected: string[][] = [];
    (visual as any).selectionManager.select = (ids: unknown) => {
      const list = (Array.isArray(ids) ? ids : [ids]) as { getKey(): string }[];
      selected.push(list.map(id => id.getKey()).sort());
      return Promise.resolve([]);
    };
    return { svg: container.querySelector('svg')!, selected };
  };
  const tap = (el: Element | null | undefined) => {
    expect(el).toBeTruthy();
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };
  const bar = (svg: SVGSVGElement, label: string) =>
    Array.from(svg.querySelectorAll('.ggpbi-bar')).find(b => b.getAttribute('aria-label') === label);

  // Rows 0-2 are "a", row 3 is "b"; the host numbers ids in row order.
  const species = { name: 'Species', role: 'x', values: ['a', 'a', 'a', 'b'] };
  const id = { name: 'id', role: 'detail', values: ['r1', 'r2', 'r3', 'r4'] };

  it('a bar selects every row it counts', () => {
    const { svg, selected } = render([species, id]);
    tap(bar(svg, 'a: 3'));
    expect(selected).toEqual([['id-0', 'id-1', 'id-2']]);
    // The clicked bar keeps its look, the other one fades.
    expect((bar(svg, 'a: 3') as SVGElement).style.opacity).toBe('');
    expect((bar(svg, 'b: 1') as SVGElement).style.opacity).not.toBe('');
  });

  it('a stacked segment selects only its colour’s rows', () => {
    const { svg, selected } = render([
      species,
      { name: 'G', role: 'color', values: ['g1', 'g2', 'g1', 'g1'] },
      id,
    ]);
    tap(bar(svg, 'a: 2'));
    expect(selected).toEqual([['id-0', 'id-2']]);
  });

  it('a legend entry selects every row of its colour', () => {
    const { svg, selected } = render([
      species,
      { name: 'G', role: 'color', values: ['g1', 'g2', 'g1', 'g1'] },
      id,
    ]);
    tap(svg.querySelector('.ggpbi-legend-entry[data-label="g1"]'));
    expect(selected).toEqual([['id-0', 'id-2', 'id-3']]);
  });

  it('an x axis label selects every row of its category', () => {
    const { svg, selected } = render([species, id]);
    const tick = Array.from(svg.querySelectorAll('.ggpbi-axis-x .tick text'))
      .find(t => t.textContent?.trim() === 'a');
    tap(tick);
    expect(selected).toEqual([['id-0', 'id-1', 'id-2']]);
  });
});
