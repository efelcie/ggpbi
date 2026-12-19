import { describe, it, expect } from 'vitest';
import { renderVisual, solid } from './helpers/pbi-host';

/**
 * End labels stay below the title: a flat line at the top of the panel
 * (Business charts preset, scale from 0) with a year-end value near its left edge
 * has no free spot above its point and none ending at it; the label then
 * starts at the point, and never reaches up into the title.
 */

// 12 month-ends, Nov 2025 .. Oct 2026. Invented: flat around 900k.
const months = Array.from({ length: 12 }, (_, i) => new Date(2025, 10 + i + 1, 0));
const values = months.map((_, i) => 912_915 + i * 965);

function draw() {
  const { container } = renderVisual({
    width: 388, height: 232,
    categories: [{ name: 'Month', role: 'x', values: months }],
    measures: [
      { name: 'LTM', values },
      { name: 'Title', role: 'text', values: months.map(() => 'Invoiced Rent LTM in EUR') },
    ],
    objects: {
      layer1: {
        enabled: true, type: 'line', yField: 'y1', fill: solid('#404040'), size: 1.94,
        endPoint: true, endLabel: true, endMarksAt: 'both', labelTemplate: '{y:,.0f}',
      },
      theme: {
        preset: 'business', subtitle: 'off', baseSize: 10.99, axisTextSize: 7.76, axisTextPadding: 3.23,
        gridX: false, gridY: false, ticks: false, endRoom: 97, title: '{Title}',
      },
      scaleX: { label: ' ', dateFormat: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' },
      scaleY: { label: ' ', position: 'right', showLabels: false, min: '0' },
    },
  });
  return container;
}

describe('end labels and the title', () => {
  it('every end label stays below the title and inside the panel on the left', () => {
    const container = draw();
    const labels = Array.from(container.querySelectorAll('.ggpbi-end-label'));
    expect(labels).toHaveLength(2);
    for (const t of labels) {
      const fs = parseFloat(t.getAttribute('font-size')!);
      const top = Number(t.getAttribute('y')) + fs * 0.2 - fs;
      // the outer plot margin (2 x halfLine) is the most a label may reach up
      expect(top).toBeGreaterThanOrEqual(-10.99 - 0.01);
      const x = Number(t.getAttribute('x'));
      const anchor = t.getAttribute('text-anchor');
      const w = (t.textContent ?? '').length * fs * 0.58;
      const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
      expect(x0).toBeGreaterThanOrEqual(-0.01);
    }
  });
});

/** The box a label takes, from its text attributes (the width as placement estimates it). */
function boxOf(t: Element) {
  const fs = parseFloat(t.getAttribute('font-size')!);
  const x = Number(t.getAttribute('x'));
  const y1 = Number(t.getAttribute('y')) + fs * 0.2;
  const w = (t.textContent ?? '').length * fs * 0.58;
  const anchor = t.getAttribute('text-anchor');
  const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
  return { x0, x1: x0 + w, y0: y1 - fs, y1 };
}

describe('crowded line ends', () => {
  it('every end label finds an empty place of its own, tied to its point by a leader', () => {
    // Six lines ending within a hair of each other: the spots beside the
    // end hold one label each, the others look further out.
    const ys = [400, 401, 402, 403, 404, 405];
    const { container } = renderVisual({
      width: 260, height: 70,
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: ys.map((base, k) => ({ name: `L${k}`, values: months.map((_, i) => base + i * 0.1) })),
      objects: Object.fromEntries(ys.map((_, k) => [`layer${k + 1}`, {
        enabled: true, type: 'line', yField: `y${k + 1}`, fill: solid('#404040'),
        endPoint: true, endLabel: true, labelTemplate: `{y:,.1f}`,
      }])),
    });
    const labels = Array.from(container.querySelectorAll('.ggpbi-end-label')).map(boxOf);
    expect(labels).toHaveLength(6);
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i], b = labels[j];
        const overlap = a.x0 < b.x1 - 0.5 && a.x1 > b.x0 + 0.5 && a.y0 < b.y1 - 0.5 && a.y1 > b.y0 + 0.5;
        expect(overlap, `labels ${i} and ${j} overlap`).toBe(false);
      }
    }
    expect(container.querySelectorAll('.ggpbi-end-leader').length).toBeGreaterThan(0);
  });
});
