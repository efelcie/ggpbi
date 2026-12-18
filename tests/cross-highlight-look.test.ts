/**
 * Cross-highlight, end to end: what a ggpbi visual draws when another
 * Power BI visual selects. The selected share is drawn solid, with the
 * same geometry, over the full mark (approach B, like Power BI's own
 * visuals). The data side lives in tests/cross-highlight.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import * as d3 from 'd3';
import { ggpbi } from '../src/index';
import { linesToScene } from '../src/geoms/line';
import { areaToScene } from '../src/geoms/area';
import type { BoundPoint } from '../src/bind-data';
import type { PathNode, SceneNode } from '../src/scene-types';
import type { AreaGeomConfig, LineGeomConfig } from '../src/types';
import { HIGHLIGHT_VALUES } from '../src/cross-highlight';
import { renderVisual, updateVisual, hoverTooltip, solid, type HarnessUpdate } from './helpers/pbi-host';
import { SELECTION_GREY } from '../src/selection';

const H = HIGHLIGHT_VALUES;

const bars = (highlights?: Array<number | null>, extra: Partial<HarnessUpdate> = {}) => renderVisual({
  categories: [{ name: 'cat', role: 'x', values: ['a', 'b', 'c'] }],
  measures: [{ name: 'v', values: [100, 50, 80], ...(highlights && { highlights }) }],
  objects: { layer1: { enabled: true, type: 'bar' } },
  ...extra,
});
const all = (c: Element, sel: string) => Array.from(c.querySelectorAll(sel)) as SVGElement[];
const h = (el: Element) => Number(el.getAttribute('height'));
const num = (el: Element, attr: string) => Number(el.getAttribute(attr));

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

describe('shares over bars and bins', () => {
  it('a partial highlight draws a solid share over the bar; null and 0 draw none', () => {
    const { container } = bars([30, null, 0]);
    const [a] = all(container, '.ggpbi-bar');
    const shares = all(container, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(1);
    expect(h(shares[0]) / h(a)).toBeCloseTo(0.3, 6);
    expect(shares[0].getAttribute('x')).toBe(a.getAttribute('x'));
    expect(all(container, '[data-xhl="out"]')).toHaveLength(3);
  });

  it('shares never take the pointer and are not marks', () => {
    const [s] = all(bars([30, null, 0]).container, '.ggpbi-xhl-share');
    expect([s.getAttribute('pointer-events'), s.getAttribute('aria-hidden'), s.hasAttribute('data-select')])
      .toEqual(['none', 'true', false]);
    expect(s.classList.contains('ggpbi-bar')).toBe(false);
  });

  it('without highlights nothing changes', () => {
    expect(all(bars().container, '[data-xhl]')).toHaveLength(0);
  });

  it('non-additive (hl > v), stacked (the Power BI default): clamped to the bar, the axis does not move', () => {
    const tick = (c: Element) => all(c, '.ggpbi-axis-y .tick text').map(t => t.textContent);
    const plain = bars(), hi = bars([150, null, null]);
    expect(tick(hi.container)).toEqual(tick(plain.container));
    expect(h(all(hi.container, '.ggpbi-xhl-share')[0])).toBeCloseTo(h(all(hi.container, '.ggpbi-bar')[0]), 6);
  });

  it('non-additive (hl > v), identity: the share is taller, the axis does not move', () => {
    const draw = (share: number | null) => ggpbi()
      .data([{ cat: 'a', v: 100, [H]: { v: share } }, { cat: 'b', v: 50, [H]: { v: null } }])
      .aes({ x: 'cat', y: 'v' })
      .geom('bar', { stat: 'identity', position: 'identity' } as any)
      .size(400, 300)
      .renderTo(host());
    const tick = (svg: Element) => all(svg, '.ggpbi-axis-y .tick text').map(t => t.textContent);
    const plain = draw(null), hi = draw(150);
    expect(tick(hi)).toEqual(tick(plain));
    expect(h(all(hi, '.ggpbi-xhl-share')[0])).toBeGreaterThan(h(all(hi, '.ggpbi-bar')[0]));
  });

  it('negative identity bar: the share runs from 0 down', () => {
    const svg = ggpbi()
      .data([
        { cat: 'a', v: -40, [H]: { v: -10 } },
        { cat: 'b', v: 10, [H]: { v: null } },
        { cat: 'c', v: 10, [H]: { v: null } },
      ])
      .aes({ x: 'cat', y: 'v' })
      .geom('bar', { stat: 'identity', position: 'identity' } as any)
      .size(400, 300)
      .renderTo(host());
    const [a] = all(svg, '.ggpbi-bar');
    const [s] = all(svg, '.ggpbi-xhl-share');
    expect(num(s, 'y')).toBeCloseTo(num(a, 'y'), 6);   // both start at the zero line
    expect(h(s) / h(a)).toBeCloseTo(0.25, 6);
  });

  it('negative stacked bar: the share mirrors below zero', () => {
    const { container } = renderVisual({
      categories: [{ name: 'cat', role: 'x', values: ['a', 'b', 'c'] }],
      measures: [{ name: 'v', values: [-40, 10, 10], highlights: [-10, null, null] }],
      objects: { layer1: { enabled: true, type: 'bar' } },
    });
    const [a] = all(container, '.ggpbi-bar');
    const [s] = all(container, '.ggpbi-xhl-share');
    expect(num(s, 'y')).toBeCloseTo(num(a, 'y'), 6);
    expect(h(s) / h(a)).toBeCloseTo(0.25, 6);
  });

  it('dodged bars: the share sits in its own dodged slot', () => {
    const svg = ggpbi()
      .data([
        { cat: 'a', s: 's1', v: 40, [H]: { v: null } },
        { cat: 'a', s: 's2', v: 60, [H]: { v: 30 } },
      ])
      .aes({ x: 'cat', y: 'v', color: 's' })
      .geom('bar', { position: 'dodge' })
      .size(400, 300)
      .renderTo(host());
    const s2 = all(svg, '.ggpbi-bar').reduce((m, b) => (h(b) > h(m) ? b : m));
    const shares = all(svg, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(1);
    expect([shares[0].getAttribute('x'), shares[0].getAttribute('width')])
      .toEqual([s2.getAttribute('x'), s2.getAttribute('width')]);
    expect(h(shares[0]) / h(s2)).toBeCloseTo(0.5, 6);
  });

  it('stacked bars: one share per series block, drawn after every segment', () => {
    const svg = ggpbi()
      .data([
        { cat: 'a', s: 's1', v: 40, [H]: { v: 20 } },
        { cat: 'a', s: 's2', v: 60, [H]: { v: 30 } },
        { cat: 'b', s: 's1', v: 10, [H]: { v: null } },
      ])
      .aes({ x: 'cat', y: 'v', color: 's' })
      .geom('bar')
      .size(400, 300)
      .renderTo(host());
    const layer = svg.querySelector('.ggpbi-layer-bar')!;
    const shares = all(svg, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(2);
    expect(Array.from(layer.children).slice(-2)).toEqual(shares);
    // Each share is half its segment and starts at the segment's base.
    const segs = all(svg, '.ggpbi-bar');
    for (const s of shares) {
      const seg = segs.find(b => Math.abs(num(b, 'y') + h(b) - (num(s, 'y') + h(s))) < 1e-6)!;
      expect(h(s) / h(seg)).toBeCloseTo(0.5, 6);
    }
  });

  it('filled bars: each share sits in its segment, from the segment’s base', () => {
    const svg = ggpbi()
      .data([
        { cat: 'a', s: 's1', v: 40, [H]: { v: 20 } },
        { cat: 'a', s: 's2', v: 60, [H]: { v: 30 } },
      ])
      .aes({ x: 'cat', y: 'v', color: 's' })
      .geom('bar', { position: 'fill' })
      .size(400, 300)
      .renderTo(host());
    const segs = all(svg, '.ggpbi-bar');
    const shares = all(svg, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(2);
    for (const s of shares) {
      const seg = segs.find(b => Math.abs(num(b, 'y') + h(b) - (num(s, 'y') + h(s))) < 1e-6)!;
      expect(seg).toBeDefined();
      expect(h(s) / h(seg)).toBeCloseTo(0.5, 6);
    }
  });

  it('horizontal bars: the share runs from 0 along x, in the bar’s own band', () => {
    const svg = ggpbi()
      .data([{ cat: 'a', v: 100, [H]: { v: 30 } }, { cat: 'b', v: 50, [H]: { v: null } }])
      .aes({ x: 'v', y: 'cat' })
      .geom('bar', { orientation: 'y' })
      .size(400, 300)
      .renderTo(host());
    const [a] = all(svg, '.ggpbi-bar');
    const shares = all(svg, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(1);
    expect([shares[0].getAttribute('y'), shares[0].getAttribute('height')])
      .toEqual([a.getAttribute('y'), a.getAttribute('height')]);
    expect(num(shares[0], 'x')).toBeCloseTo(num(a, 'x'), 6);
    expect(num(shares[0], 'width') / num(a, 'width')).toBeCloseTo(0.3, 6);
  });

  it('the full value: the share covers the bar exactly', () => {
    const { container } = bars([100, null, null]);
    const [a] = all(container, '.ggpbi-bar');
    const [s] = all(container, '.ggpbi-xhl-share');
    for (const attr of ['x', 'y', 'width', 'height']) expect(num(s, attr)).toBeCloseTo(num(a, attr), 6);
  });

  it('high contrast: a bar’s share gets the same outline as its bar', () => {
    const svg = ggpbi()
      .data([{ cat: 'a', v: 100, [H]: { v: 30 } }, { cat: 'b', v: 50, [H]: { v: null } }])
      .aes({ x: 'cat', y: 'v' })
      .geom('bar')
      .theme({ isHighContrast: true })
      .size(400, 300)
      .renderTo(host());
    const [a] = all(svg, '.ggpbi-bar');
    const [s] = all(svg, '.ggpbi-xhl-share');
    expect(Number(a.getAttribute('stroke-width'))).toBeGreaterThan(0);
    expect([s.getAttribute('stroke'), s.getAttribute('stroke-width')])
      .toEqual([a.getAttribute('stroke'), a.getAttribute('stroke-width')]);
  });

  it('selectedFill: the share takes the selected colour', () => {
    const { container } = bars([30, null, null], {
      objects: { layer1: { enabled: true, type: 'bar', selectedFill: solid('#123456') } },
    });
    const [s] = all(container, '.ggpbi-xhl-share');
    expect(s.getAttribute('fill')?.toLowerCase()).toBe('#123456');
  });

  it('histogram bins get their share of the count', () => {
    const xs = [1, 2, 3, 4].map((x, i) => ({ x, [H]: { x: i === 0 || i === 3 ? x : null } }));
    const svg = ggpbi()
      .data(xs)
      .aes({ x: 'x' })
      .geom('histogram', { breaks: [0, 2, 4] })
      .size(400, 300)
      .renderTo(host());
    const bins = all(svg, '.ggpbi-bar');
    const shares = all(svg, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(2);
    shares.forEach((s, i) => expect(h(s) / h(bins[i])).toBeCloseTo(0.5, 6));
  });
});

describe('shares on lines and areas', () => {
  const x = d3.scaleLinear().domain([1, 5]).range([0, 400]);
  const y = d3.scaleLinear().domain([0, 50]).range([100, 0]);
  const pts = (ys: number[], shares: Array<number | null>) =>
    ys.map((v, i) => ({ x: i + 1, y: v, hl: { y: shares[i], on: shares[i] != null }, datum: {} })) as BoundPoint[];
  const shares = (nodes: SceneNode[]) => nodes.filter(n => n.crossHighlight === 'share');
  const line = { type: 'line' } as LineGeomConfig;

  it('line: a share path per highlighted run, a dot for a lone highlighted row', () => {
    const nodes = linesToScene(pts([10, 20, 30, 40, 50], [null, 20, 30, null, 50]), x, y, line);
    expect(nodes[0].crossHighlight).toBe('out');
    expect(shares(nodes)).toHaveLength(2);                       // run 2–3, dot at 5
    expect((shares(nodes)[0] as PathNode).d).toBe(d3.line()([[100, 60], [200, 40]]));
    const dot = shares(nodes)[1] as PathNode;
    expect(dot.transform).toBe('translate(400,0)');
    expect(dot.d).toBe(d3.symbol(d3.symbolCircle, Math.PI * 3 * 3)());   // r = max(3, size 2)
  });

  it('line: a NA value ends the run even if its share is set', () => {
    expect(shares(linesToScene(pts([10, NaN, 30], [10, 5, 30]), x, y, line))).toHaveLength(2); // two dots
  });

  it('line: all null — base out, no share', () => {
    const nodes = linesToScene(pts([10, 20], [null, null]), x, y, line);
    expect([nodes[0].crossHighlight, shares(nodes).length]).toEqual(['out', 0]);
  });

  it('line: shares come after every base, and never take the pointer', () => {
    const two = [...pts([10, 20], [10, 20]).map(p => ({ ...p, color: 'a' })), ...pts([5, 5], [null, null]).map(p => ({ ...p, color: 'b' }))];
    const nodes = linesToScene(two as BoundPoint[], x, y, line, () => '#000');
    const firstShare = nodes.findIndex(n => n.crossHighlight === 'share');
    expect(nodes.slice(firstShare).every(n => n.crossHighlight === 'share')).toBe(true);
    expect(shares(nodes).every(n => !n.select && !n.aria && !(n as PathNode).hitWidth)).toBe(true);
  });

  it('line on a log scale: a share of 0 cannot be drawn and ends the run; the rest stays drawn', () => {
    const logY = d3.scaleLog().domain([1, 100]).range([100, 0]);
    const s = shares(linesToScene(pts([10, 20, 30], [5, 0, 15]), x, logY, line)) as PathNode[];
    expect(s).toHaveLength(2);                                   // two dots, no broken path
    expect(s.some(n => n.d.includes('NaN') || n.transform?.includes('NaN'))).toBe(false);
  });

  it('line without highlights: no roles at all', () => {
    const plain = [10, 20].map((v, i) => ({ x: i + 1, y: v, datum: {} })) as BoundPoint[];
    expect(linesToScene(plain, x, y, line).some(n => n.crossHighlight)).toBe(false);
  });

  it('area: share area from 0 to the share values, and the dot rule', () => {
    const nodes = areaToScene(pts([10, 20, 30, 40, 50], [null, 20, 30, null, 50]), x, y, { type: 'area' } as AreaGeomConfig);
    expect(nodes[0].crossHighlight).toBe('out');
    expect(shares(nodes)).toHaveLength(2);
    expect((shares(nodes)[0] as PathNode).d).toBe(d3.area().y0(100)([[100, 60], [200, 40]]));
  });

  it('area with an outline: the share has its own outline through the share values', () => {
    const nodes = areaToScene(pts([10, 20, 30], [10, 20, 30]), x, y, { type: 'area', size: 1 } as AreaGeomConfig);
    expect(nodes.filter(n => n.crossHighlight === 'out')).toHaveLength(2);   // area + outline
    expect(shares(nodes).map(n => (n as PathNode).d))
      .toEqual([d3.area().y0(100)([[0, 80], [100, 60], [200, 40]]), d3.line()([[0, 80], [100, 60], [200, 40]])]);
  });
});

describe('the faded look', () => {
  const op = (el: Element) => (el as SVGElement).style.opacity;
  /** What the fade style makes of a mark: its own opacity × 0.3, rounded like Selection rounds. */
  const faded = (el: Element) => String(Math.round(Number(el.getAttribute('opacity') ?? 1) * 0.3 * 1e4) / 1e4);
  const cats = (extra: HarnessUpdate['categories'] = []) =>
    [{ name: 'cat', role: 'x', values: ['a', 'b', 'c'] }, ...extra];

  it('fade: every base bar fades to own × 0.3; shares keep their own look', () => {
    const { container } = bars([30, null, 0]);
    for (const b of all(container, '.ggpbi-bar')) expect(op(b)).toBe(faded(b));
    expect(all(container, '.ggpbi-xhl-share').map(op)).toEqual(['']);
  });

  it('grey: bases turn grey, the share keeps its colour', () => {
    const { container } = bars([30, null, 0], {
      objects: { layer1: { enabled: true, type: 'bar' }, selection: { style: 'grey' } },
    });
    expect(all(container, '.ggpbi-bar').map(b => b.getAttribute('fill'))).toEqual(Array(3).fill(SELECTION_GREY));
    expect(all(container, '.ggpbi-xhl-share')[0].getAttribute('fill')).not.toBe(SELECTION_GREY);
  });

  it('points: highlighted rows keep their look, the rest fade', () => {
    const { container } = renderVisual({
      categories: cats(),
      measures: [{ name: 'v', values: [100, 50, 80], highlights: [30, null, 0] }],
      objects: { layer1: { enabled: true, type: 'point' } },
    });
    const p = all(container, '.ggpbi-point');
    expect(p.map(op)).toEqual(['', faded(p[1]), '']);
  });

  it('text labels follow their row like points', () => {
    const { container } = renderVisual({
      categories: cats([{ name: 'lbl', role: 'label', values: ['A', 'B', 'C'] }]),
      measures: [{ name: 'v', values: [100, 50, 80], highlights: [30, null, 0] }],
      objects: { layer1: { enabled: true, type: 'text' } },
    });
    const t = all(container, '.ggpbi-text');
    expect(t).toHaveLength(3);
    expect(t.map(op)).toEqual(['', faded(t[1]), '']);
  });

  it('legend entries and end marks keep their look', () => {
    const { container } = renderVisual({
      categories: [
        { name: 'm', role: 'x', values: [1, 2, 3, 1, 2, 3] },
        { name: 's', role: 'color', values: ['p', 'p', 'p', 'q', 'q', 'q'] },
      ],
      measures: [{ name: 'v', values: [1, 2, 3, 4, 5, 6], highlights: [1, null, null, 4, 5, 6] }],
      objects: { layer1: { enabled: true, type: 'line', endPoint: true, endLabel: true } },
    });
    const kept = [
      ...all(container, '.ggpbi-legend-entry *'),
      ...all(container, '.ggpbi-end-point'),
      ...all(container, '.ggpbi-end-label'),
    ];
    expect(all(container, '.ggpbi-end-point').length).toBeGreaterThan(0);
    expect(all(container, '.ggpbi-legend-entry').length).toBeGreaterThan(0);
    expect(kept.filter(el => op(el) !== '')).toEqual([]);
    const lines = all(container, '.ggpbi-line').filter(l => !l.closest('.ggpbi-hit-layer'));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every(l => op(l) !== '')).toBe(true);
  });

  it('a highlight that arrives on the second update is drawn', () => {
    const rendered = bars();
    expect(all(rendered.container, '.ggpbi-xhl-share')).toHaveLength(0);
    updateVisual(rendered.visual, {
      categories: cats(),
      measures: [{ name: 'v', values: [100, 50, 80], highlights: [30, null, 0] }],
      objects: { layer1: { enabled: true, type: 'bar' } },
    });
    expect(all(rendered.container, '.ggpbi-xhl-share')).toHaveLength(1);
    for (const b of all(rendered.container, '.ggpbi-bar')) expect(op(b)).toBe(faded(b));
  });

  it('fallback geoms: a box with any highlighted row stays, the others fade', () => {
    const rows = [1, 2, 3, 4, 5].flatMap(v => [
      { g: 'g1', v, [H]: { v: v === 3 ? 3 : null } },
      { g: 'g2', v: v * 2, [H]: { v: null } },
    ]);
    const svg = ggpbi().data(rows).aes({ x: 'g', y: 'v' }).geom('boxplot').size(400, 300).renderTo(host());
    const boxes = all(svg, '.ggpbi-boxplot');
    expect(boxes).toHaveLength(2);
    expect(boxes.map(op)).toEqual(['', faded(boxes[1])]);
  });

  it('dashboards paint too (no Selection object)', () => {
    for (const b of all(bars([30, null, 0], { allowInteractions: false }).container, '.ggpbi-bar')) {
      expect(op(b)).toBe(faded(b));
    }
  });

  it('own selection wins: shares hide, bars show the own selection, clearing brings the highlight back', async () => {
    let current: string[] = [];
    const manager = {
      select: vi.fn((ids: string | string[]) => {
        const arr = Array.isArray(ids) ? ids : [ids];
        current = arr.length === current.length && arr.every(id => current.includes(id)) ? [] : [...arr];
        return Promise.resolve([...current]);
      }),
      clear: vi.fn(() => { current = []; return Promise.resolve(); }),
    };
    const rows = [
      { cat: 'a', v: 100, __selectionId: 'sid-a', [H]: { v: 30 } },
      { cat: 'b', v: 50, __selectionId: 'sid-b', [H]: { v: null } },
      { cat: 'c', v: 80, __selectionId: 'sid-c', [H]: { v: 80 } },
    ];
    const svg = ggpbi().data(rows as any).aes({ x: 'cat', y: 'v' }).geom('bar')
      .size(400, 300).selection({ selectionManager: manager as any }).renderTo(host());
    const flush = () => new Promise(r => setTimeout(r, 0));
    const [a, b, c] = all(svg, '.ggpbi-bar');
    const shares = () => all(svg, '.ggpbi-xhl-share');
    expect(shares()).toHaveLength(2);

    a.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();
    expect(shares().every(s => s.style.display === 'none')).toBe(true);
    expect([op(a), op(b), op(c)]).toEqual(['', faded(b), faded(c)]);   // faded once, never twice

    a.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();
    expect(shares().every(s => s.style.display === '')).toBe(true);
    expect([op(a), op(b), op(c)]).toEqual([faded(a), faded(b), faded(c)]);
  });

  it('a restored own selection and a highlight in one update: the own selection wins', () => {
    const { container } = bars([30, null, 80], { selected: ['id-1'] });
    const shares = all(container, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(2);
    expect(shares.every(s => s.style.display === 'none')).toBe(true);
    const [a, b, c] = all(container, '.ggpbi-bar');
    expect([op(a), op(b), op(c)]).toEqual([faded(a), '', faded(c)]);
  });

  it('selectedFill layer: bases do not fade', () => {
    const { container } = bars([30, null, null], {
      objects: { layer1: { enabled: true, type: 'bar', selectedFill: solid('#123456') } },
    });
    expect(all(container, '.ggpbi-bar').map(op)).toEqual(['', '', '']);
  });

  it('no highlights: no inline opacity anywhere', () => {
    expect(all(bars().container, '.ggpbi-bar').map(op)).toEqual(['', '', '']);
  });
});

describe('tooltips', () => {
  it('a highlighted bar’s tooltip adds “Selected”', () => {
    expect(hoverTooltip(bars([30, null, 0]), '.ggpbi-bar')).toContainEqual({ displayName: 'Selected', value: '30' });
  });

  it('“Selected” comes last, and a selected zero still shows', () => {
    const items = hoverTooltip(bars([0, null, null]), '.ggpbi-bar');
    expect(items[items.length - 1]).toEqual({ displayName: 'Selected', value: '0' });
  });

  it('horizontal bars with a numeric category: “Selected” is the measure’s share, not the category', () => {
    const r = renderVisual({
      categories: [{ name: 'yr', role: 'y', values: [2020, 2021, 2022] }],
      measures: [{ name: 'v', role: 'x', values: [100, 50, 80], highlights: [30, null, 0] }],
      objects: { layer1: { enabled: true, type: 'bar', orientation: 'y' } },
    });
    expect(all(r.container, '.ggpbi-xhl-share')).toHaveLength(1);
    const items = hoverTooltip(r, '.ggpbi-bar');
    expect(items[items.length - 1]).toEqual({ displayName: 'Selected', value: '30' });
  });

  it('an unselected bar and a chart without highlights add nothing', () => {
    const r = bars([null, 50, 80]);
    expect(hoverTooltip(r, '.ggpbi-bar').some(i => i.displayName === 'Selected')).toBe(false);
    expect(hoverTooltip(bars(), '.ggpbi-bar').some(i => i.displayName === 'Selected')).toBe(false);
  });
});

describe('facets and scale', () => {
  it('facets: each panel draws its own shares', () => {
    const rows = [
      { cat: 'a', panel: 'p1', v: 10, [H]: { v: null } },
      { cat: 'b', panel: 'p1', v: 20, [H]: { v: null } },
      { cat: 'a', panel: 'p2', v: 30, [H]: { v: 15 } },
      { cat: 'b', panel: 'p2', v: 40, [H]: { v: null } },
    ];
    const svg = ggpbi().data(rows).aes({ x: 'cat', y: 'v' }).geom('bar')
      .facet({ wrap: 'panel' }).size(640, 400).renderTo(host());
    const panels = all(svg, '.ggpbi-facet');
    expect(panels).toHaveLength(2);
    expect(panels.map(p => p.querySelectorAll('.ggpbi-xhl-share').length)).toEqual([0, 1]);
    const share = panels[1].querySelector('.ggpbi-xhl-share')!;
    const bar = panels[1].querySelector('.ggpbi-bar')!;
    expect(h(share) / h(bar)).toBeCloseTo(0.5, 6);
    // Both panels fade their bases: the highlight is active for the chart.
    for (const b of all(svg, '.ggpbi-bar')) expect((b as SVGElement).style.opacity).not.toBe('');
  });

  it('30,000 rows: the highlight costs at most twice the plain render (best of 3)', () => {
    const day = 86_400_000;
    const start = Date.UTC(1950, 0, 1);
    const plainRows = Array.from({ length: 30_000 }, (_, i) => ({
      date: new Date(start + i * day), v: 100 + 20 * Math.sin(i / 50) + (i % 7),
    }));
    const highlighted = plainRows.map((r, i) => ({ ...r, [H]: { v: i >= 10_000 && i < 20_000 ? r.v : null } }));
    const draw = (rows: object[]) => ggpbi().data(rows as any).aes({ x: 'date', y: 'v' })
      .geom('line').geom('point').size(900, 400).renderTo(host());
    const best = (rows: object[]) => {
      let t = Infinity;
      let svg!: SVGSVGElement;
      for (let k = 0; k < 3; k++) {
        const t0 = performance.now();
        svg = draw(rows);
        t = Math.min(t, performance.now() - t0);
        svg.parentElement?.remove();
      }
      return { t, svg };
    };
    const plain = best(plainRows);
    const hi = best(highlighted);
    expect(all(hi.svg, '.ggpbi-xhl-share')).toHaveLength(1);
    expect(hi.svg.querySelector('.ggpbi-xhl-share')!.tagName.toLowerCase()).toBe('path');
    expect(hi.t).toBeLessThanOrEqual(2 * plain.t);
  }, 60_000);
});

describe('fallback geoms and row marks (docs claims)', () => {
  const op = (el: Element) => (el as SVGElement).style.opacity;
  // Two series: g1 has one selected row, g2 none.
  const rows = [1, 2, 3, 4, 5, 6].flatMap(i => [
    { g: 'g1', x: i, v: i + (i % 3), x2: i + 0.5, v2: i + 1, lo: i - 1, hi: i + 2, [H]: { v: i === 3 ? i : null } },
    { g: 'g2', x: i, v: 2 * i + (i % 2), x2: i + 0.5, v2: 2 * i + 1, lo: 2 * i - 1, hi: 2 * i + 2, [H]: { v: null } },
  ]);
  const draw = (aes: object, geom: string, cfg: object = {}) =>
    ggpbi().data(rows).aes(aes as any).geom(geom as any, cfg as any).size(400, 300).renderTo(host());
  const staysThenFades = (marks: SVGElement[]) => {
    expect(marks).toHaveLength(2);
    expect(op(marks[0])).toBe('');
    expect(op(marks[1])).not.toBe('');
  };

  it('violin: a violin with any selected row stays, the other fades', () => {
    staysThenFades(all(draw({ x: 'g', y: 'v' }, 'violin'), '.ggpbi-violin'));
  });

  it('density: a curve with any selected row stays, the other fades', () => {
    staysThenFades(all(draw({ x: 'v', color: 'g' }, 'density'), '.ggpbi-density'));
  });

  it('smooth: a fit with any selected row stays, the other fades', () => {
    staysThenFades(all(draw({ x: 'x', y: 'v', color: 'g' }, 'smooth', { method: 'lm', se: false }), '.ggpbi-smooth-line'));
  });

  it('segments and point ranges follow their row', () => {
    const seg = all(draw({ x: 'x', y: 'v', xend: 'x2', yend: 'v2', color: 'g' }, 'segment'), '.ggpbi-segment');
    expect(seg.filter(s => op(s) === '')).toHaveLength(1);
    const pr = all(draw({ x: 'x', y: 'v', ymin: 'lo', ymax: 'hi', color: 'g' }, 'pointrange'), '.ggpbi-pointrange-dot');
    expect(pr.filter(p => op(p) === '')).toHaveLength(1);
  });

  it('the Selection card’s Fade to applies to the faded part', () => {
    const { container } = bars([30, null, null], {
      objects: { layer1: { enabled: true, type: 'bar' }, selection: { alpha: 0.5 } },
    });
    for (const b of all(container, '.ggpbi-bar')) {
      expect(op(b)).toBe(String(Math.round(Number(b.getAttribute('opacity') ?? 1) * 0.5 * 1e4) / 1e4));
    }
  });
});

describe('nothing matches', () => {
  it('all null: every mark fades and nothing is solid', () => {
    const { container } = bars([null, null, null]);
    expect(all(container, '.ggpbi-xhl-share')).toHaveLength(0);
    expect(all(container, '.ggpbi-bar').every(b => b.style.opacity !== '')).toBe(true);
  });
});

describe('interval geoms and stacked labels', () => {
  const op = (el: Element) => (el as SVGElement).style.opacity;
  const intervals = (type: string, x: Array<string | number> = ['a', 'b', 'c']) => renderVisual({
    categories: [{ name: 'g', role: 'x', values: x }],
    measures: [
      { name: 'mean', values: [5, 6, 7], highlights: [5, null, null] },
      { name: 'lo', values: [3, 4, 5], highlights: [3, null, null] },
      { name: 'hi', values: [8, 9, 10], highlights: [8, null, null] },
    ],
    objects: { layer1: { enabled: true, type } },
  });

  it('linerange, errorbar and crossbar follow their row: no shares, the unselected rows fade', () => {
    for (const [type, cls] of [
      ['linerange', '.ggpbi-linerange'],
      ['errorbar', '.ggpbi-errorbar, .ggpbi-errorbar-cap'],
      ['crossbar', '.ggpbi-crossbar, .ggpbi-crossbar-middle'],
    ] as const) {
      const { container } = intervals(type);
      expect(all(container, '.ggpbi-xhl-share')).toHaveLength(0);
      const marks = all(container, cls);
      const kept = marks.filter(m => op(m) === '');
      // One row of three is selected: its parts keep their look.
      expect(kept.length * 3).toBe(marks.length);
      expect(kept.every(m => (d3.select(m).datum() as { x: unknown }).x === 'a')).toBe(true);
    }
  });

  it('stacked labels follow their row; the stacked bars beneath get their shares', () => {
    const rows = [
      { cat: 'a', s: 's1', v: 40, [H]: { v: 10 } },
      { cat: 'a', s: 's2', v: 60, [H]: { v: null } },
      { cat: 'b', s: 's1', v: 30, [H]: { v: null } },
      { cat: 'b', s: 's2', v: 20, [H]: { v: null } },
    ];
    const svg = ggpbi()
      .data(rows)
      .aes({ x: 'cat', y: 'v', fill: 's' })
      .geom('bar', { position: 'stack' })
      .layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5 } as any, aes: { label: 'v' } })
      .size(400, 300)
      .renderTo(host());
    expect(all(svg, '.ggpbi-xhl-share')).toHaveLength(1);
    const labels = all(svg, '.ggpbi-text');
    expect(labels).toHaveLength(4);
    expect(labels.filter(t => op(t) === '').map(t => t.textContent)).toEqual(['40']);
  });

  it('pattern-filled bars: hatched bases fade, the share keeps the hatch', () => {
    const svg = ggpbi()
      .data([
        { m: 'a', sc: 'AC', v: 40, [H]: { v: 10 } },
        { m: 'b', sc: 'FC', v: 60, [H]: { v: 30 } },
        { m: 'c', sc: 'FC', v: 50, [H]: { v: null } },
      ])
      .aes({ x: 'm', y: 'v', pattern: 'sc' })
      .geom('col', { alpha: 1 })
      .scale({ pattern: { values: { FC: 'stripe' } } } as any)
      .size(400, 300)
      .renderTo(host());
    const bases = all(svg, '.ggpbi-bar');
    expect(bases.every(b => op(b) === '0.3')).toBe(true);
    const shares = all(svg, '.ggpbi-xhl-share');
    expect(shares).toHaveLength(2);
    expect(shares.map(s => s.getAttribute('fill')?.startsWith('url(#'))).toEqual([false, true]);
    expect(shares[1].getAttribute('fill')).toBe(bases[1].getAttribute('fill'));
  });
});
