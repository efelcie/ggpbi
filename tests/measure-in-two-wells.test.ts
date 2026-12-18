import { describe, it, expect } from 'vitest';
import { renderVisual, hoverTooltip } from './helpers/pbi-host';

// Power BI sends a measure that sits in two wells as ONE column with both
// roles. Each well has to get its value.
const month = { name: 'month', role: 'x', values: ['Jan', 'Feb', 'Dec'] };
const values = [86, 75, 125];
const labels = (el: HTMLElement) => [...el.querySelectorAll('text.ggpbi-text')].map(t => t.textContent);
const barsAndText = { layer1: { enabled: true, type: 'bar' }, layer2: { enabled: true, type: 'text', yField: 'y1' } };

describe('one measure in two wells', () => {
  it.each([[['y', 'label']], [['label', 'y']]])('%j: the bars and their labels are both drawn', role => {
    const { container } = renderVisual({ categories: [month], measures: [{ name: 'ac', role, values }], objects: barsAndText });
    expect(container.querySelectorAll('.ggpbi-bar')).toHaveLength(3);
    expect(labels(container)).toEqual(['86', '75', '125']);
  });

  it('labels the first of two Y measures', () => {
    const { container } = renderVisual({
      categories: [month],
      measures: [{ name: 'ac', role: ['y', 'label'], values }, { name: 'py', values: [80, 70, 110] }],
      objects: barsAndText,
    });
    expect(labels(container)).toEqual(['86', '75', '125']);
  });

  it('works with a Color field that splits the measure into series', () => {
    const { container } = renderVisual({
      categories: [month], seriesField: 'region',
      measures: [
        { name: 'ac', role: ['y', 'label'], group: 'North', values },
        { name: 'ac', role: ['y', 'label'], group: 'South', values: [10, 20, 30] },
      ],
      objects: barsAndText,
    });
    expect(labels(container).sort()).toEqual(['10', '125', '20', '30', '75', '86']);
  });

  it('sizes points by the measure they are drawn at', () => {
    const { container } = renderVisual({
      categories: [month], measures: [{ name: 'ac', role: ['y', 'size'], values }],
      objects: { layer1: { enabled: true, type: 'point' } },
    });
    const r = [...container.querySelectorAll('.ggpbi-point')].map(p => p.getAttribute('r') ?? p.getAttribute('d'));
    expect(new Set(r).size).toBe(3);
  });

  it('names the measure once in the tooltip', () => {
    for (const role of [['y', 'label'], ['y', 'tooltip']]) {
      const rows = hoverTooltip(renderVisual({
        categories: [month], measures: [{ name: 'ac', role, values }], objects: { layer1: { enabled: true, type: 'bar' } },
      }), '.ggpbi-bar');
      expect(rows.filter(i => i.displayName === 'ac')).toHaveLength(1);
    }
  });
});
