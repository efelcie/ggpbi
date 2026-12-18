/**
 * Layers 4 to 6: set in the report file (or the code editor), drawn like
 * the first three, and shown in the Format Pane only while they are on.
 *
 * The chart behind it: two lines and a dashed baseline in one panel, bars
 * per month in a second — one layer more than the three cards allow.
 */
import { describe, it, expect } from 'vitest';
import { GgpbiFormattingSettings, LAYER_COUNT } from '../src/formatting-settings';
import { renderVisual, solid } from './helpers/pbi-host';

const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(2024, i + 1, 0)));

describe('layers 4 to 6', () => {
  it('a report can hold six layers', () => {
    const s = new GgpbiFormattingSettings();
    expect(LAYER_COUNT).toBe(6);
    expect(s.layers.map(l => l.name)).toEqual(['layer1', 'layer2', 'layer3', 'layer4', 'layer5', 'layer6']);
    expect(s.layers.map(l => l.enabled.value)).toEqual([true, false, false, false, false, false]);
  });

  it('the pane shows a later layer card only while that layer is on', () => {
    const s = new GgpbiFormattingSettings();
    s.updateCardVisibility();
    expect(s.layers.map(l => l.visible)).toEqual([true, true, true, false, false, false]);
    s.layer4.enabled.value = true;
    s.updateCardVisibility();
    expect(s.layers.map(l => l.visible)).toEqual([true, true, true, true, false, false]);
  });

  it('draws a fourth layer from the fourth Y field', () => {
    const month: Date[] = [];
    const panel: string[] = [];
    const y: Array<Array<number | null>> = [[], [], [], []];
    months.forEach((m, i) => {
      month.push(m, m);
      panel.push('LTM', 'Per month');
      y[0].push(1_000_000 + i * 10_000, null); // total, line
      y[1].push(560_000, null); // guaranteed part, faint line
      y[2].push(930_000, null); // baseline, dashed
      y[3].push(null, 60_000 + i * 500); // per month, bars
    });
    const { container } = renderVisual({
      categories: [
        { name: 'Month End', role: 'x', values: month },
        { name: 'Panel', role: 'facet', values: panel },
      ],
      measures: [
        { name: 'Total LTM', values: y[0] },
        { name: 'Guaranteed LTM', values: y[1] },
        { name: 'Prior year', values: y[2] },
        { name: 'Per month', values: y[3] },
      ],
      objects: {
        layer1: { enabled: true, type: 'line', yField: 'y1', size: 2, fill: solid('#416B84') },
        layer2: { enabled: true, type: 'line', yField: 'y2', size: 2, fill: solid('#C8C6C4') },
        layer3: { enabled: true, type: 'line', yField: 'y3', size: 1, lineStyle: 'dashed', fill: solid('#8A8886') },
        layer4: { enabled: true, type: 'bar', yField: 'y4', fill: solid('#C8C6C4') },
        facet: { columns: 1, freeY: true },
      },
    });
    const svg = container.querySelector('svg');
    expect(svg, container.textContent ?? '').not.toBeNull();
    const strokes = Array.from(svg!.querySelectorAll('.ggpbi-layer-line path:not(.ggpbi-hit)'))
      .map(p => p.getAttribute('stroke'));
    expect(strokes).toEqual(['#416B84', '#C8C6C4', '#8A8886']);
    expect(Array.from(svg!.querySelectorAll('.ggpbi-bar')).map(b => b.getAttribute('fill')))
      .toEqual(Array(6).fill('#C8C6C4'));
  });
});
