/**
 * Axis text settings a dense business chart needs (IBCS):
 *
 * - `axisTextPadding`: the gap between the axis and its tick labels
 *   (ggplot2 `axis.text = element_text(margin =)`), so labels do not sit
 *   on the axis line.
 * - `axisGroupLines`: a short line before every two-line tick label
 *   ("Jan\n2026"), the separator between two years on a month axis.
 * - In Power BI: Theme → Axis text size / Axis text gap / Lines between
 *   label groups, and Theme → Notice when no data, off = a blank visual.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { resolveTheme, themeBusiness } from '../src/theme';
import { computeLayout } from '../src/pipeline';
import { renderVisual } from './helpers/pbi-host';

// Invented monthly sales across a year end.
const months = ['Oct', 'Nov', 'Dec', 'Jan\n2026', 'Feb', 'Mar'].map((month, i) => ({ month, v: 60 + i * 5 }));

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const chart = (theme: Record<string, unknown>) =>
  ggpbi().data(months).aes({ x: 'month', y: 'v' }).geom('col').theme(theme).size(600, 300).renderTo(el);

const firstTickTextY = () =>
  parseFloat(el.querySelector('.ggpbi-axis-x .tick text')!.getAttribute('y')!);

describe('axisTextPadding', () => {
  it('defaults to d3\'s 3 px', () => {
    expect(resolveTheme().axisTextPadding).toBe(3);
    expect(resolveTheme({ axisTextPadding: -4 }).axisTextPadding).toBe(0);
  });

  it('moves the tick labels away from the axis', () => {
    chart({ ticks: false });
    const near = firstTickTextY();
    chart({ ticks: false, axisTextPadding: 12 });
    expect(firstTickTextY() - near).toBe(9);
  });

  it('the panel gives up the same room, so the labels are not cut', () => {
    const spec = (theme: Record<string, unknown>) =>
      ggpbi().data(months).aes({ x: 'month', y: 'v' }).geom('col').theme(theme).size(600, 300).spec();
    const a = spec({});
    const b = spec({ axisTextPadding: 12 });
    const inner = (s: any) => computeLayout(s, resolveTheme(s.theme), 0).innerHeight;
    expect(inner(a) - inner(b)).toBe(9);
  });
});

describe('axisGroupLines', () => {
  it('off by default: no line', () => {
    chart({ ...themeBusiness(), axisGroupLines: false });
    expect(el.querySelectorAll('.ggpbi-axis-group-line').length).toBe(0);
  });

  it('on in the Business charts preset (the year separator, UN 3.3)', () => {
    expect(themeBusiness().axisGroupLines).toBe(true);
  });

  it('one line before the label with a second line, between its band and the one before', () => {
    chart({ ...themeBusiness(), axisGroupLines: true });
    const lines = el.querySelectorAll('.ggpbi-axis-group-line');
    expect(lines.length).toBe(1);
    const tickX = (i: number) => parseFloat(/translate\(([-\d.]+)/.exec(
      el.querySelectorAll('.ggpbi-axis-x .tick')[i].getAttribute('transform')!)![1]);
    const x = parseFloat(lines[0].getAttribute('x1')!);
    expect(x).toBeCloseTo((tickX(2) + tickX(3)) / 2, 5);   // between Dec and Jan
    // Downwards from the axis, past both label lines.
    expect(parseFloat(lines[0].getAttribute('y2')!)).toBeGreaterThan(2 * resolveTheme(themeBusiness()).axisTextSize);
  });

  it('a first label with a second line gets none: nothing precedes it', () => {
    ggpbi().data([{ month: 'Jan\n2026', v: 1 }, { month: 'Feb', v: 2 }])
      .aes({ x: 'month', y: 'v' }).geom('col').theme({ axisGroupLines: true }).size(400, 300).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-axis-group-line').length).toBe(0);
  });
});

describe('Power BI: theme card', () => {
  const update = (theme: Record<string, unknown>) => ({
    categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
    measures: [{ name: 'v', role: 'y', values: months.map(m => m.v) }],
    objects: { theme },
  });

  it('Axis text size and gap reach the axis', () => {
    const { container } = renderVisual(update({ axisTextSize: 20, axisTextPadding: 10, ticks: false }));
    const text = container.querySelector('.ggpbi-axis-x .tick text') as SVGTextElement;
    expect(text.style.fontSize).toBe('20px');
    expect(parseFloat(text.getAttribute('y')!)).toBe(10);
  });

  it('Lines between label groups draws the separator', () => {
    const { container } = renderVisual(update({ axisGroupLines: true }));
    expect(container.querySelectorAll('.ggpbi-axis-group-line').length).toBe(1);
  });

  const noRows = (theme: Record<string, unknown>) => ({
    categories: [{ name: 'month', role: 'x', values: [] as string[] }],
    measures: [{ name: 'v', role: 'y', values: [] as number[] }],
    objects: { theme },
  });

  it('no rows: the notice by default', () => {
    const { container } = renderVisual(noRows({}));
    expect(container.textContent).toContain('No data to display');
  });

  it('no rows, Notice when no data off: a blank visual', () => {
    const { container } = renderVisual(noRows({ emptyNotice: false }));
    expect(container.textContent).toBe('');
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('axisGroupLines on a time axis with period labels', () => {
  // Invented monthly values, November 2024 to February 2026.
  const rows = Array.from({ length: 16 }, (_, i) => ({ d: new Date(Date.UTC(2024, 11 + i, 0)), v: 50 + i }));
  const timeChart = (theme: Record<string, unknown>) =>
    ggpbi().data(rows).aes({ x: 'd', y: 'v' }).geom('col')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
      .theme(theme).size(600, 300).renderTo(el);

  it('draws one line between two neighbouring periods', () => {
    timeChart({ axisGroupLines: true });
    expect(el.querySelectorAll('.ggpbi-axis-group-line').length).toBe(2);
  });

  it('puts each year just right of its line; the year before the first line has none (IBCS EX 1.1-2)', () => {
    timeChart({ axisGroupLines: true });
    const labels = Array.from(el.querySelectorAll('.ggpbi-period-label'));
    expect(labels.map(t => t.textContent)).toEqual(['2025', '2026']);
    const lines = Array.from(el.querySelectorAll('.ggpbi-axis-group-line')).map(l => Number(l.getAttribute('x1')));
    labels.forEach((t, i) => {
      expect(t.getAttribute('text-anchor')).toBe('start');
      const x = Number(t.getAttribute('x'));
      expect(x).toBeGreaterThan(lines[i]);
      expect(x - lines[i]).toBeLessThan(6);
    });
  });

  it('the line reaches up past the axis, as high as a label above it', () => {
    timeChart({ axisGroupLines: true, axisTextSize: 12, axisTextPadding: 3 });
    for (const l of Array.from(el.querySelectorAll('.ggpbi-axis-group-line'))) {
      expect(Number(l.getAttribute('y1'))).toBeCloseTo(-(3 + 0.71 * 12), 5);
      expect(Number(l.getAttribute('y2'))).toBeGreaterThan(0);
    }
  });

  it('a single year has no line and keeps its label centred', () => {
    const one = rows.filter(r => r.d.getUTCFullYear() === 2025);
    ggpbi().data(one).aes({ x: 'd', y: 'v' }).geom('col')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
      .theme({ axisGroupLines: true }).size(600, 300).renderTo(el);
    const labels = Array.from(el.querySelectorAll('.ggpbi-period-label'));
    expect(labels.map(t => t.textContent)).toEqual(['2025']);
    expect(labels[0].getAttribute('text-anchor')).toBe('middle');
  });

  it('draws none without the setting', () => {
    timeChart({});
    expect(el.querySelectorAll('.ggpbi-axis-group-line').length).toBe(0);
  });

  it('leaves a period too narrow for its label unlabelled, its line stays', () => {
    // Invented monthly values, November 2023 to October 2026: two months of 2023.
    const long = Array.from({ length: 36 }, (_, i) => ({ d: new Date(Date.UTC(2023, 11 + i, 0)), v: 50 + i }));
    ggpbi().data(long).aes({ x: 'd', y: 'v' }).geom('col')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
      .theme({ axisGroupLines: true, axisTextSize: 24 }).size(1152, 300).renderTo(el);
    const texts = Array.from(el.querySelectorAll('.ggpbi-period-label')).map(n => n.textContent);
    expect(texts).toEqual(['2024', '2025', '2026']);
    expect(el.querySelectorAll('.ggpbi-axis-group-line').length).toBe(3);
  });

  it('labels off: no period labels and no group lines', () => {
    ggpbi().data(rows).aes({ x: 'd', y: 'v' }).geom('col')
      .scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period', showLabels: false } })
      .theme({ axisGroupLines: true }).size(600, 300).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-period-label').length).toBe(0);
    expect(el.querySelectorAll('.ggpbi-axis-group-line').length).toBe(0);
  });
});
