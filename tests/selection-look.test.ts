/**
 * How a selection looks (#321, step 1).
 *
 * A selection shows only through alpha (default) or grey — nothing is
 * added to the chart, and every mark gets its own look back when the
 * selection clears. The old default painted a 2 px orange outline on
 * selected marks, wiped every mark's own outline, and pushed marks with
 * their own alpha (areas at 0.15) to full opacity.
 */
import { describe, it, expect } from 'vitest';
import * as d3 from 'd3';
import { Selection, SELECTION_GREY } from '../src/selection';
import type { SelectionConfig } from '../src/types';
import { GgpbiFormattingSettings } from '../src/formatting-settings';
import { renderVisual } from './helpers/pbi-host';
import { ggpbi } from '../src/index';

interface MarkSpec {
  id: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: string;
  opacity?: string;
}

/** Marks drawn the way the scene renderer draws them: presentation attributes. */
function marks(specs: MarkSpec[], config: SelectionConfig = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const svg = d3.select(container).append('svg');
  const sel = svg.selectAll('circle')
    .data(specs.map((s) => ({ datum: { id: s.id } })))
    .join('circle')
    .attr('class', 'ggpbi-point')
    .each(function (_d, i) {
      const s = specs[i];
      const el = d3.select(this);
      if (s.fill != null) el.attr('fill', s.fill);
      if (s.stroke != null) el.attr('stroke', s.stroke);
      if (s.strokeWidth != null) el.attr('stroke-width', s.strokeWidth);
      if (s.opacity != null) el.attr('opacity', s.opacity);
    });
  const selection = new Selection({ key: (d) => d.id, ...config });
  selection.attach(sel as any);
  const nodes = sel.nodes() as SVGElement[];
  return { selection, nodes };
}

const pick = (selection: Selection, id: string) => selection.select([{ id }]);

describe('selection look: fade (default)', () => {
  it('fade is the default, with alpha 0.3', () => {
    const { selection, nodes } = marks([{ id: 'a', fill: '#111' }, { id: 'b', fill: '#222' }]);
    pick(selection, 'a');
    expect(nodes[1].style.opacity).toBe('0.3');
  });

  it('unselected marks fade to their own alpha × alpha, selected keep their own look', () => {
    const { selection, nodes } = marks(
      [{ id: 'a', fill: '#111', opacity: '0.5' }, { id: 'b', fill: '#222', opacity: '0.5' }],
      { alpha: 0.3 },
    );
    pick(selection, 'a');
    expect(Number(nodes[1].style.opacity)).toBeCloseTo(0.15, 10);
    // The selected mark is left alone: its own opacity="0.5" still applies.
    expect(nodes[0].style.opacity).toBe('');
    expect(nodes[0].getAttribute('opacity')).toBe('0.5');
  });

  it('no outline is added to a selected mark', () => {
    const { selection, nodes } = marks([{ id: 'a', fill: '#111' }, { id: 'b', fill: '#222' }]);
    pick(selection, 'a');
    expect(nodes[0].getAttribute('stroke')).toBeNull();
    expect(nodes[0].getAttribute('stroke-width')).toBeNull();
  });

  it("a mark's own outline survives select and clear", () => {
    const { selection, nodes } = marks([
      { id: 'a', fill: '#111', stroke: '#333', strokeWidth: '1.5' },
      { id: 'b', fill: '#222', stroke: '#333', strokeWidth: '1.5' },
    ]);
    pick(selection, 'a');
    for (const n of nodes) {
      expect(n.getAttribute('stroke')).toBe('#333');
      expect(n.getAttribute('stroke-width')).toBe('1.5');
    }
    selection.clear();
    for (const n of nodes) {
      expect(n.getAttribute('stroke')).toBe('#333');
      expect(n.getAttribute('stroke-width')).toBe('1.5');
    }
  });

  it('clear restores every mark exactly', () => {
    const { selection, nodes } = marks([
      { id: 'a', fill: '#111', opacity: '0.15' },
      { id: 'b', fill: '#222' },
    ]);
    pick(selection, 'a');
    selection.clear();
    expect(nodes.map((n) => n.style.opacity)).toEqual(['', '']);
    expect(nodes[0].getAttribute('opacity')).toBe('0.15');
    expect(nodes.map((n) => n.getAttribute('fill'))).toEqual(['#111', '#222']);
  });

  it('a mouse click shows no focus ring: the ring is for keyboard focus only', () => {
    // Marks carry tabindex, so a click focuses them; a plain :focus rule
    // would draw a 2 px blue box around the clicked mark in Chromium hosts.
    marks([{ id: 'a' }]);
    const css = document.getElementById('ggpbi-focus-style')?.textContent ?? '';
    expect(css).toContain('.ggpbi-bar:focus-visible');
    expect(css).not.toMatch(/:focus\s*[,{]/);
  });

  it('the focus ring needs a keyboard: a pointer press turns it off, a key press back on', () => {
    // Power BI Desktop's Chromium matches :focus-visible on a mouse click
    // too, so :focus-visible alone still drew a blue box around a clicked
    // point. The ring now also needs the document to be in keyboard mode.
    marks([{ id: 'a' }]);
    const root = document.documentElement;
    const css = document.getElementById('ggpbi-focus-style')?.textContent ?? '';
    for (const cls of ['point', 'bar', 'text']) {
      expect(css).toContain(`[data-ggpbi-keyboard] .ggpbi-${cls}:focus-visible`);
    }

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(root.hasAttribute('data-ggpbi-keyboard')).toBe(true);

    // Shift+click: the Shift keydown comes first, the press still wins.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(root.hasAttribute('data-ggpbi-keyboard')).toBe(false);
  });

  it('alpha is clamped to [0, 1]', () => {
    const high = marks([{ id: 'a' }, { id: 'b' }], { alpha: 1.5 });
    pick(high.selection, 'a');
    expect(high.nodes[1].style.opacity).toBe('1');

    const low = marks([{ id: 'a' }, { id: 'b' }], { alpha: -1 });
    pick(low.selection, 'a');
    expect(low.nodes[1].style.opacity).toBe('0');
  });
});

describe('selection look: grey', () => {
  it('unselected marks turn grey; opacity is untouched', () => {
    const { selection, nodes } = marks(
      [{ id: 'a', fill: '#111', stroke: '#333' }, { id: 'b', fill: '#222', stroke: '#444' }],
      { style: 'grey' },
    );
    pick(selection, 'a');
    expect(SELECTION_GREY).toBe('#BEBEBE');
    expect(nodes[1].getAttribute('fill')).toBe(SELECTION_GREY);
    expect(nodes[1].getAttribute('stroke')).toBe(SELECTION_GREY);
    expect(nodes[1].style.opacity).toBe('');
    // The selected mark keeps its colours.
    expect(nodes[0].getAttribute('fill')).toBe('#111');
    expect(nodes[0].getAttribute('stroke')).toBe('#333');
  });

  it('leaves an unset or "none" stroke and fill alone', () => {
    const { selection, nodes } = marks(
      [{ id: 'a', fill: '#111' }, { id: 'b', fill: 'none', stroke: '#444' }, { id: 'c', fill: '#333' }],
      { style: 'grey' },
    );
    pick(selection, 'a');
    expect(nodes[1].getAttribute('fill')).toBe('none');
    expect(nodes[1].getAttribute('stroke')).toBe(SELECTION_GREY);
    expect(nodes[2].getAttribute('stroke')).toBeNull();
  });

  it('clear restores the original colours', () => {
    const { selection, nodes } = marks(
      [{ id: 'a', fill: '#111' }, { id: 'b', fill: '#222', stroke: '#444' }],
      { style: 'grey' },
    );
    pick(selection, 'a');
    selection.clear();
    expect(nodes[1].getAttribute('fill')).toBe('#222');
    expect(nodes[1].getAttribute('stroke')).toBe('#444');
  });
});

// ---------------------------------------------------------------------------
// Power BI: the Selection card reaches the chart
// ---------------------------------------------------------------------------

/** Four bars (auto geom for a category on X); returns them after a click on the first. */
function clickFirstMark(objects?: Record<string, Record<string, unknown>>) {
  const { container } = renderVisual({
    categories: [{ name: 'Car', role: 'x', values: ['a', 'b', 'c', 'd'] }],
    measures: [{ name: 'mpg', values: [21, 22.8, 18.7, 24.4] }],
    objects,
  });
  const points = Array.from(container.querySelectorAll('.ggpbi-bar')) as SVGElement[];
  // The host stub resolves select() to [] a tick later; the look is
  // applied synchronously, so read it before awaiting anything.
  points[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  return points;
}

describe('Power BI: Selection card', () => {
  it('card defaults: style fade, alpha 0.3', () => {
    const s = new GgpbiFormattingSettings();
    expect(s.selection.name).toBe('selection');
    expect(s.selection.style.value).toBe('fade');
    expect(s.selection.alpha.value).toBe(0.3);
  });

  it('the Fade to slice hides in the grey style', () => {
    const s = new GgpbiFormattingSettings();
    s.selection.style.value = 'grey' as any;
    s.updateCardVisibility();
    expect(s.selection.alpha.visible).toBe(false);
    s.selection.style.value = 'fade' as any;
    s.updateCardVisibility();
    expect(s.selection.alpha.visible).toBe(true);
  });

  it('a click fades the other bars and adds no outline', () => {
    const points = clickFirstMark();
    expect(points.length).toBe(4);
    expect(points[0].style.opacity).toBe('');
    expect(points[0].getAttribute('stroke')).not.toBe('#ff6b00');
    // The documented example: Power BI bars are drawn at 0.85 and fade to 0.255.
    for (const p of points.slice(1)) {
      expect(p.getAttribute('opacity')).toBe('0.85');
      expect(p.style.opacity).toBe('0.255');
    }
  });

  it('style grey from the pane turns the other bars grey', () => {
    const points = clickFirstMark({ selection: { style: 'grey' } });
    expect(points.slice(1).map((p) => p.getAttribute('fill'))).toEqual([
      SELECTION_GREY, SELECTION_GREY, SELECTION_GREY,
    ]);
    expect(points[1].style.opacity).toBe('');
  });

  it('a selection restored on re-render (style changed in the pane) redraws in that style', () => {
    const { container } = renderVisual({
      categories: [{ name: 'Car', role: 'x', values: ['a', 'b', 'c', 'd'] }],
      measures: [{ name: 'mpg', values: [21, 22.8, 18.7, 24.4] }],
      objects: { selection: { style: 'grey' } },
      selected: ['id-0'],
    });
    const bars = Array.from(container.querySelectorAll('.ggpbi-bar')) as SVGElement[];
    expect(bars[0].getAttribute('fill')).not.toBe(SELECTION_GREY);
    expect(bars.slice(1).map((b) => b.getAttribute('fill'))).toEqual([
      SELECTION_GREY, SELECTION_GREY, SELECTION_GREY,
    ]);
  });

  it('alpha from the pane sets the fade', () => {
    const points = clickFirstMark({ selection: { alpha: 0.5 } });
    const own = Number(points[1].getAttribute('opacity') ?? 1);
    expect(Number(points[1].style.opacity)).toBeCloseTo(own * 0.5, 3);
  });
});

// ---------------------------------------------------------------------------
// Fluent API: the guide's .selection({ style, alpha }) examples
// ---------------------------------------------------------------------------

describe('fluent API: .selection({ style, alpha })', () => {
  const draw = (config: SelectionConfig) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    ggpbi()
      .data([{ x: 1, y: 2, id: 'a' }, { x: 2, y: 3, id: 'b' }])
      .aes({ x: 'x', y: 'y' })
      .geom('point')
      .selection({ key: (d) => d.id, ...config })
      .renderTo(container);
    const points = Array.from(container.querySelectorAll('.ggpbi-point')) as SVGElement[];
    points[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return points;
  };

  it("style: 'grey' turns the other point grey", () => {
    const points = draw({ style: 'grey' });
    expect(points[1].getAttribute('fill')).toBe(SELECTION_GREY);
  });

  it('alpha sets the fade of the other point', () => {
    const points = draw({ alpha: 0.5 });
    const own = Number(points[1].getAttribute('opacity') ?? 1);
    expect(Number(points[1].style.opacity)).toBeCloseTo(own * 0.5, 3);
  });
});
