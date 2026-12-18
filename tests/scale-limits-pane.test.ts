/**
 * Min / Max on the X and Y Axis cards — ggplot2 limits = c(min, max) in
 * the Format Pane (#352). Empty is automatic; one end may stay empty.
 */
import { describe, it, expect } from 'vitest';
import { renderVisual, type HarnessUpdate } from './helpers/pbi-host';
import { parseScaleLimit, resolveLimits } from '../src/scales';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { specToR } from '../src/r-codegen';
import type { PlotSpec } from '../src/types';

describe('parseScaleLimit — the text of a Min/Max slice', () => {
  it('reads plain numbers, a comma as decimal separator and surrounding spaces', () => {
    expect(parseScaleLimit('0')).toBe(0);
    expect(parseScaleLimit(' 1,5 ')).toBe(1.5);
    expect(parseScaleLimit('-20.25')).toBe(-20.25);
  });

  it('anything else is automatic', () => {
    for (const t of ['', '  ', 'NA', 'abc', '1.000.000', '1e3x', undefined, null]) {
      expect(parseScaleLimit(t), String(t)).toBeUndefined();
    }
  });
});

describe('resolveLimits', () => {
  it('drops both ends when min is not below max', () => {
    expect(resolveLimits(100, 0)).toEqual({});
    expect(resolveLimits(5, 5)).toEqual({});
  });

  it('keeps a single end (ggplot2 c(0, NA))', () => {
    expect(resolveLimits(0, undefined)).toEqual({ min: 0 });
    expect(resolveLimits(undefined, 200)).toEqual({ max: 200 });
    expect(resolveLimits(0, 200)).toEqual({ min: 0, max: 200 });
  });
});

// Invented monthly actuals.
const bars = (scaleY?: Record<string, unknown>): HarnessUpdate => ({
  categories: [{ name: 'Month', role: 'x', values: ['Jan', 'Feb', 'Mar'] }],
  measures: [{ name: 'AC', values: [40, 55, 120] }],
  objects: { layer1: { enabled: true, type: 'bar' }, ...(scaleY && { scaleY }) },
});

const yTicks = (container: HTMLElement): number[] =>
  Array.from(container.querySelectorAll('.ggpbi-axis-y .tick text'))
    .map(t => Number(String(t.textContent).replace(/[^\d.-]/g, '')));

/** Height of the bar for `value` relative to the tallest possible bar. */
const barHeights = (container: HTMLElement): number[] =>
  Array.from(container.querySelectorAll('.ggpbi-bar')).map(b => parseFloat(b.getAttribute('height')!));

describe('Y Axis card: Min and Max', () => {
  it('Min 0 and Max 200: the axis runs from 0 to 200', () => {
    const { container } = renderVisual(bars({ min: '0', max: '200' }));
    const ticks = yTicks(container);
    expect(Math.min(...ticks)).toBe(0);
    expect(Math.max(...ticks)).toBe(200);
    // The 120 bar fills 120/200 of the panel; the 40 bar a third of it.
    const [h40, , h120] = barHeights(container);
    expect(h40 / h120).toBeCloseTo(40 / 120, 6);
  });

  it('Max alone: the 120 bar is 60 % of the 200 axis', () => {
    const a = barHeights(renderVisual(bars({ max: '200' })).container);
    const b = barHeights(renderVisual(bars({ max: '400' })).container);
    // Twice the max halves every bar.
    expect(b[2] / a[2]).toBeCloseTo(0.5, 6);
  });

  it('empty and nonsense are automatic', () => {
    const auto = barHeights(renderVisual(bars()).container);
    expect(barHeights(renderVisual(bars({ min: '', max: 'abc' })).container)).toEqual(auto);
  });

  it('Min not below Max is ignored', () => {
    const auto = barHeights(renderVisual(bars()).container);
    expect(barHeights(renderVisual(bars({ min: '200', max: '100' })).container)).toEqual(auto);
  });
});

describe('X Axis card on a date field', () => {
  it('Min and Max are ignored: the line still spans the panel', () => {
    const update = (scaleX?: Record<string, unknown>): HarnessUpdate => ({
      categories: [{
        name: 'Date', role: 'x',
        values: [new Date(2024, 0, 1), new Date(2024, 1, 1), new Date(2024, 2, 1)],
      }],
      measures: [{ name: 'AC', values: [40, 55, 120] }],
      objects: { layer1: { enabled: true, type: 'line' }, ...(scaleX && { scaleX }) },
    });
    const pathOf = (u: HarnessUpdate) =>
      renderVisual(u).container.querySelector('.ggpbi-line')?.getAttribute('d');
    expect(pathOf(update({ min: '5', max: '10' }))).toBe(pathOf(update()));
  });
});

describe('write-back and code', () => {
  const base: PlotSpec = {
    data: [{ m: 'a', ac: 1 }],
    aes: { x: 'm', y: 'ac' },
    layers: [{ geom: { type: 'col' } }],
  };
  const writeback = (code: string, live: PlotSpec = base) => {
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('unreachable');
    return computePaneWriteback(parsed.patch, live, applyCodeEdit(live, parsed.patch), {});
  };
  const props = (r: ReturnType<typeof writeback>, o: string) =>
    r.instances.find(i => i.objectName === o)?.properties;

  it('limits from the code views land in the Min / Max slices', () => {
    const r = writeback("ggpbi().aes({ x: 'm', y: 'ac' }).geom('col').scale({ y: { min: 0, max: 200 } })");
    expect(props(r, 'scaleY')).toMatchObject({ min: '0', max: '200' });
    expect(r.residual).toBe(false);
  });

  it('a limit the edit removed reverts to empty', () => {
    const live: PlotSpec = { ...base, scales: { y: { min: 0, max: 200 } } };
    const r = writeback("ggpbi().aes({ x: 'm', y: 'ac' }).geom('col').scale({ y: { min: 0 } })", live);
    expect(props(r, 'scaleY')).toMatchObject({ min: '0', max: '' });
  });

  it('the R view writes limits = c(0, NA) for Min alone', () => {
    const spec: PlotSpec = { ...base, scales: { y: { min: 0 } } };
    expect(specToR(spec)).toContain('limits = c(0, NA)');
  });
});
