/**
 * Business charts with the numbers real reports hold: thousands, decimals,
 * float noise, values wider than their column, only negative values,
 * segments on both sides of zero, bars, long titles and long names.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderVisual } from './helpers/pbi-host';
import { Selection } from '../src/selection';
import { valueLabelTexts } from '../src/value-labels';

const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEAR = [653, 1040, 737, 298, 898, 512, 777, 930, 610, 1201, 845, 990];
type Objects = Record<string, Record<string, unknown>>;

const columns = (x: unknown[], values: Array<number | null>, objects: Objects = {}, size: { width?: number; height?: number; locale?: string } = {}) =>
  renderVisual({
    categories: [{ name: 'Month', role: 'x', values: x }],
    measures: [{ name: 'Sales', role: ['y', 'label'], values }],
    objects: {
      layer1: { enabled: true, type: 'bar' },
      layer2: { enabled: true, type: 'text' },
      legend: { show: false },
      ...objects,
      theme: { preset: 'business', ...objects.theme },
    },
    width: 420, height: 260, ...size,
  }).container;

const stacked = (cells: number[][], text: Record<string, unknown> = {}) => {
  const x: string[] = [], s: string[] = [], v: number[] = [];
  cells.forEach((row, i) => row.forEach((n, j) => { x.push(`Q${i + 1}`); s.push('ABC'[j]); v.push(n); }));
  return renderVisual({
    categories: [{ name: 'Quarter', role: 'x', values: x }, { name: 'Series', role: 'fill', values: s }],
    measures: [{ name: 'Revenue', role: ['y', 'label'], values: v }],
    objects: {
      layer1: { enabled: true, type: 'bar', position: 'stack' },
      layer2: { enabled: true, type: 'text', position: 'stack', ...text },
      theme: { preset: 'business' },
    },
    width: 420, height: 260,
  }).container;
};

const bars = (names: string[], values: number[], objects: Objects = {}, width = 420) => renderVisual({
  categories: [{ name: 'Unit', role: 'y', values: names }],
  measures: [{ name: 'Sales', role: ['x', 'label'], values }],
  objects: {
    layer1: { enabled: true, type: 'bar' }, layer2: { enabled: true, type: 'text' },
    ...objects, theme: { preset: 'business', ...objects.theme },
  },
  width, height: 240,
}).container;

const num = (e: Element | null, a: string) => Number(e!.getAttribute(a));
const texts = (c: HTMLElement, sel = '.ggpbi-text') => Array.from(c.querySelectorAll(sel)).map(t => t.textContent);
const shiftY = (e: Element | null) => Number(/translate\([-\d.]+,\s*([-\d.]+)\)/.exec(e!.getAttribute('transform')!)![1]);
const panelHeight = (c: HTMLElement) => num(c.querySelector('rect.ggpbi-panel'), 'height');
const shown = (e: Element | null) => e !== null && (e as SVGElement).style.display !== 'none';
const NB = '\u00A0';

describe('value labels are written as numbers', () => {
  it('groups thousands with the space of the preset', () => {
    expect(texts(columns(M.slice(0, 3), [653, 1040, 12040]))).toEqual(['653', `1${NB}040`, `12${NB}040`]);
  });

  it('takes the decimal mark of the report language and one number of decimals per layer', () => {
    expect(texts(columns(M.slice(0, 3), [1653.5, 12040, -2298], {}, { locale: 'de-AT' })))
      .toEqual([`1${NB}653,5`, `12${NB}040,0`, `-2${NB}298,0`]);
  });

  it('shows no float noise and no endless fractions', () => {
    expect(valueLabelTexts([0.1 + 0.2, 1 / 3, 1234.567891, 5], { locale: 'en-US' })).toEqual(['0.30', '0.33', '1,234.57', '5.00']);
  });

  it('keeps three significant digits of small values', () => {
    expect(valueLabelTexts([0.123, 0.0456], { locale: 'en-US' })).toEqual(['0.123', '0.046']);
    expect(valueLabelTexts([0.01234, 0.02], { locale: 'en-US' })).toEqual(['0.0123', '0.0200']);
  });

  it('never writes minus zero', () => {
    expect(valueLabelTexts([-0.001, 25.5], { locale: 'en-US' })).toEqual(['0.0', '25.5']);
  });

  it('leaves blanks blank', () => {
    expect(texts(columns(M.slice(0, 3), [5, null, 7]))).toEqual(['5', '7']);
  });

  it('a label template in the report wins', () => {
    const c = columns(M.slice(0, 2), [1653.5, 12040], { layer2: { enabled: true, type: 'text', labelTemplate: '{y}' } });
    expect(texts(c)).toEqual(['1653.5', '12040']);
  });

  it('text labels stay as they are', () => {
    const c = renderVisual({
      categories: [{ name: 'Month', role: 'x', values: ['Jan', 'Feb'] }],
      measures: [{ name: 'Sales', values: [1000, 2000] }, { name: 'Note', role: 'label', values: ['2024', 'n/a'] }],
      objects: { layer1: { enabled: true, type: 'bar' }, layer2: { enabled: true, type: 'text', yField: 'y1' }, theme: { preset: 'business' } },
    }).container;
    expect(texts(c)).toEqual(['2024', 'n/a']);
  });

  it('other presets keep plain numbers, without float noise', () => {
    const c = columns(M.slice(0, 2), [1040, 0.1 + 0.2], { theme: { preset: 'grey' } });
    expect(texts(c)).toEqual(['1040', '0.3']);
  });
});

describe('values wider than their column', () => {
  const wide = () => columns(M, YEAR.map(v => v * 1234));

  it('a value never floats more than a line above its own column', () => {
    const c = wide();
    const rects = Array.from(c.querySelectorAll('.ggpbi-layer-bar rect'));
    const labels = Array.from(c.querySelectorAll('.ggpbi-text'));
    expect(labels.length).toBeGreaterThan(0);
    for (const t of labels) {
      const own = rects.find(r => num(r, 'x') <= num(t, 'x') && num(t, 'x') <= num(r, 'x') + num(r, 'width'))!;
      expect(num(own, 'y') - num(t, 'y'), t.textContent!).toBeLessThanOrEqual(12.5);
    }
  });

  it('no two values cover each other; the highest one is there', () => {
    const c = wide();
    const boxes = Array.from(c.querySelectorAll('.ggpbi-text')).map(t => {
      const w = t.textContent!.length * 12 * 0.5;
      return { s: t.textContent, x0: num(t, 'x') - w / 2, x1: num(t, 'x') + w / 2, y: num(t, 'y') };
    });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b =>
      expect(a.x0 < b.x1 && b.x0 < a.x1 && Math.abs(a.y - b.y) < 10, `${a.s} / ${b.s}`).toBe(false)));
    expect(boxes.map(b => b.s)).toContain(`1${NB}482${NB}034`);
  });

  it('values that fit are all there', () => {
    expect(texts(columns(M, YEAR))).toHaveLength(12);
  });
});

describe('the category axis on the zero line', () => {
  it('only negative values: the line is at zero, on top, with the names above it', () => {
    const c = columns(M.slice(0, 4), [-653, -1040, -737, -298]);
    const zero = num(c.querySelector('.ggpbi-axis-x-zero'), 'y1');
    const bar = num(c.querySelector('.ggpbi-layer-bar rect'), 'y');
    expect(zero).toBeCloseTo(bar, 3);
    expect(texts(c, '.ggpbi-axis-label-above')).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
    // Room for a line of names between the panel's top and the zero line.
    expect(zero).toBeGreaterThanOrEqual(12);
    expect(shown(c.querySelector('.ggpbi-axis-x .domain'))).toBe(false);
  });

  it('segments on both sides of zero: the names go below the panel, the line stays at zero', () => {
    const c = stacked([[300, -100], [200, 50]]);
    const h = panelHeight(c);
    expect(num(c.querySelector('.ggpbi-axis-x-zero'), 'y1')).toBeLessThan(h - 5);
    expect(shiftY(c.querySelector('.ggpbi-axis-x'))).toBeCloseTo(h, 3);
    expect(c.querySelector('.ggpbi-axis-label-above')).toBeNull();
  });

  const dates = [10, 11, 0, 1].map((m, i) => new Date(2024 + (i > 1 ? 1 : 0), m, 1));
  it('a year over a negative column goes below the panel', () => {
    const c = columns(dates, [500, 600, -400, 300]);
    const year = c.querySelector('.ggpbi-period-label:not(.ggpbi-period-month)')!;
    expect(year.textContent).toBe('2025');
    const y = shiftY(c.querySelector('.ggpbi-axis-x')) + num(year, 'y') + shiftY(year);
    expect(y).toBeGreaterThanOrEqual(panelHeight(c));
  });

  it('a year over positive columns stays under its month', () => {
    const c = columns(dates, [500, -600, 400, 300]);
    expect(c.querySelector('.ggpbi-period-label:not(.ggpbi-period-month)')!.getAttribute('transform')).toBeNull();
  });

  it('bars: the line stands at zero between left and right, not under the bars', () => {
    const c = bars(['North', 'South', 'West'], [653, -240, 390]);
    const line = c.querySelector('.ggpbi-axis-y-zero');
    expect(num(line, 'x1')).toBe(num(line, 'x2'));
    const positive = Array.from(c.querySelectorAll('.ggpbi-layer-bar rect')).map(r => num(r, 'x'));
    expect(num(line, 'x1')).toBeCloseTo(Math.max(...positive), 3);
    expect(shown(c.querySelector('.ggpbi-axis-x .domain'))).toBe(false);
  });

  it('bars without negative values: the line stands at the left', () => {
    const c = bars(['North', 'South'], [653, 240]);
    expect(num(c.querySelector('.ggpbi-axis-y-zero'), 'x1')).toBeCloseTo(num(c.querySelector('.ggpbi-layer-bar rect'), 'x'), 3);
  });

  it('bars: X axis line off in the report takes the line away', () => {
    expect(bars(['North'], [1], { theme: { axisLineX: false } }).querySelector('.ggpbi-axis-y-zero')).toBeNull();
  });
});

describe('stacked values stand in the middle of their segment', () => {
  const at = (c: HTMLElement) => {
    const r = c.querySelector('.ggpbi-layer-bar rect')!;
    return (num(c.querySelector('.ggpbi-text'), 'y') - num(r, 'y')) / num(r, 'height');
  };
  it('by itself', () => expect(at(stacked([[300, 200]]))).toBeCloseTo(0.5, 2));
  it('until the report sets the position', () => expect(at(stacked([[300, 200]], { stackVjust: 1 }))).toBeCloseTo(0, 2));
});

describe('long text stays inside the chart', () => {
  const title = '**Sales by business unit and distribution channel** in thousands of euros\nJan..Jun 2026 AC';
  const lines = (c: HTMLElement) => texts(c, '.ggpbi-title-line');

  it('a title line wraps at spaces and loses nothing', () => {
    const c = columns(M.slice(0, 3), [1, 2, 3], { theme: { title } }, { width: 300 });
    expect(lines(c).length).toBeGreaterThan(2);
    expect(lines(c).join(' ')).toBe('Sales by business unit and distribution channel in thousands of euros Jan..Jun 2026 AC');
    for (const l of lines(c)) expect(l!.length * 6).toBeLessThanOrEqual(300);
  });

  it('bold goes on over the break, and only the measure is bold', () => {
    const c = columns(M.slice(0, 3), [1, 2, 3], { theme: { title } }, { width: 300 });
    const bold = Array.from(c.querySelectorAll('.ggpbi-title-line tspan[font-weight="bold"]')).map(t => t.textContent!.trim()).join(' ');
    expect(bold).toBe('Sales by business unit and distribution channel');
  });

  it('a wrapped first line does not make the second line the measure', () => {
    const c = columns(M.slice(0, 3), [1, 2, 3], { theme: { title: 'Sales by business unit and distribution channel and region\nJan..Jun 2026 AC' } }, { width: 260 });
    const last = Array.from(c.querySelectorAll('.ggpbi-title-line')).pop()!;
    expect(last.textContent).toBe('Jan..Jun 2026 AC');
    expect(last.querySelector('[font-weight="bold"]')).toBeNull();
  });

  it('a title that fits keeps its lines', () => {
    expect(lines(columns(M.slice(0, 3), [1, 2, 3], { theme: { title: '**Sales** in k\nJan..Mar AC' } }))).toEqual(['Sales in k', 'Jan..Mar AC']);
  });

  it('a long category name of a bar wraps', () => {
    const c = bars(['North', 'A very long business unit name indeed'], [5, 8], {}, 320);
    const tick = Array.from(c.querySelectorAll('.ggpbi-axis-y .tick text')).find(t => t.textContent!.startsWith('A very'))!;
    const parts = Array.from(tick.querySelectorAll('tspan')).map(t => t.textContent);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(' ')).toBe('A very long business unit name indeed');
  });

  it('a wrapped name still selects its category on click', () => {
    const name = 'A very long business unit name indeed';
    const c = bars(['North', name], [5, 8], {}, 320);
    const text = c.querySelector('.ggpbi-axis-y .tick text[data-level]')!;
    expect(text.getAttribute('data-level')).toBe(name);
    const select = vi.spyOn(Selection.prototype, 'toggleValueGroup');
    text.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(select.mock.calls[0][0]).toHaveLength(1);
    expect(Object.values(select.mock.calls[0][0][0])).toContain(name);
    select.mockRestore();
  });

  it('one word too long for the room ends in an ellipsis and keeps its full name', () => {
    const word = 'Donaudampfschifffahrtsgesellschaftskapitaen';
    const c = bars(['North', word], [5, 8], {}, 260);
    const tick = Array.from(c.querySelectorAll('.ggpbi-axis-y .tick')).find(t => t.textContent!.includes('Donau'))!;
    expect(tick.querySelector('text')!.textContent).toMatch(/^Donau.*…$/);
    expect(tick.querySelector('title')!.textContent).toBe(word);
  });

  it('the last category name under the columns moves in instead of being cut', () => {
    const names = Array.from({ length: 24 }, (_, i) => `Cost centre ${i + 1}`);
    const c = columns(names, [...YEAR, ...YEAR], {}, { width: 520 });
    const ticks = Array.from(c.querySelectorAll('.ggpbi-axis-x .tick'));
    const last = ticks[ticks.length - 1];
    const left = Number(/translate\(([-\d.]+)/.exec(c.querySelector('svg > g[transform]')!.getAttribute('transform')!)![1]);
    const centre = left + Number(/translate\(([-\d.]+)/.exec(last.getAttribute('transform')!)![1]) + Number(last.querySelector('text')!.getAttribute('dx') ?? 0);
    expect(centre + 'Cost centre 24'.length * 12 * 0.5 / 2).toBeLessThanOrEqual(520);
  });
});
