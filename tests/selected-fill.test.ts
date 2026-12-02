import { describe, it, expect, vi } from 'vitest';
import { ggpbi } from '../src/index';
import { renderVisual, solid } from './helpers/pbi-host';

/**
 * selectedFill: a bar layer shows its selection by colour. Selected bars
 * take the colour, the others keep theirs at full strength — the grey
 * month strip of a stock app whose tapped year turns blue — instead of
 * the default, which fades everything unselected to 30 %.
 */

const months = Array.from({ length: 36 }, (_, i) => new Date(2023, 10 + i + 1, 0));
const rows = months.map((month, i) => ({ month, v: 10 + (i % 7), __selectionId: `sid-${i}` }));
const GREY = '#C8C6C4';
const BLUE = '#416B84';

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
    get state() { return current; },
  };
}

const flush = () => new Promise(r => setTimeout(r, 0));
const tap = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

function draw(selectedFill?: string) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const manager = mockManager();
  const svg = ggpbi()
    .data(rows as any)
    .aes({ x: 'month', y: 'v' })
    .geom('bar', { color: GREY, ...(selectedFill && { selectedFill }) })
    .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
    .size(900, 300)
    .selection({ selectionManager: manager as any })
    .renderTo(container);
  return { svg, manager };
}

const look = (b: Element) => ({
  fill: b.getAttribute('fill'),
  opacity: (b as SVGElement).style.opacity || '1',
});
const in2025 = (i: number) => months[i].getFullYear() === 2025;

describe('selectedFill on a bar layer', () => {
  it('a tapped year turns its bars blue; the others stay grey, not faded', async () => {
    const { svg } = draw(BLUE);
    const year = Array.from(svg.querySelectorAll('.ggpbi-period-label')).find(l => l.textContent === '2025')!;
    tap(year);
    await flush();
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar'));
    expect(bars).toHaveLength(36);
    bars.forEach((b, i) => {
      expect(look(b), `bar ${i}`).toEqual({ fill: in2025(i) ? BLUE : GREY, opacity: '1' });
    });
  });

  it('tapping again brings every bar back to grey', async () => {
    const { svg } = draw(BLUE);
    const year = Array.from(svg.querySelectorAll('.ggpbi-period-label')).find(l => l.textContent === '2025')!;
    tap(year);
    await flush();
    tap(year);
    await flush();
    for (const b of svg.querySelectorAll('.ggpbi-bar')) expect(look(b)).toEqual({ fill: GREY, opacity: '1' });
  });

  it('a tapped single bar turns blue on its own', async () => {
    const { svg } = draw(BLUE);
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar'));
    tap(bars[5]);
    await flush();
    bars.forEach((b, i) => expect(look(b).fill, `bar ${i}`).toBe(i === 5 ? BLUE : GREY));
  });

  it('without it the selection still fades the rest (the default)', async () => {
    const { svg } = draw();
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar'));
    const own = bars.map(b => Number((b as SVGElement).style.opacity || b.getAttribute('opacity') || 1));
    const year = Array.from(svg.querySelectorAll('.ggpbi-period-label')).find(l => l.textContent === '2025')!;
    tap(year);
    await flush();
    bars.forEach((b, i) => {
      expect(b.getAttribute('fill')).toBe(GREY);
      const shown = Number((b as SVGElement).style.opacity || b.getAttribute('opacity') || 1);
      expect(shown, `bar ${i}`).toBeCloseTo(in2025(i) ? own[i] : own[i] * 0.3, 6);
    });
  });
});

describe('on the shared selection look', () => {
  function drawWith(geom: Record<string, unknown>, selection: Record<string, unknown> = {}) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    return ggpbi()
      .data(rows as any)
      .aes({ x: 'month', y: 'v' })
      .geom('bar', { color: GREY, selectedFill: BLUE, ...geom })
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
      .size(900, 300)
      .selection({ selectionManager: mockManager() as any, ...selection })
      .renderTo(container);
  }
  const yearLabel = (svg: SVGSVGElement, y: string) =>
    Array.from(svg.querySelectorAll('.ggpbi-period-label')).find(l => l.textContent === y)!;
  const fullLook = (b: Element) => ({
    fill: b.getAttribute('fill'),
    stroke: b.getAttribute('stroke'),
    strokeWidth: b.getAttribute('stroke-width'),
    opacity: (b as SVGElement).style.opacity,
    opacityAttr: b.getAttribute('opacity'),
  });

  it('the grey style leaves them in their own colour too', async () => {
    const svg = drawWith({}, { style: 'grey' });
    tap(yearLabel(svg, '2025'));
    await flush();
    Array.from(svg.querySelectorAll('.ggpbi-bar')).forEach((b, i) => {
      expect(look(b), `bar ${i}`).toEqual({ fill: in2025(i) ? BLUE : GREY, opacity: '1' });
    });
  });

  it("a bar's own alpha and outline stay through select and clear", async () => {
    const svg = drawWith({ alpha: 0.6, stroke: '#605E5C', strokeWidth: 1 });
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar'));
    const before = bars.map(fullLook);
    const year = yearLabel(svg, '2025');
    tap(year);
    await flush();
    bars.forEach((b, i) => {
      expect(fullLook(b), `bar ${i}`).toEqual({ ...before[i], fill: in2025(i) ? BLUE : GREY });
    });
    tap(year);
    await flush();
    expect(bars.map(fullLook)).toEqual(before);
  });
});

describe('in the Power BI visual', () => {
  it('Layer → Selected bar color reaches the bars', () => {
    const { container } = renderVisual({
      width: 900, height: 300,
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Orders', values: rows.map(r => r.v) }],
      objects: {
        layer1: { enabled: true, type: 'bar', yField: 'y1', fill: solid(GREY), selectedFill: solid(BLUE) },
      },
    });
    const bars = Array.from(container.querySelectorAll('.ggpbi-bar'));
    expect(bars.length).toBe(36);
    for (const b of bars) expect(b.getAttribute('data-selected-fill')).toBe(BLUE);
  });
});
