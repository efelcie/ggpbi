import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi } from '../src/index';
import { resolveJustification, legendSettingsOf } from '../src/legend';
import { specToR } from '../src/r-codegen';
import { parseR } from '../src/r-parse';
import { specToCode } from '../src/codegen';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import type { PlotSpec, LegendOptions } from '../src/types';

// Invented values in three groups.
const rows = [
  { x: 'a', y: 3, g: 'one' }, { x: 'b', y: 5, g: 'two' }, { x: 'c', y: 4, g: 'three' },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const W = 600;
const H = 400;
const render = (legend?: LegendOptions | boolean) => {
  const b = ggpbi().data(rows).aes({ x: 'x', y: 'y', color: 'g' }).geom('col').size(W, H);
  if (legend !== undefined) b.legend(legend);
  b.renderTo(el);
};

/** translate(x, y) of an element. */
const shift = (e: Element | null): [number, number] => {
  const m = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(e?.getAttribute('transform') ?? '');
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : [0, 0];
};
/** The panel's width: the extent of the background rect. */
const panelWidth = () => parseFloat(el.querySelector('.ggpbi-panel-bg, rect.ggpbi-panel')?.getAttribute('width') ?? 'NaN');
const legendG = () => el.querySelector('.ggpbi-legend');
const rootShift = () => shift(el.querySelector('svg > g'));

describe('resolveJustification — ggplot2 legend.justification', () => {
  it('reads words and pairs', () => {
    expect(resolveJustification('top right')).toEqual([1, 1]);
    expect(resolveJustification('bottom left')).toEqual([0, 0]);
    expect(resolveJustification('top')).toEqual([0.5, 1]);
    expect(resolveJustification('right')).toEqual([1, 0.5]);
    expect(resolveJustification('center')).toEqual([0.5, 0.5]);
    expect(resolveJustification(undefined)).toEqual([0.5, 0.5]);
    expect(resolveJustification([0.2, 0.8])).toEqual([0.2, 0.8]);
  });
});

describe('legend position', () => {
  it('right is the default: a column right of the panel', () => {
    render();
    const [x] = shift(legendG());
    expect(legendG()!.getAttribute('data-direction')).toBe('vertical');
    expect(x).toBeGreaterThan(W / 2);
  });

  it('inside: no room taken, the legend sits in the named corner on a background', () => {
    render();
    const wRight = panelWidth();
    el.innerHTML = '';
    render({ position: 'inside', justification: 'top right' });
    const wInside = panelWidth();
    // The panel takes the legend's former room.
    expect(wInside).toBeGreaterThan(wRight);
    const bg = el.querySelector('.ggpbi-legend-background')!;
    expect(bg).not.toBeNull();
    const [lx, ly] = shift(legendG());
    const right = lx + parseFloat(bg.getAttribute('x')!) + parseFloat(bg.getAttribute('width')!);
    const top = ly + parseFloat(bg.getAttribute('y')!);
    // Top right corner of the box on the top right corner of the panel.
    expect(right).toBeCloseTo(wInside, 6);
    expect(top).toBeCloseTo(0, 6);
  });

  it('inside with positionInside: the justification point sits on that point', () => {
    render({ position: 'inside', positionInside: [0.5, 0.5], justification: 'center' });
    const bg = el.querySelector('.ggpbi-legend-background')!;
    const [lx] = shift(legendG());
    const left = lx + parseFloat(bg.getAttribute('x')!);
    const width = parseFloat(bg.getAttribute('width')!);
    expect(left + width / 2).toBeCloseTo(panelWidth() / 2, 6);
  });

  it('bottom: one row of keys below the panel', () => {
    render({ position: 'bottom' });
    const g = legendG()!;
    expect(g.getAttribute('data-direction')).toBe('horizontal');
    const [, y] = shift(g);
    expect(y).toBeGreaterThan(H / 2);
    const keys = [...g.querySelectorAll('.ggpbi-legend-entry rect')].map(r => parseFloat(r.getAttribute('x')!));
    expect(new Set(keys).size).toBe(3);
  });

  it('top: one row above the panel', () => {
    render({ position: 'top' });
    const [, y] = shift(legendG());
    expect(y).toBeLessThan(0);
  });

  it('left: a column left of the panel, the y title still between legend and axis', () => {
    render({ position: 'left' });
    const [x] = shift(legendG());
    expect(x).toBeLessThan(0);
    expect(rootShift()[0]).toBeGreaterThan(80);
  });

  it('false hides it', () => {
    render(false);
    expect(legendG()).toBeNull();
  });
});

describe('code views', () => {
  const spec = (over: Partial<PlotSpec>): PlotSpec => ({
    aes: { x: 'x', y: 'y', color: 'g' }, layers: [{ geom: { type: 'col' } }], ...over,
  });

  it('a default legend prints nothing', () => {
    expect(legendSettingsOf(spec({}))).toBeUndefined();
    expect(specToR(spec({ showLegend: true, legendPosition: 'right' }))).not.toContain('legend');
  });

  it('writes and reads theme(legend.position = "inside", …)', () => {
    const s = spec({ legendPosition: 'inside', legendPositionInside: [0.95, 0.9], legendJustification: 'top right' });
    const r = specToR(s);
    expect(r).toContain('theme(legend.position = "inside", legend.position.inside = c(0.95, 0.9), legend.justification = "top right")');
    const back = parseR(r);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    const merged = applyCodeEdit(spec({}), back.patch);
    expect(merged.legendPosition).toBe('inside');
    expect(merged.legendPositionInside).toEqual([0.95, 0.9]);
    expect(merged.legendJustification).toBe('top right');
  });

  it('legend.position = "none" hides the legend', () => {
    expect(specToR(spec({ showLegend: false }))).toContain('theme(legend.position = "none")');
    const back = parseR('ggplot(data, aes(x, y, colour = g)) +\n  geom_col() +\n  theme(legend.position = "none")');
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(applyCodeEdit(spec({}), back.patch).showLegend).toBe(false);
  });

  it('other theme() settings are refused, not misread', () => {
    const res = parseR('ggplot(data, aes(x, y)) +\n  geom_col() +\n  theme(panel.grid = element_blank())');
    expect(res.ok).toBe(false);
  });

  it('the ggpbi dialect round-trips .legend({ … })', () => {
    const s = spec({ legendPosition: 'inside', legendJustification: [1, 0] });
    const code = specToCode(s);
    expect(code).toContain(".legend({");
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(spec({}), parsed.patch);
    expect(merged.legendPosition).toBe('inside');
    expect(merged.legendJustification).toEqual([1, 0]);
  });

  it('deleting .legend(…) brings the legend back to the right', () => {
    const live = spec({ legendPosition: 'bottom' });
    const parsed = parseCode(specToCode(spec({})));
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(live, parsed.patch);
    expect(merged.legendPosition).toBeUndefined();
  });

  it('a code edit writes the Legend card', () => {
    const live = spec({ data: rows, showLegend: true });
    const parsed = parseCode(`ggpbi().aes({ x: 'x', y: 'y', color: 'g' }).geom('col').legend({ position: 'inside', positionInside: [0.9, 0.9], justification: 'bottom left' })`);
    if (!parsed.ok) throw new Error('parse failed');
    const merged = applyCodeEdit(live, parsed.patch);
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'legend')?.properties).toEqual({
      position: 'inside', justification: 'bottomLeft', positionInside: '0.9, 0.9',
    });
    expect(wb.residual).toBe(false);
  });
});

describe('Power BI: Legend → Position', () => {
  const host = async (legend: Record<string, unknown>) => {
    const { renderVisual } = await import('./helpers/pbi-host');
    return renderVisual({
      width: W, height: H,
      categories: [
        { name: 'x', role: 'x', values: rows.map(r => r.x) },
        { name: 'g', role: 'color', values: rows.map(r => r.g) },
      ],
      measures: [{ name: 'y', values: rows.map(r => r.y) }],
      objects: { layer1: { enabled: true, type: 'bar' }, legend },
    }).container;
  };

  it('Inside the panel, corner and x, y', async () => {
    const c = await host({ position: 'inside', justification: 'bottomLeft', positionInside: '0.1, 0.1' });
    expect(c.querySelector('.ggpbi-legend-background')).not.toBeNull();
  });

  it('Bottom is no longer drawn on the right (it used to be ignored)', async () => {
    const c = await host({ position: 'bottom' });
    expect(c.querySelector('.ggpbi-legend')!.getAttribute('data-direction')).toBe('horizontal');
  });
});
