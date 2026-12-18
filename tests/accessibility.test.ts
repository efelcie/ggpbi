import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { resolveTheme, themeDark, themeMinimal } from '../src/theme';
import { renderVisual } from './helpers/pbi-host';

const sampleData = [
  { month: 'Jan', sales: 100 },
  { month: 'Feb', sales: 200 },
  { month: 'Mar', sales: 150 },
];

describe('ARIA attributes', () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('SVG has role="img" and aria-label', () => {
    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .labels('Monat', 'Umsatz')
      .renderTo(container);

    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('Monat vs Umsatz');
  });

  it('SVG aria-label defaults to "Chart" when no labels set', () => {
    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .renderTo(container);

    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-label')).toBe('Chart');
  });

  it('geom layer group has role="list" and aria-label', () => {
    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .renderTo(container);

    const layer = container.querySelector('.ggpbi-layer-bar');
    expect(layer?.getAttribute('role')).toBe('list');
    expect(layer?.getAttribute('aria-label')).toBe('Data points');
  });

  it('bar elements have role="listitem" and tabindex', () => {
    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .renderTo(container);

    const bars = container.querySelectorAll('.ggpbi-bar');
    expect(bars.length).toBe(3);
    for (const bar of bars) {
      expect(bar.getAttribute('role')).toBe('listitem');
      expect(bar.getAttribute('tabindex')).toBe('0');
      expect(bar.getAttribute('aria-label')).toBeTruthy();
    }
  });

  it('point elements have role="listitem" and aria-label', () => {
    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('point')
      .renderTo(container);

    const points = container.querySelectorAll('.ggpbi-point');
    expect(points.length).toBe(3);
    const first = points[0];
    expect(first.getAttribute('role')).toBe('listitem');
    expect(first.getAttribute('tabindex')).toBe('0');
    expect(first.getAttribute('aria-label')).toContain('Jan');
  });

  it('text elements have role="listitem" and aria-label', () => {
    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales', label: 'month' })
      .geom('text')
      .renderTo(container);

    const texts = container.querySelectorAll('.ggpbi-text');
    expect(texts.length).toBe(3);
    for (const t of texts) {
      expect(t.getAttribute('role')).toBe('listitem');
      expect(t.getAttribute('tabindex')).toBe('0');
    }
  });
});

describe('accessible names on a time axis', () => {
  // Invented values with more digits than any axis shows.
  const wobble = (i: number) => 2 + (i % 4) + 0.14159;
  const labelsOf = (root: Element, selector: string) =>
    Array.from(root.querySelectorAll(selector)).map(el => el.getAttribute('aria-label') ?? '');
  const rawDate = /GMT|\d{2}:\d{2}:\d{2}/;
  let container: HTMLElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('a monthly bar in a German report reads its month and an axis-style value', () => {
    // Month ends Jan 2024 … Dec 2025, the way a date table hands them over.
    const months = Array.from({ length: 24 }, (_, i) => new Date(2024, i + 1, 0));
    const { container: c } = renderVisual({
      locale: 'de-DE',
      categories: [{ name: 'Month', role: 'x', values: months }],
      measures: [{ name: 'Value', values: months.map((_, i) => wobble(i)) }],
      objects: { layer1: { enabled: true, type: 'bar' } },
    });
    const labels = labelsOf(c, '.ggpbi-bar');
    expect(labels.length).toBe(24);
    for (const l of labels) expect(l).not.toMatch(rawDate);
    // Dec 2025 is i = 23: 5.14159 on an axis of whole numbers reads "5,1",
    // one digit finer than the axis (like an end label).
    expect(labels).toContain('Dez. 2025: 5,1');
    expect(labels).toContain('Jan. 2024: 2,1');
  });

  it('a daily point reads the day, month and year', () => {
    const days = Array.from({ length: 61 }, (_, i) => new Date(2025, 10, 1 + i));
    const data = days.map((d, i) => ({ day: d, value: wobble(i) }));
    ggpbi().data(data).aes({ x: 'day', y: 'value' }).geom('point')
      .format({ locale: 'en-US' })
      .size(640, 400).renderTo(container);
    const labels = labelsOf(container, '.ggpbi-point');
    expect(labels.length).toBe(61);
    for (const l of labels) expect(l).not.toMatch(rawDate);
    // Nov 1 + 60 days = Dec 31, i = 60 → 2.14159
    expect(labels).toContain('Dec 31, 2025: 2.1');
  });

  it('a mark is read at least as finely as the data are spaced', () => {
    // Ten years of months: the axis labels whole years, but every point
    // must still say which month it is.
    const months = Array.from({ length: 120 }, (_, i) => new Date(2016, i, 1));
    const data = months.map((m, i) => ({ month: m, value: wobble(i) }));
    ggpbi().data(data).aes({ x: 'month', y: 'value' }).geom('point')
      .format({ locale: 'de-DE' })
      .size(640, 400).renderTo(container);
    const ticks = Array.from(container.querySelectorAll('.ggpbi-axis-x .tick text')).map(t => t.textContent);
    expect(ticks.every(t => /^\d{4}$/.test(t ?? ''))).toBe(true);
    const labels = labelsOf(container, '.ggpbi-point');
    expect(labels).toContain('Dez. 2025: 5,1');
    expect(labels).toContain('Jan. 2016: 2,1');
  });

  it('a pinned axis date format is what the marks read too', () => {
    const months = Array.from({ length: 24 }, (_, i) => new Date(2024, i + 1, 0));
    const data = months.map((m, i) => ({ month: m, value: wobble(i) }));
    ggpbi().data(data).aes({ x: 'month', y: 'value' }).geom('point')
      .scale({ x: { dateLabels: 'date' } })
      .format({ locale: 'de-DE' })
      .size(640, 400).renderTo(container);
    expect(labelsOf(container, '.ggpbi-point')).toContain('31.12.2025: 5,1');
  });

  it('fixed axis decimals are what the marks read too', () => {
    const months = Array.from({ length: 24 }, (_, i) => new Date(2024, i + 1, 0));
    const data = months.map((m, i) => ({ month: m, value: wobble(i) }));
    ggpbi().data(data).aes({ x: 'month', y: 'value' }).geom('point')
      .scale({ y: { labelDecimals: 2 } })
      .format({ locale: 'de-DE' })
      .size(640, 400).renderTo(container);
    const ticks = Array.from(container.querySelectorAll('.ggpbi-axis-y .tick text')).map(t => t.textContent);
    expect(ticks.every(t => /^\d,\d\d$/.test(t ?? ''))).toBe(true);
    // Two decimals like the axis (and its end labels), not "5,1".
    expect(labelsOf(container, '.ggpbi-point')).toContain('Dez. 2025: 5,10');
  });

  it('a horizontal bar reads category first, then its value like the x axis', () => {
    ggpbi()
      .data([{ k: 'North', v: 1234.5678 }, { k: 'South', v: 2345.6789 }])
      .aes({ x: 'v', y: 'k' })
      .geom('bar', { orientation: 'y' })
      .format({ locale: 'de-DE' })
      .size(640, 400).renderTo(container);
    // Not "2,345.679" (runtime locale, three decimals): the x axis runs
    // 0, 500 … 2500, so the value reads one digit finer, in tens.
    expect(labelsOf(container, '.ggpbi-bar')).toEqual(['North: 1230', 'South: 2350']);
  });

  it('a filled bar reads its share the way the percent axis prints it', () => {
    ggpbi()
      .data([{ k: 'a', g: 'p', n: 1 }, { k: 'a', g: 'q', n: 3 }])
      .aes({ x: 'k', y: 'n', fill: 'g' })
      .geom('col', { position: 'fill' })
      .scale({ y: { labels: 'percent' } })
      .format({ locale: 'en-US' })
      .size(640, 400).renderTo(container);
    // The axis runs 0 % … 100 %; the counts 1 and 3 are not on it.
    expect(labelsOf(container, '.ggpbi-bar').sort()).toEqual(['a: 25%', 'a: 75%']);
  });

  // The examples in docs/guide.md, "What a mark reads".
  it('the guide examples read as documented', () => {
    const monthly = Array.from({ length: 24 }, (_, i) => ({
      month: new Date(2024, i + 1, 0),
      value: 2 + (i % 4) + 0.14159,
    }));
    ggpbi().data(monthly).aes({ x: 'month', y: 'value' }).geom('col')
      .format({ locale: 'de-DE' }).renderTo(container);
    expect(container.querySelector('.ggpbi-bar')?.getAttribute('aria-label')).toBe('Jan. 2024: 2,1');

    const seg = document.createElement('div');
    ggpbi()
      .data([
        { a: new Date(2024, 0, 31), b: new Date(2024, 2, 31), y: 1, y2: 2 },
        { a: new Date(2024, 4, 31), b: new Date(2024, 6, 31), y: 2, y2: 3 },
      ])
      .aes({ x: 'a', y: 'y', xend: 'b', yend: 'y2' } as any).geom('segment')
      .format({ locale: 'de-DE' }).renderTo(seg);
    expect(labelsOf(seg, '.ggpbi-segment')[0]).toBe('Jan. 2024 → März 2024');

    const hist = document.createElement('div');
    const v = [11, 12, 12.5, 13, 14, 16, 17, 21, 22, 23, 26, 27, 28, 31, 33];
    ggpbi().data(v.map(x => ({ v: x }))).aes({ x: 'v' })
      .geom('histogram', { binwidth: 5 } as any)
      .format({ locale: 'de-DE' }).renderTo(hist);
    // binwidth 5 without a boundary: edges on odd multiples of 2.5 (stat_bin).
    expect(labelsOf(hist, '.ggpbi-bar')[0]).toBe('7,5–12,5: 3');

    const bp = document.createElement('div');
    ggpbi()
      .data([1.23, 2.71, 3.14].map(y => ({ g: 'a', y })).concat([4.5, 5.25, 6.1].map(y => ({ g: 'b', y }))))
      .aes({ x: 'g', y: 'y' }).geom('boxplot')
      .format({ locale: 'de-DE' }).renderTo(bp);
    expect(labelsOf(bp, '.ggpbi-boxplot')[0]).toBe('a: median 2,7, Q1 2, Q3 2,9, n=3');
  });
});

describe('High Contrast theme', () => {
  it('resolveTheme sets isHighContrast and stroke width', () => {
    const normal = resolveTheme({});
    expect(normal.isHighContrast).toBe(false);
    expect(normal.highContrastStrokeWidth).toBe(0);

    const hc = resolveTheme({ isHighContrast: true });
    expect(hc.isHighContrast).toBe(true);
    expect(hc.highContrastStrokeWidth).toBe(2);
  });

  it('high contrast adds strokes to bars', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .theme({ isHighContrast: true })
      .renderTo(container);

    const bars = container.querySelectorAll('.ggpbi-bar');
    expect(bars.length).toBe(3);
    for (const bar of bars) {
      expect(bar.getAttribute('stroke')).toBeTruthy();
      expect(Number(bar.getAttribute('stroke-width'))).toBeGreaterThan(0);
    }
  });

  it('high contrast adds strokes to points', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('point')
      .theme({ isHighContrast: true })
      .renderTo(container);

    const points = container.querySelectorAll('.ggpbi-point');
    expect(points.length).toBe(3);
    for (const point of points) {
      expect(point.getAttribute('stroke')).toBeTruthy();
      expect(Number(point.getAttribute('stroke-width'))).toBeGreaterThan(0);
    }
  });
});

describe('Theme presets render correctly', () => {
  it('dark theme uses dark panelFill', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .theme(themeDark())
      .renderTo(container);

    const panel = container.querySelector('.ggpbi-panel');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('fill')).toBe('#2d2d2d');
  });

  it('minimal theme uses white panelFill', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    ggpbi()
      .data(sampleData)
      .aes({ x: 'month', y: 'sales' })
      .geom('bar')
      .theme(themeMinimal())
      .renderTo(container);

    const panel = container.querySelector('.ggpbi-panel');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('fill')).toBe('#ffffff');
  });

  it('host palette overrides theme colorPalette', () => {
    const hostPalette = ['#ff0000', '#00ff00', '#0000ff'];
    const resolved = resolveTheme({
      ...themeDark(),
      colorPalette: hostPalette,
    });
    // Host palette wins over theme's default PBI_DEFAULT_PALETTE
    expect(resolved.colorPalette).toEqual(hostPalette);
  });
});
