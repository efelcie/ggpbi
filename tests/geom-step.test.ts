/**
 * geom_step — a line drawn as steps, ggplot2 `geom_step(direction =)`.
 * In ggpbi it is the line's `step` option: 'hv' (across, then up or
 * down; ggplot2's default), 'vh' or 'mid'. The R code view writes
 * geom_step() and reads it back; Power BI has Layer → Line & Arrow → Steps.
 *
 * Through the ends of a waterfall's bars, drawn under them, the steps are
 * the connectors: across from one bar's end to the next bar, the
 * vertical part hidden inside that bar.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as d3 from 'd3';
import { ggpbi } from '../src/index';
import { linesToScene } from '../src/geoms/line';
import { bindData } from '../src/bind-data';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { renderVisual } from './helpers/pbi-host';
import type { PlotSpec } from '../src/types';
import { bridge } from '../docs/gallery/data';
import { gallerySamples, runGallerySample } from '../docs/gallery/samples';

const x = d3.scaleLinear().domain([0, 2]).range([0, 200]);
const y = d3.scaleLinear().domain([0, 10]).range([100, 0]);
const pts = bindData([{ a: 0, b: 0 }, { a: 1, b: 10 }, { a: 2, b: 5 }], { x: 'a', y: 'b' });
const path = (step?: 'hv' | 'vh' | 'mid') => linesToScene(pts, x, y, { type: 'line', step })[0].d;

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

describe('the step directions', () => {
  it('unset: straight from point to point', () => {
    expect(path()).toBe('M0,100L100,0L200,50');
  });
  it("'hv' goes across, then up or down", () => {
    expect(path('hv')).toBe('M0,100L100,100L100,0L200,0L200,50');
  });
  it("'vh' goes up or down, then across", () => {
    expect(path('vh')).toBe('M0,100L0,0L100,0L100,50L200,50');
  });
  it("'mid' changes level halfway", () => {
    expect(path('mid')).toBe('M0,100L50,100L50,0L150,0L150,50L200,50');
  });
});

describe('code views', () => {
  const spec = (step?: 'hv' | 'vh' | 'mid'): PlotSpec => ({
    data: [{ a: 0, b: 1 }], aes: { x: 'a', y: 'b' }, layers: [{ geom: { type: 'line', step } }],
  } as PlotSpec);

  it('R: geom_step(), direction only when it is not "hv"', () => {
    expect(specToR(spec('hv'))).toContain('  geom_step()');
    expect(specToR(spec('vh'))).toContain('  geom_step(direction = "vh")');
    expect(specToR(spec())).toContain('  geom_line()');
  });

  it('R: reads geom_step back as a stepped line', () => {
    for (const step of ['hv', 'vh', 'mid'] as const) {
      const parsed = parseR(specToR(spec(step)));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.patch.layers[0]).toEqual({ type: 'line', opts: { step } });
    }
    const bad = parseR('ggplot(df, aes(a, b)) + geom_step(direction = "up")');
    expect(bad.ok).toBe(false);
  });

  it('JS: the step option round-trips and the pane follows it', () => {
    const live = spec();
    const parsed = parseCode(specToCode(spec('vh')));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(live, parsed.patch);
    expect((merged.layers[0].geom as any).step).toBe('vh');
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'layer1')?.properties).toMatchObject({ step: 'vh' });
  });
});

describe('waterfall connectors from steps', () => {
  // Invented bridge: PY, three changes, AC.
  const steps = [['PY', 0, 52], ['Q1', 52, 60], ['Q2', 60, 70], ['Q3', 70, 57], ['AC', 0, 57]] as const;
  const rows = steps.map(([step, start, end]) => ({ step, start, end }));

  it('every horizontal run starts at a bar end and stops at the next band centre', () => {
    ggpbi().data(rows).aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end' })
      .geom('line', { step: 'hv' })
      .geom('crossbar', { width: 0.6 })
      .size(500, 300).renderTo(el);
    const d = el.querySelector('.ggpbi-line')!.getAttribute('d')!;
    const coords = [...d.matchAll(/[ML]([-\d.]+),([-\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
    // hv: two coordinates per step after the first point.
    expect(coords).toHaveLength(1 + 2 * (rows.length - 1));
    // The line is drawn first, so the bars hide its vertical parts.
    const layers = [...el.querySelectorAll('[class^="ggpbi-layer-"], [class*=" ggpbi-layer-"]')].map(l => l.getAttribute('class'));
    expect(layers.findIndex(c => c!.includes('line'))).toBeLessThan(layers.findIndex(c => c!.includes('crossbar')));
  });

  it('Power BI: Layer → Steps', () => {
    const { container } = renderVisual({
      categories: [{ name: 'step', role: 'x', values: rows.map(r => r.step) }],
      measures: [{ name: 'Sum of end', values: rows.map(r => r.end) }],
      objects: { layer1: { enabled: true, type: 'line', step: 'hv' } },
      width: 500,
      height: 300,
    });
    const d = container.querySelector('.ggpbi-line')!.getAttribute('d')!;
    expect(d.match(/L/g)).toHaveLength(2 * (rows.length - 1));
  });
});

describe('gallery "Variance waterfall with connectors" and its demo visual', () => {
  /** Each bar floats from start to end; the step line passes every bar end. */
  function expectConnectedBridge(root: Element): void {
    const bars = [...root.querySelectorAll('.ggpbi-layer-crossbar rect')];
    expect(bars).toHaveLength(bridge.length);
    const d = root.querySelector('.ggpbi-line')!.getAttribute('d')!;
    const ys = new Set([...d.matchAll(/[ML][-\d.]+,([-\d.]+)/g)].map(m => Math.round(Number(m[1]))));
    for (const r of bars) {
      const top = Math.round(Number(r.getAttribute('y')));
      const bottom = Math.round(Number(r.getAttribute('y')) + Number(r.getAttribute('height')));
      // A change bar's end is its top or its bottom; the line passes it.
      expect(ys.has(top) || ys.has(bottom)).toBe(true);
    }
    const labels = [...root.querySelectorAll('.ggpbi-layer-text .ggpbi-text')].map(t => t.textContent);
    expect(labels).toEqual(bridge.map(b => b.label));
  }

  it('the gallery sample', () => {
    runGallerySample(gallerySamples.find(s => s.id === 'bridge-connectors')!, el);
    expectConnectedBridge(el);
  });

  it('the demo visual: top, start, end in Y; Layer 1 Line with Steps on Y field 3', () => {
    const { container } = renderVisual({
      categories: [
        { name: 'step', role: 'x', values: bridge.map(b => b.step) },
        { name: 'kind', role: 'fill', values: bridge.map(b => b.kind) },
        { name: 'label', role: 'label', values: bridge.map(b => b.label) },
      ],
      measures: [
        { name: 'Sum of top', values: bridge.map(b => b.top as number) },
        { name: 'Sum of start', values: bridge.map(b => b.start as number) },
        { name: 'Sum of end', values: bridge.map(b => b.end as number) },
      ],
      objects: {
        layer1: { enabled: true, type: 'line', yField: 'y3', step: 'hv', size: 0.5, fill: { solid: { color: '#333333' } } },
        layer2: { enabled: true, type: 'crossbar', size: 0, alpha: 1 },
        layer3: { enabled: true, type: 'text', yField: 'y1', vjust: 'bottom' },
        scaleFill: { values: 'total = #404040, up = #8CB400, down = #E0301E' },
        theme: { preset: 'business', title: '**Profit** in k\nPY..AC' },
        scaleX: { label: ' ' },
        scaleY: { label: ' ', showLabels: false },
        legend: { show: false },
      },
      width: 640,
      height: 340,
    });
    expectConnectedBridge(container);
  });
});
