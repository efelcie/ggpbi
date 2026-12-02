import { describe, it, expect, vi } from 'vitest';
import { ggpbi, themeMinimal } from '../src/index';

/**
 * The guide's "stock-app chart in one visual" recipe (docs/guide.md, The
 * Power BI Look), run as written: an LTM line with year-end values, a
 * dotted reference, years centred over their months and a month strip
 * whose tapped year turns blue — nothing else changes on a tap.
 */

// 36 month-ends, Nov 2023 .. Oct 2026. Invented values.
const months = Array.from({ length: 36 }, (_, i) => new Date(2023, 10 + i + 1, 0));
const rows: Array<Record<string, unknown>> = [];
months.forEach((month, i) => {
  const ltm = 6.6e6 + i * 0.1e6;
  rows.push({ month, panel: 'LTM', ltm, ref: 9.0e6, __selectionId: `ltm-${i}` });
  rows.push({ month, panel: 'Month', perMonth: 3.3e5 + (i % 6) * 2e4, __selectionId: `pm-${i}` });
});

function mockManager() {
  let current: string[] = [];
  return {
    select: vi.fn((ids: string | string[], multi: boolean) => {
      const arr = Array.isArray(ids) ? ids : [ids];
      if (!multi && arr.length === current.length && arr.every(id => current.includes(id))) current = [];
      else current = [...arr];
      return Promise.resolve([...current]);
    }),
    clear: vi.fn(() => { current = []; return Promise.resolve(); }),
  };
}

function drawRecipe() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const svg = ggpbi()
    .data(rows as any)                     // month, panel, ltm, ref, perMonth
    .aes({ x: 'month', y: 'ltm' })
    .layer({ geom: { type: 'line', color: '#8A8886', size: 1, linetype: 'dotted' }, aes: { y: 'ref' } })
    .layer({ geom: { type: 'line', color: '#416B84', size: 2, endPoint: true, endLabel: true, endMarksAt: 'yearEnds' }, aes: { y: 'ltm' } })
    .layer({ geom: { type: 'bar', color: '#C8C6C4', selectedFill: '#416B84' }, aes: { y: 'perMonth' } })
    .facet({ wrap: 'panel', ncol: 1, freeY: true, heights: [118, 20], strips: false, rowAxes: ['xy', 'none'] })
    .scale({
      x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period', labelColor: '#8A8886' },
      y: { position: 'right', labels: 'compact', labelDecimals: 1, labelColor: '#416B84' },
    })
    .theme({ ...themeMinimal(), gridX: false, gridY: false, gridMinor: false, ticks: false })
    .labels(' ', ' ')
    .size(536, 200)
    .selection({ selectionManager: mockManager() as any })
    .renderTo(el);
  return svg;
}

describe('the stock-app chart recipe', () => {
  it('draws years, year-end values and an axis with one decimal', () => {
    const svg = drawRecipe();
    expect(Array.from(svg.querySelectorAll('.ggpbi-period-label')).map(l => l.textContent))
      .toEqual(['2023', '2024', '2025', '2026']);
    expect(Array.from(svg.querySelectorAll('.ggpbi-end-label')).map(l => l.textContent))
      .toEqual(['6.7M', '7.9M', '9.1M']);
    const ticks = Array.from(svg.querySelectorAll('.ggpbi-axis-y .tick text')).map(t => t.textContent);
    expect(ticks.length).toBeGreaterThan(1);
    for (const t of ticks) expect(t).toMatch(/^\d+\.0M$/);
    expect(svg.querySelectorAll('.ggpbi-bar')).toHaveLength(36);
  });

  it('a tap on 2025 turns its 12 bars blue and leaves everything else as it was', async () => {
    const svg = drawRecipe();
    const year = Array.from(svg.querySelectorAll('.ggpbi-period-label')).find(l => l.textContent === '2025')!;
    year.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 0));
    const fills = Array.from(svg.querySelectorAll('.ggpbi-bar')).map(b => b.getAttribute('fill'));
    expect(fills.filter(f => f === '#416B84')).toHaveLength(12);
    expect(fills.filter(f => f === '#C8C6C4')).toHaveLength(24);
    for (const el of svg.querySelectorAll('.ggpbi-bar, .ggpbi-end-point, .ggpbi-end-label, .ggpbi-layer-line path')) {
      expect((el as SVGElement).style.opacity || '1').toBe('1');
      expect(el.getAttribute('stroke') === '#ff6b00').toBe(false);
    }
  });
});
