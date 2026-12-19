import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ggpbi, themeBusiness, themeMinimal, resolveTheme } from '../src/index';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec } from '../src/types';

// Invented monthly actuals.
const months = [
  { month: 'Jan', ac: 86 }, { month: 'Feb', ac: 75 }, { month: 'Mar', ac: 97 },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const domainOf = (axis: 'x' | 'y') =>
  el.querySelector(`.ggpbi-axis-${axis} .domain`) as SVGElement | null;
const shown = (e: SVGElement | null) => !!e && e.style.display !== 'none';

describe('themeBusiness — the business-chart preset', () => {
  it('is built from ordinary theme elements', () => {
    const t = resolveTheme(themeBusiness());
    expect(t.panelFill).toBe('#ffffff');
    expect(t.ink).toBe('#000000');
    expect([t.gridX, t.gridY, t.gridMinor, t.ticks]).toEqual([false, false, false, false]);
    expect(t.axisLineX).toBe(true);
    expect(t.axisLineY).toBe(false);
    expect(t.tickLength).toBe(0);
  });

  it('keeps its base size argument', () => {
    expect(resolveTheme(themeBusiness(16)).axisTitleSize).toBe(16);
  });

  it('sets tick labels and title as large and dark as value labels', () => {
    const t = resolveTheme(themeBusiness());
    expect(t.axisTextSize).toBe(12);
    expect(t.plotTitleSize).toBe(12);
    expect(t.axisTextColor).toBe('#333333');
    expect(resolveTheme(themeBusiness(22)).axisTextSize).toBe(24);
  });

  it('other themes keep the theme_grey proportions', () => {
    const t = resolveTheme({});
    expect(t.axisTextSize).toBeCloseTo(8.8, 9);
    expect(t.plotTitleSize).toBeCloseTo(13.2, 9);
    expect(resolveTheme({ axisTextSize: 10, titleSize: 9 })).toMatchObject({ axisTextSize: 10, plotTitleSize: 9 });
  });

  it('draws no grid and a solid x axis line in the ink colour', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'ac' }).geom('col').theme(themeBusiness()).size(600, 400).renderTo(el);
    expect(el.querySelectorAll('.ggpbi-grid, .ggpbi-grid-minor')).toHaveLength(0);
    const x = domainOf('x');
    expect(shown(x)).toBe(true);
    expect(x!.style.stroke).toMatch(/^(#000000|rgb\(0, 0, 0\))$/);
    expect(shown(domainOf('y'))).toBe(false);
  });
});

describe('axis lines — ggplot2 axis.line.x / axis.line.y', () => {
  it('are off by default, as in theme_grey()', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'ac' }).geom('col').size(600, 400).renderTo(el);
    expect(shown(domainOf('x'))).toBe(false);
    expect(shown(domainOf('y'))).toBe(false);
  });

  it('switch on one by one, on any theme', () => {
    ggpbi().data(months).aes({ x: 'month', y: 'ac' }).geom('col')
      .theme({ ...themeMinimal(), axisLineY: true }).size(600, 400).renderTo(el);
    expect(shown(domainOf('x'))).toBe(false);
    expect(shown(domainOf('y'))).toBe(true);
  });

  it('the code views carry them', () => {
    const spec: PlotSpec = {
      aes: { x: 'month', y: 'ac' }, layers: [{ geom: { type: 'col' } }], theme: { axisLineX: true },
    };
    const r = specToR(spec);
    expect(r).toContain('axisLineX = TRUE');
    const back = parseR(r);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.patch.theme).toMatchObject({ axisLineX: true });
  });

  it('a code edit writes the switch back to the Theme card', () => {
    const live: PlotSpec = { data: months, aes: { x: 'month', y: 'ac' }, layers: [{ geom: { type: 'col' } }] };
    const parsed = parseCode(`ggpbi().aes({ x: 'month', y: 'ac' }).geom('col').theme({ axisLineX: true })`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const wb = computePaneWriteback(parsed.patch, live, applyCodeEdit(live, parsed.patch), {});
    expect(wb.instances.find(i => i.objectName === 'theme')?.properties).toMatchObject({ axisLineX: true });
  });
});

describe('Power BI: Theme → Preset Business charts', () => {
  it('the preset draws the x axis line and no grid', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
      measures: [{ name: 'ac', values: months.map(m => m.ac) }],
      objects: { layer1: { enabled: true, type: 'bar' }, theme: { preset: 'business' } },
    });
    expect(container.querySelectorAll('.ggpbi-grid')).toHaveLength(0);
    const x = container.querySelector('.ggpbi-axis-x .domain') as SVGElement;
    expect(x.style.display).not.toBe('none');
  });

  it("reads the try builds' value 'ibcs' as 'business'", async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const draw = (preset: string) => renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
      measures: [{ name: 'ac', values: months.map(m => m.ac) }],
      objects: { layer1: { enabled: true, type: 'bar' }, theme: { preset } },
    }).container.querySelector('svg')!.outerHTML.replace(/(clip-panel)-\d+/g, '$1');
    expect(draw('ibcs')).toBe(draw('business'));
    expect(draw('ibcs')).not.toBe(draw('grey'));
  });

  it('X axis line adds the line to the grey preset', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 600, height: 400,
      categories: [{ name: 'month', role: 'x', values: months.map(m => m.month) }],
      measures: [{ name: 'ac', values: months.map(m => m.ac) }],
      objects: { layer1: { enabled: true, type: 'bar' }, theme: { axisLineX: true } },
    });
    const x = container.querySelector('.ggpbi-axis-x .domain') as SVGElement;
    expect(x.style.display).not.toBe('none');
    // The grey preset keeps its grid.
    expect(container.querySelectorAll('.ggpbi-grid').length).toBeGreaterThan(0);
  });

  it('the report-theme style preset only sets theme properties the visual has', () => {
    const root = join(__dirname, '..');
    const caps = JSON.parse(readFileSync(join(root, 'capabilities.json'), 'utf-8'));
    const styles = JSON.parse(readFileSync(join(root, 'ggpbi-theme.json'), 'utf-8'));
    const presets = styles.visualStyles.ggpbiGrammarOfGraphics['*'].stylePresets as Array<{ name: string; properties: { theme: Record<string, unknown> } }>;
    const business = presets.find(p => p.name.startsWith('Business'));
    expect(business).toBeDefined();
    for (const prop of Object.keys(business!.properties.theme)) {
      expect(caps.objects.theme.properties, prop).toHaveProperty(prop);
    }
    expect(business!.properties.theme.preset).toBe('business');
  });
});

describe('docs/business-charts.md', () => {
  it('its code example runs and labels every column', () => {
    const page = readFileSync(join(__dirname, '..', 'docs', 'business-charts.md'), 'utf-8');
    const code = /```typescript\n([\s\S]*?)```/.exec(page)![1].replace(/^import .*$/m, '');
    const el = document.createElement('div');
    const sales = months.map(m => ({ month: m.month, ac: m.ac }));
    new Function('ggpbi', 'themeBusiness', 'sales', 'el', code)(ggpbi, themeBusiness, sales, el);
    expect(el.querySelectorAll('.ggpbi-text')).toHaveLength(sales.length);
    expect(el.textContent).toContain('Jan..Dec AC');
  });
});
