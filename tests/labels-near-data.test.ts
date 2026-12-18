/**
 * Labels close to the data (IBCS SI 3.1, UN 2.3, UN 4.1): value labels in
 * stacked segments, labels over dodged bars, variance labels beside bars,
 * series names beside the last column — and the scale room text needs.
 *
 * Three ggplot2 behaviours under test:
 * - geom_text(position = position_stack(vjust =)) stacks labels like bars
 *   and puts each at vjust of its segment; position_dodge(width =) lines
 *   labels up over dodged bars.
 * - position_nudge() moves the data: the scale trains on the moved
 *   positions — it does not grow by a pixel estimate per layer.
 * - text gets room only where its labels reach past the trained range.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi, themeBusiness } from '../src/index';
import * as d3 from 'd3';
import { buildPlot, textPadSides, bandTextPaddingOuter } from '../src/pipeline';
import { positionText, nudgedPosition } from '../src/position';
import { parseR } from '../src/r-parse';
import { specToR } from '../src/r-codegen';
import { computePaneWriteback } from '../src/pane-writeback';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { GgpbiFormattingSettings } from '../src/formatting-settings';
import type { PlotSpec, GeomConfig } from '../src/types';
import type { BoundPoint } from '../src/bind-data';

// Invented quarterly figures for three product lines.
const sales = [
  { q: 'Q1', p: 'A', v: 20 }, { q: 'Q1', p: 'B', v: 12 }, { q: 'Q1', p: 'C', v: 8 },
  { q: 'Q2', p: 'A', v: 23 }, { q: 'Q2', p: 'B', v: 13 }, { q: 'Q2', p: 'C', v: 10 },
  { q: 'Q3', p: 'A', v: 26 }, { q: 'Q3', p: 'B', v: 14 }, { q: 'Q3', p: 'C', v: 12 },
];

// Invented variances by region.
const deltas = [
  { r: 'North', d: 10 }, { r: 'South', d: -5 }, { r: 'East', d: 13 }, { r: 'West', d: -7 },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const num = (e: Element, a: string) => parseFloat(e.getAttribute(a) ?? 'NaN');
const bars = () => [...el.querySelectorAll('.ggpbi-bar')];
const texts = () => [...el.querySelectorAll('.ggpbi-text')];
/** A text node's x/y plus its layer's translate (nudge). */
const textPos = (t: Element): [number, number] => {
  const layer = t.closest('.ggpbi-layer-text');
  const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(layer?.getAttribute('transform') ?? '');
  return [num(t, 'x') + (m ? parseFloat(m[1]) : 0), num(t, 'y') + (m ? parseFloat(m[2]) : 0)];
};

// ---------------------------------------------------------------------------
// 1. Text stacks like bars
// ---------------------------------------------------------------------------

describe('positionText — position_stack / position_fill for labels', () => {
  const pts = (rows: Array<{ x: string; y: number; fill: string }>): BoundPoint[] => rows;
  const geom = (extra: Partial<GeomConfig> = {}): GeomConfig =>
    ({ type: 'text', position: 'stack', ...extra }) as GeomConfig;

  it('puts each label at stackVjust of its segment, in the bars\' group order', () => {
    const out = positionText(pts([
      { x: 'a', y: 10, fill: 'A' }, { x: 'a', y: 6, fill: 'B' }, { x: 'b', y: 4, fill: 'A' },
    ]), geom({ stackVjust: 0.5 }));
    expect(out.map(d => d.y)).toEqual([5, 13, 2]);
    // The value it stacked stays readable.
    expect(out.map(d => d._value)).toEqual([10, 6, 4]);
  });

  it('defaults to the top of the segment, like ggplot2 (vjust = 1)', () => {
    const out = positionText(pts([{ x: 'a', y: 10, fill: 'A' }, { x: 'a', y: 6, fill: 'B' }]), geom());
    expect(out.map(d => d.y)).toEqual([10, 16]);
  });

  it('stacks negative values in their own stack below zero', () => {
    const out = positionText(pts([
      { x: 'a', y: 10, fill: 'A' }, { x: 'a', y: -4, fill: 'B' }, { x: 'a', y: -2, fill: 'C' },
    ]), geom({ stackVjust: 0 }));
    // vjust 0 is the lower edge on the axis, for a negative segment too.
    expect(out.map(d => d.y)).toEqual([0, -4, -6]);
  });

  it('position_fill(vjust =) works on shares of the stack', () => {
    const out = positionText(pts([{ x: 'a', y: 3, fill: 'A' }, { x: 'a', y: 1, fill: 'B' }]),
      geom({ position: 'fill', stackVjust: 0.5 }));
    expect(out[0].y).toBeCloseTo(0.375, 9);
    expect(out[1].y).toBeCloseTo(0.875, 9);
  });

  it('stacks along x for horizontal bars', () => {
    const out = positionText([{ y: 'a', x: 3, fill: 'A' }, { y: 'a', x: 5, fill: 'B' }], geom({ stackVjust: 0.5 }), 'y');
    expect(out.map(d => d.x)).toEqual([1.5, 5.5]);
    expect(out.map(d => d.y)).toEqual(['a', 'a']);
  });

  it('a blank value draws no label and leaves the stack alone', () => {
    const out = positionText([
      { x: 'a', y: null, fill: 'A' }, { x: 'a', y: 6, fill: 'B' },
    ] as unknown as BoundPoint[], geom({ stackVjust: 0.5 }));
    expect(out[0].y).toBeNull();
    expect(out[1].y).toBe(3);
  });

  it('identity and nudge leave the rows alone', () => {
    const rows = pts([{ x: 'a', y: 10, fill: 'A' }, { x: 'a', y: 6, fill: 'B' }]);
    expect(positionText(rows, geom({ position: 'identity' })).map(d => d.y)).toEqual([10, 6]);
    expect(positionText(rows, geom({ position: 'nudge' })).map(d => d.y)).toEqual([10, 6]);
  });
});

describe('stacked labels in the chart', () => {
  const stacked = (extra: Record<string, unknown> = {}) =>
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p', label: 'v' })
      .geom('col', { position: 'stack' })
      .geom('text', { position: 'stack', stackVjust: 0.5, ...extra })
      .size(500, 300);

  it('centres every label in its bar segment', () => {
    stacked().renderTo(el);
    const b = bars();
    const t = texts();
    expect(t).toHaveLength(b.length);
    b.forEach((bar, i) => {
      const [x, y] = textPos(t[i]);
      expect(x).toBeCloseTo(num(bar, 'x') + num(bar, 'width') / 2, 6);
      expect(y).toBeCloseTo(num(bar, 'y') + num(bar, 'height') / 2, 6);
    });
    // The labels read the values, not their stack positions.
    expect(t.map(e => e.textContent)).toEqual(sales.map(s => String(s.v)));
  });

  it('a label template reads {y} as the value, not the stack position', () => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p' })
      .geom('col')
      .geom('text', { position: 'stack', stackVjust: 0.5, labelTemplate: '{y}' })
      .size(500, 300).renderTo(el);
    expect(texts().map(e => e.textContent)).toEqual(sales.map(s => String(s.v)));
  });

  it('text alone trains the scale on its stacked positions', () => {
    const built = buildPlot({
      data: sales, aes: { x: 'q', y: 'v', fill: 'p', label: 'v' },
      layers: [{ geom: { type: 'text', position: 'stack' } }], width: 500, height: 300,
    });
    // Q3 tops out at 26 + 14 + 12 = 52.
    expect((built.scales.y.domain() as number[])[1]).toBeGreaterThanOrEqual(52);
  });

  it('stacks along x over horizontal bars', () => {
    ggpbi().data(sales).aes({ y: 'q', x: 'v', fill: 'p', label: 'v' })
      .geom('col', { orientation: 'y' })
      .geom('text', { position: 'stack', stackVjust: 0.5 })
      .size(500, 300).renderTo(el);
    const b = bars();
    texts().forEach((t, i) => {
      const [x, y] = textPos(t);
      expect(x).toBeCloseTo(num(b[i], 'x') + num(b[i], 'width') / 2, 6);
      expect(y).toBeCloseTo(num(b[i], 'y') + num(b[i], 'height') / 2, 6);
    });
  });

  it('stacks in every facet panel too', () => {
    const data = sales.map(s => ({ ...s, region: s.q === 'Q1' ? 'East' : 'West' }));
    ggpbi().data(data).aes({ x: 'q', y: 'v', fill: 'p', label: 'v' })
      .geom('col').geom('text', { position: 'stack', stackVjust: 0.5 })
      .facet({ col: 'region' })
      .size(600, 300).renderTo(el);
    const b = bars();
    const t = texts();
    expect(t).toHaveLength(b.length);
    t.forEach((e, i) => {
      expect(textPos(e)[1]).toBeCloseTo(num(b[i], 'y') + num(b[i], 'height') / 2, 6);
    });
  });
});

describe('dodged labels over dodged bars — position_dodge(width = 0.9)', () => {
  it('puts each label over the centre of its bar', () => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p', label: 'v' })
      .geom('col', { position: 'dodge' })
      .geom('text', { position: 'dodge', vjust: 0 })
      .size(500, 300).renderTo(el);
    const b = bars();
    const t = texts();
    expect(t).toHaveLength(b.length);
    b.forEach((bar, i) => {
      expect(textPos(t[i])[0]).toBeCloseTo(num(bar, 'x') + num(bar, 'width') / 2, 6);
      expect(textPos(t[i])[1]).toBeCloseTo(num(bar, 'y'), 6);
    });
  });

  it('follows narrower bars when given their width', () => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p', label: 'v' })
      .geom('col', { position: 'dodge', width: 0.6 })
      .geom('text', { position: 'dodge', width: 0.6 })
      .size(500, 300).renderTo(el);
    const b = bars();
    texts().forEach((t, i) => {
      expect(textPos(t)[0]).toBeCloseTo(num(b[i], 'x') + num(b[i], 'width') / 2, 6);
    });
  });
});

// ---------------------------------------------------------------------------
// 2. position_nudge trains the scale where the marks land
// ---------------------------------------------------------------------------

describe('nudgedPosition — position_nudge in the scale\'s transformed space', () => {
  it('adds data units on a linear axis, days on a time axis', () => {
    expect(nudgedPosition(13, 'linear', 0.5)).toBe(13.5);
    expect(nudgedPosition(0, 'time', 2)).toBe(2 * 86400000);
  });
  it('multiplies by 10^nudge on a log axis and moves square roots on a sqrt axis', () => {
    expect(nudgedPosition(10, 'log', 1)).toBeCloseTo(100, 9);
    expect(nudgedPosition(4, 'sqrt', 1)).toBeCloseTo(9, 9);
  });
  it('leaves a value alone without a nudge', () => {
    expect(nudgedPosition(7, 'linear', 0)).toBe(7);
    expect(nudgedPosition(7, 'linear', undefined)).toBe(7);
  });
});

describe('a nudged label layer on a continuous axis', () => {
  // The variance bars with labels beside their ends, the label layers
  // filtered by sign — before the fix the x domain grew to −10…20 (one
  // layer) and the bars shrank to a tenth (two layers).
  const spec = (layers: PlotSpec['layers']): PlotSpec => ({
    data: deltas, aes: { y: 'r', x: 'd', label: 'd' }, layers, width: 500, height: 240,
  });
  const col = { geom: { type: 'col', orientation: 'y' } } as PlotSpec['layers'][number];
  const right = { geom: { type: 'text', hjust: 0, position: 'nudge', nudgeX: 0.5, filter: (d: any) => d.d >= 0 } } as PlotSpec['layers'][number];
  const left = { geom: { type: 'text', hjust: 1, position: 'nudge', nudgeX: -0.5, filter: (d: any) => d.d < 0 } } as PlotSpec['layers'][number];

  it('trains the x scale on the nudged positions, plus room for the labels', () => {
    const [lo, hi] = buildPlot(spec([col, right])).scales.x.domain() as number[];
    // ggplot2: the data −7 … 13.5 (the nudged 13), expanded by 5 %.
    expect(lo).toBeCloseTo(-7 - 0.05 * 20.5, 6);
    expect(hi).toBeGreaterThan(13.5);
    // Room for one label "13" (2 characters) — not the layer's own 3-unit
    // span blown up to the panel width.
    expect(hi).toBeLessThan(16);
  });

  it('keeps the bars at their size with labels on both sides', () => {
    const plain = buildPlot(spec([col])).scales.x;
    const labelled = buildPlot(spec([col, right, left])).scales.x;
    const span = (s: any) => s.domain()[1] - s.domain()[0];
    expect(span(labelled) / span(plain)).toBeLessThan(1.5);
  });

  it('trains the same way in facet panels', () => {
    const data = deltas.map(d => ({ ...d, half: d.r === 'North' || d.r === 'South' ? 'one' : 'two' }));
    ggpbi().data(data).aes({ y: 'r', x: 'd', label: 'd' })
      .geom('col', { orientation: 'y' })
      .layer({ geom: { type: 'text', hjust: 0, position: 'nudge', nudgeX: 0.5, filter: (d: any) => d.d >= 0 } })
      .facet({ col: 'half' })
      .size(600, 240).renderTo(el);
    // The longest bar (13) still takes most of its panel.
    const widest = Math.max(...bars().map(b => num(b, 'width')));
    expect(widest).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------
// 3. Text room by justification
// ---------------------------------------------------------------------------

describe('textPadSides — room by where labels reach', () => {
  const text = (geom: Record<string, unknown>, rows: BoundPoint[]) =>
    textPadSides([{ type: 'text', ...geom } as GeomConfig], [rows], 'x', 'linear', 100, [0, 10]);
  const label = (x: number, s = 'abcde') => ({ x, y: 1, label: s }); // 5 × 12 × 0.6 = 36 px

  it('right-aligned labels at the top of the range need room on the left only, and there is plenty', () => {
    expect(text({ hjust: 1 }, [label(10)])).toEqual([0, 0]);
  });
  it('left-aligned labels at the top of the range reach their full width past it', () => {
    const [lo, hi] = text({ hjust: 0 }, [label(10)]);
    expect(lo).toBe(0);
    expect(hi).toBeCloseTo(36, 9);
  });
  it('centred labels reach half their width each way', () => {
    expect(text({}, [label(0), label(10)])).toEqual([18, 18]);
  });
  it('labels well inside the range need none', () => {
    expect(text({ hjust: 0 }, [label(2)])).toEqual([0, 0]);
  });
  it('inward labels never leave the panel', () => {
    expect(text({ hjust: 'inward' }, [label(0), label(10)])).toEqual([0, 0]);
  });
  it('rotated and repelled labels keep the fixed 2 em', () => {
    expect(text({ repel: true }, [label(5)])).toEqual([24, 24]);
    expect(text({ angle: 90 }, [label(5)])).toEqual([24, 24]);
  });
  it('labels above their point need room at the top of a y axis', () => {
    const rows = [{ x: 'a', y: 10, label: 'x' }];
    const [lo, hi] = textPadSides([{ type: 'text', vjust: 0 } as GeomConfig], [rows], 'y', 'linear', 100, [0, 10]);
    expect(lo).toBe(0);
    expect(hi).toBeCloseTo(0.8 * 12, 9);
  });
  it('a band axis needs none (its outer padding holds the labels)', () => {
    expect(textPadSides([{ type: 'text' } as GeomConfig], [[label(0)]], 'x', 'ordinal', 100, undefined)).toEqual([0, 0]);
  });
});

describe('right-aligned numbers end at the right of their column', () => {
  it('a table column 0 … 1 with hjust = 1 at x = 1 keeps only the 5 % expansion', () => {
    const rows = [
      { r: 'North', x: 1, z: 0, value: 1200 }, { r: 'South', x: 1, z: 0, value: 950 },
    ];
    const built = buildPlot({
      data: rows, aes: { y: 'r', x: 'x', label: 'value' },
      layers: [{ geom: { type: 'text', hjust: 1 } }, { geom: { type: 'blank' }, aes: { x: 'z' } }],
      width: 300, height: 200,
    });
    const [lo, hi] = built.scales.x.domain() as number[];
    expect(hi).toBeCloseTo(1.05, 9);
    expect(lo).toBeCloseTo(-0.05, 9);
  });
});

// ---------------------------------------------------------------------------
// Series names instead of a legend (IBCS SI 3.1)
// ---------------------------------------------------------------------------

describe('series names beside the last column — stacked, then nudged', () => {
  const names = (extra: Record<string, unknown> = {}) => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p' })
      .geom('col', { width: 0.6 })
      .layer({
        geom: { type: 'text', position: 'stack', stackVjust: 0.5, hjust: 0, nudgeX: 0.35, filter: (d: any) => d.q === 'Q3', ...extra },
        aes: { label: 'p' },
      })
      .size(500, 300).renderTo(el);
  };

  it('puts each name at the middle of its segment of the last column, right of the bar', () => {
    names();
    const q3 = bars().slice(6);
    const t = texts();
    expect(t.map(n => n.textContent)).toEqual(['A', 'B', 'C']);
    t.forEach((n, i) => {
      const [x, y] = textPos(n);
      expect(y).toBeCloseTo(num(q3[i], 'y') + num(q3[i], 'height') / 2, 6);
      expect(x).toBeGreaterThan(num(q3[i], 'x') + num(q3[i], 'width'));
      expect(n.getAttribute('text-anchor')).toBe('start');
    });
  });

  it('widens the category axis so long names stay inside the panel', () => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p' })
      .geom('col', { width: 0.6 })
      .layer({
        geom: { type: 'text', position: 'stack', stackVjust: 0.5, hjust: 0, nudgeX: 0.35, filter: (d: any) => d.q === 'Q3', labelTemplate: 'Product line {label}' },
        aes: { label: 'p' },
      })
      .size(500, 300).renderTo(el);
    const panelWidth = num(el.querySelector('.ggpbi-geom-clip')!.closest('svg')!.querySelector('clipPath rect')!, 'width');
    for (const n of texts()) {
      const right = textPos(n)[0] + n.textContent!.length * 12 * 0.6;
      expect(right).toBeLessThanOrEqual(panelWidth + 0.5);
    }
  });
});

describe('bandTextPaddingOuter — room past the outer bands', () => {
  const geom = (extra: Record<string, unknown>) => ({ type: 'text', ...extra }) as GeomConfig;
  const rows = [{ x: 'c', y: 1, label: 'abcdefghij' }]; // 10 × 7.2 = 72 px

  it('is zero for centred labels that fit their band', () => {
    expect(bandTextPaddingOuter([geom({})], [[{ x: 'c', y: 1, label: 'ab' }]], ['a', 'b', 'c'], 300, 0.1)).toBe(0);
  });

  it('makes the last band\'s right room hold a left-aligned, nudged label', () => {
    const levels = ['a', 'b', 'c'];
    const pO = bandTextPaddingOuter([geom({ hjust: 0, position: 'stack', nudgeX: 0.35 })], [rows], levels, 300, 0.1);
    const band = d3.scaleBand<string>().domain(levels).range([0, 300]).paddingInner(0.1).paddingOuter(pO);
    const start = band('c')! + band.bandwidth() / 2 + 0.35 * band.step();
    expect(start + 72).toBeCloseTo(300, 6);
  });
});

// ---------------------------------------------------------------------------
// Code dialects and the Format Pane
// ---------------------------------------------------------------------------

describe('ggplot2 dialect: position_stack(vjust =), position_fill(vjust =), position_dodge(width =)', () => {
  const spec = (geom: Record<string, unknown>): PlotSpec => ({
    aes: { x: 'q', y: 'v', fill: 'p', label: 'v' },
    layers: [{ geom: { type: 'col' } }, { geom: { type: 'text', ...geom } as never }],
  });

  it('writes the place in the segment as a position parameter', () => {
    expect(specToR(spec({ position: 'stack', stackVjust: 0.5 })))
      .toContain('geom_text(position = position_stack(vjust = 0.5))');
    expect(specToR(spec({ position: 'fill', stackVjust: 0.5 })))
      .toContain('geom_text(position = position_fill(vjust = 0.5))');
    expect(specToR(spec({ position: 'stack' }))).toContain('geom_text(position = "stack")');
  });

  it('keeps the text vjust apart from the stack vjust', () => {
    expect(specToR(spec({ position: 'stack', stackVjust: 1, vjust: 0 })))
      .toContain('geom_text(position = position_stack(vjust = 1), vjust = 0)');
  });

  it('writes the dodge width of text inside position_dodge()', () => {
    expect(specToR(spec({ position: 'dodge' }))).toContain('geom_text(position = position_dodge(width = 0.9))');
    const r = specToR(spec({ position: 'dodge', width: 0.6 }));
    expect(r).toContain('geom_text(position = position_dodge(width = 0.6))');
    expect(r).not.toMatch(/geom_text\([^)]*\bwidth = 0.6,/);
  });

  it('reads them back', () => {
    const read = (layer: string) => {
      const res = parseR(`ggplot(d, aes(q, v, fill = p, label = v)) +\n  geom_col() +\n  ${layer}`);
      expect(res.ok).toBe(true);
      return res.ok ? res.patch.layers[1].opts : undefined;
    };
    expect(read('geom_text(position = position_stack(vjust = 0.5))')).toEqual({ position: 'stack', stackVjust: 0.5 });
    expect(read('geom_text(position = position_fill(vjust = 0.5), vjust = 0)')).toEqual({ position: 'fill', stackVjust: 0.5, vjust: 0 });
    expect(read('geom_text(position = position_stack())')).toEqual({ position: 'stack' });
    expect(read('geom_text(position = position_dodge(width = 0.9))')).toEqual({ position: 'dodge', width: 0.9 });
  });

  it('round-trips a stacked label layer', () => {
    const r = specToR(spec({ position: 'stack', stackVjust: 0.5, hjust: 0 }));
    const res = parseR(r);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.patch.layers[1].opts).toEqual({ position: 'stack', stackVjust: 0.5, hjust: 0 });
  });

  it('writes stacked text moved after stacking as ggpp::position_stacknudge() and reads it back', () => {
    const r = specToR(spec({ position: 'stack', stackVjust: 0.5, nudgeX: 0.35, hjust: 0 }));
    expect(r).toContain('geom_text(position = ggpp::position_stacknudge(vjust = 0.5, x = 0.35), hjust = 0)');
    const res = parseR(r);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.patch.layers[1].opts).toEqual({ position: 'stack', stackVjust: 0.5, nudgeX: 0.35, hjust: 0 });
    const plain = parseR('ggplot(d, aes(q, v)) +\n  geom_text(position = position_stacknudge(y = 2))');
    expect(plain.ok).toBe(true);
    if (plain.ok) expect(plain.patch.layers[0].opts).toEqual({ position: 'stack', nudgeY: 2 });
    expect(parseR('ggplot(d, aes(q, v)) +\n  geom_col(position = ggpp::position_stacknudge(x = 1))').ok).toBe(false);
  });

  it('reads position_dodge(width = 0.9) on bars as plain dodge and rejects other bar dodge widths', () => {
    const ok = parseR('ggplot(d, aes(q, v, fill = p)) +\n  geom_col(position = position_dodge(width = 0.9))');
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.patch.layers[0].opts).toEqual({ position: 'dodge' });
    expect(parseR('ggplot(d, aes(q, v, fill = p)) +\n  geom_col(position = position_dodge(width = 0.5))').ok).toBe(false);
    expect(parseR('ggplot(d, aes(q, v, fill = p)) +\n  geom_text(position = position_stack(reverse = TRUE))').ok).toBe(false);
  });
});

describe('ggpbi code and the Format Pane', () => {
  it('stackVjust lands on the layer card\'s Place in segment', () => {
    const code = "ggpbi()\n  .aes({ x: 'q', y: 'v' })\n  .geom('text', { position: 'stack', stackVjust: 0.5 })\n  .renderTo(element);";
    const live: PlotSpec = { data: [{ q: 'a', v: 1 }], aes: { x: 'q', y: 'v' }, layers: [{ geom: { type: 'point' } }] };
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const result = computePaneWriteback(parsed.patch, live, applyCodeEdit(live, parsed.patch), {});
    const layer1 = result.instances.find(i => i.objectName === 'layer1');
    expect(layer1?.properties).toMatchObject({ position: 'stack', stackVjust: 0.5 });
    expect(result.residual).toBe(false);
  });

  it('shows Place in segment for stacked text and Width for dodged text', () => {
    const model = new GgpbiFormattingSettings();
    const card = model.cards.find(c => c.name === 'layer1') as any;
    card.type.value = { value: 'text', displayName: 'Text' };
    card.position.value = { value: 'stack', displayName: 'Stacked' };
    card.onPreProcess();
    expect(card.stackVjust.visible).toBe(true);
    expect(card.nudgeX.visible).toBe(true);
    expect(card.width.visible).toBe(false);
    card.position.value = { value: 'dodge', displayName: 'Dodge' };
    card.onPreProcess();
    expect(card.stackVjust.visible).toBe(false);
    expect(card.width.visible).toBe(true);
    card.type.value = { value: 'bar', displayName: 'Bar' };
    card.position.value = { value: 'stack', displayName: 'Stacked' };
    card.onPreProcess();
    expect(card.stackVjust.visible).toBe(false);
    expect(card.nudgeX.visible).toBe(false);
  });

  it('Power BI: a text layer with Position Stacked and Place in segment 0.5 centres its labels', async () => {
    const { renderVisual } = await import('./helpers/pbi-host');
    const { container } = renderVisual({
      width: 500, height: 300,
      categories: [
        { name: 'q', role: 'x', values: sales.map(s => s.q) },
        { name: 'p', role: 'fill', values: sales.map(s => s.p) },
      ],
      measures: [
        { name: 'v', values: sales.map(s => s.v) },
        { name: 'lbl', role: 'label', values: sales.map(s => String(s.v)) },
      ],
      objects: {
        layer1: { enabled: true, type: 'bar', position: 'stack' },
        layer2: { enabled: true, type: 'text', position: 'stack', stackVjust: 0.5 },
      },
    });
    const b = [...container.querySelectorAll('.ggpbi-bar')];
    const t = [...container.querySelectorAll('.ggpbi-text')];
    expect(t).toHaveLength(b.length);
    for (const [i, bar] of b.entries()) {
      expect(num(t[i], 'y')).toBeCloseTo(num(bar, 'y') + num(bar, 'height') / 2, 6);
    }
  });
});

describe('Business-chart look with themeBusiness — no y labels, the scale still fits the totals', () => {
  it('renders without a y axis label', () => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', fill: 'p', label: 'v' })
      .geom('col').geom('text', { position: 'stack', stackVjust: 0.5 })
      .theme(themeBusiness()).size(500, 300).renderTo(el);
    expect(texts()).toHaveLength(sales.length);
  });
});

describe('a colour set on a text layer wins over the Color mapping (ggplot2 parameter)', () => {
  it('mapped labels take the scale, a layer colour overrides it', () => {
    ggpbi().data(sales).aes({ x: 'q', y: 'v', color: 'p', label: 'p' })
      .geom('text')
      .geom('text', { color: '#333333', vjust: 0 })
      .scale({ color: { values: { A: '#FFFFFF', B: '#FFFFFF', C: '#000000' } } })
      .size(500, 300).renderTo(el);
    const [mapped, fixed] = [...el.querySelectorAll('.ggpbi-layer-text')]
      .map(l => [...l.querySelectorAll('.ggpbi-text')].map(t => t.getAttribute('fill')));
    expect(mapped.slice(0, 3)).toEqual(['#FFFFFF', '#FFFFFF', '#000000']);
    expect(new Set(fixed)).toEqual(new Set(['#333333']));
  });
});
