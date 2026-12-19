/**
 * Power BI draws a report page while it is still hidden. Text then has no
 * size in the DOM (every rect is 0×0, as in jsdom), and the axis kept all
 * of its labels, one on top of the other.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { renderVisual } from './helpers/pbi-host';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SALES = [86, 75, 97, 92, 93, 110, 104, 85, 99, 106, 101, 125];

function shown(container: HTMLElement, axis: 'x' | 'y'): string[] {
  return [...container.querySelectorAll<SVGTextElement>(`.ggpbi-axis-${axis} text`)]
    .filter(t => t.style.display !== 'none')
    .map(t => t.textContent ?? '');
}

function columns(x: unknown[], values: number[], width: number, preset = 'business') {
  return renderVisual({
    categories: [{ name: 'Month', role: 'x', values: x }],
    measures: [{ name: 'Sales', values }],
    objects: { layer1: { enabled: true, type: 'bar', yField: 'y1' }, theme: { preset } },
    width, height: 260,
  }).container;
}

afterEach(() => { document.body.innerHTML = ''; });

describe('axis labels of a chart drawn while hidden', () => {
  it.each(['business', 'grey'])('thins out names that would overlap (%s)', preset => {
    const names = shown(columns(MONTHS, SALES, 160, preset), 'x');
    expect(names.length).toBeGreaterThan(2);
    expect(names.length).toBeLessThan(12);
    expect(names[0]).toBe('Jan');
    expect(names[names.length - 1]).toBe('Dec');
  });

  it('keeps every name where there is room', () => {
    expect(shown(columns(MONTHS, SALES, 600), 'x')).toEqual(MONTHS);
  });

  it('thins out names down the side', () => {
    const units = Array.from({ length: 40 }, (_, i) => `Unit ${i + 1}`);
    const { container } = renderVisual({
      categories: [{ name: 'Unit', role: 'y', values: units }],
      measures: [{ name: 'Sales', role: 'x', values: units.map((_, i) => i + 1) }],
      objects: { layer1: { enabled: true, type: 'bar' }, theme: { preset: 'business' } },
      width: 300, height: 200,
    });
    const names = shown(container, 'y');
    expect(names.length).toBeGreaterThan(2);
    expect(names.length).toBeLessThan(40);
  });

  it('keeps the year row under the month names', () => {
    const dates = Array.from({ length: 12 }, (_, i) => new Date(2025, 6 + i, 1));
    const names = shown(columns(dates, SALES, 600), 'x');
    expect(names.some(n => n.includes('2026'))).toBe(true);
    expect(names.length).toBeGreaterThanOrEqual(12);
  });

  it('names above a zero line do not count as the same row', () => {
    const mixed = SALES.map((v, i) => (i % 2 ? -v : v));
    expect(shown(columns(MONTHS, mixed, 420), 'x')).toEqual(MONTHS);
  });
});
