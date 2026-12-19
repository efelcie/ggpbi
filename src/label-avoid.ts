/**
 * Outside labels make way for other layers' marks.
 *
 * A value label set 'outside' (above a column, right of a bar; IBCS UN
 * 2.3) stands a fixed gap off the end of its own mark. When another
 * layer draws there (a previous-year line, a target marker, the value
 * labels of a second series), the label moves further out along its own
 * direction, away from its column, until it is clear. It never moves
 * into its own column and never out of the panel: with no free spot it
 * stays where it was.
 *
 * A neighbour is different: past a taller column next door the value would
 * stand over the wrong place. It moves by one line at most; a value that
 * is still covered then is left out, like ggplot2's `check_overlap`.
 */
import type { SceneNode, TextNode } from './scene-types';
import { textWidthPx } from './text-width';

export interface Box { x0: number; x1: number; y0: number; y1: number }
export type Obstacle =
  | { kind: 'box'; box: Box }
  | { kind: 'segment'; x1: number; y1: number; x2: number; y2: number };

/** The share of an em one glyph of a value label takes, as text.ts estimates it. */
const GLYPH_EM = 0.6;

const emOf = (dy: string | undefined): number => {
  const v = parseFloat(dy ?? '0');
  return Number.isFinite(v) ? v : 0;
};

/** The box a text node covers, estimated as the text layer does. */
export function textBox(node: TextNode, offset = { x: 0, y: 0 }, tight = false): Box {
  const fs = node.fontSize ?? 12;
  const lines = String(node.text ?? '').split('\n');
  const w = tight
    ? Math.max(...lines.map(l => textWidthPx(l, fs)))
    : Math.max(...lines.map(l => l.length)) * fs * GLYPH_EM;
  const ax = node.x + (node.dx ?? 0) + offset.x;
  const x0 = node.textAnchor === 'start' ? ax : node.textAnchor === 'end' ? ax - w : ax - w / 2;
  const baseline = node.y + emOf(node.dy) * fs + offset.y;
  const extra = (lines.length - 1) * (node.lineHeight ?? 1.2) * fs;
  return { x0, x1: x0 + w, y0: baseline - 0.8 * fs, y1: baseline + 0.2 * fs + extra };
}

const translateOf = (t: string | undefined): { x: number; y: number } => {
  const m = /translate\(\s*([-\d.e]+)[\s,]+([-\d.e]+)\s*\)/.exec(t ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
};

/**
 * The obstacles one layer's scene puts in the panel: bars and tiles as
 * boxes, lines and segments as segments, points as the box of their
 * symbol, text as its estimated box.
 */
export function obstaclesOf(nodes: SceneNode[], offset = { x: 0, y: 0 }): Obstacle[] {
  const out: Obstacle[] = [];
  const walk = (n: SceneNode, o: { x: number; y: number }): void => {
    if (n.type === 'group') {
      const t = translateOf(n.transform);
      for (const c of n.children) walk(c, { x: o.x + t.x, y: o.y + t.y });
      return;
    }
    if (n.type === 'rect') {
      if (!(n.width > 0 && n.height > 0)) return;
      out.push({ kind: 'box', box: { x0: n.x + o.x, x1: n.x + n.width + o.x, y0: n.y + o.y, y1: n.y + n.height + o.y } });
    } else if (n.type === 'line') {
      out.push({ kind: 'segment', x1: n.x1 + o.x, y1: n.y1 + o.y, x2: n.x2 + o.x, y2: n.y2 + o.y });
    } else if (n.type === 'text') {
      if (!n.text) return;
      out.push({ kind: 'box', box: textBox(n, o) });
    } else if (n.type === 'path') {
      const t = translateOf(n.transform);
      const ox = o.x + t.x;
      const oy = o.y + t.y;
      const d = n.d ?? '';
      if (/^[\sML\d.,eZz-]+$/.test(d)) {
        // Lines and areas: polylines of M / L commands.
        for (const part of d.split(/(?=M)/)) {
          const nums = part.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [];
          for (let k = 2; k + 1 < nums.length; k += 2) {
            out.push({ kind: 'segment', x1: nums[k - 2] + ox, y1: nums[k - 1] + oy, x2: nums[k] + ox, y2: nums[k + 1] + oy });
          }
        }
      } else if (n.transform) {
        // A point's symbol, drawn around its translate: as big as its
        // largest coordinate.
        const r = Math.max(0, ...(d.match(/-?[\d.]+/g)?.map(v => Math.abs(Number(v))) ?? []));
        if (r > 0 && r < 50) out.push({ kind: 'box', box: { x0: ox - r, x1: ox + r, y0: oy - r, y1: oy + r } });
      }
    }
  };
  for (const n of nodes) walk(n, offset);
  return out;
}

const PAD = 1;

function segmentHits(s: { x1: number; y1: number; x2: number; y2: number }, b: Box): boolean {
  // Liang–Barsky clip of the segment against the padded box.
  let t0 = 0;
  let t1 = 1;
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const edges: Array<[number, number]> = [
    [-dx, s.x1 - b.x0], [dx, b.x1 - s.x1], [-dy, s.y1 - b.y0], [dy, b.y1 - s.y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return true;
}

export function hits(b: Box, obstacles: readonly Obstacle[]): boolean {
  const p = { x0: b.x0 - PAD, x1: b.x1 + PAD, y0: b.y0 - PAD, y1: b.y1 + PAD };
  for (const o of obstacles) {
    if (o.kind === 'box') {
      if (p.x0 < o.box.x1 && p.x1 > o.box.x0 && p.y0 < o.box.y1 && p.y1 > o.box.y0) return true;
    } else if (segmentHits(o, p)) {
      return true;
    }
  }
  return false;
}

/**
 * Moves one outside label clear of the obstacles, along `dir`: 'up' for
 * a label above its column, 'down' below, 'right' / 'left' beside a
 * bar. Returns the box it ends up covering.
 */
export function makeWay(
  node: TextNode,
  dir: 'up' | 'down' | 'left' | 'right',
  obstacles: readonly Obstacle[],
  bounds: Box,
  offset = { x: 0, y: 0 },
  /** The furthest it may move, in px, and its box by glyph widths. */
  within?: number,
): Box {
  const box = textBox(node, offset, within !== undefined);
  if (!hits(box, obstacles)) return box;
  const [sx, sy] = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : dir === 'left' ? [-1, 0] : [1, 0];
  const limit = within ?? Math.max(bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  for (let k = 1; k <= limit; k++) {
    const b = { x0: box.x0 + sx * k, x1: box.x1 + sx * k, y0: box.y0 + sy * k, y1: box.y1 + sy * k };
    if (b.x0 < bounds.x0 || b.x1 > bounds.x1 || b.y0 < bounds.y0 || b.y1 > bounds.y1) break;
    if (!hits(b, obstacles)) {
      if (sy !== 0) node.y += sy * k;
      else node.dx = (node.dx ?? 0) + sx * k;
      return b;
    }
  }
  return box;
}

/** Does the mark stand at the label's own position (its column, a line through it)? */
function isOwn(o: Obstacle, at: number, vertical: boolean): boolean {
  const [a, b] = o.kind === 'box'
    ? (vertical ? [o.box.x0, o.box.x1] : [o.box.y0, o.box.y1])
    : (vertical ? [o.x1, o.x2] : [o.y1, o.y2]);
  return Math.min(a, b) <= at && at <= Math.max(a, b);
}

/**
 * Places the outside labels of one layer: clear of the marks at their own
 * position as far as it takes, clear of neighbours and of each other by one
 * line at most. Returns the nodes to draw, without the labels that found no
 * free spot.
 */
export function placeOutsideLabels(
  nodes: SceneNode[],
  /** Above / below columns; false: beside bars. */
  vertical: boolean,
  others: readonly Obstacle[],
  bounds: Box,
  offset = { x: 0, y: 0 },
): SceneNode[] {
  const placed: Obstacle[] = [];
  let left = 0;
  const kept = nodes.filter(node => {
    if (node.type !== 'text' || !node.text) return true;
    const d = (node.data ?? {}) as { x?: unknown; y?: unknown };
    const v = vertical ? d.y : d.x;
    const negative = typeof v === 'number' && v < 0;
    const dir = vertical ? (negative ? 'down' : 'up') : (negative ? 'left' : 'right');
    const at = vertical ? node.x + offset.x : node.y + offset.y;
    const own = others.filter(o => isOwn(o, at, vertical));
    const near: Obstacle[] = [...others.filter(o => !own.includes(o)), ...placed];
    makeWay(node, dir, own, bounds, offset);
    // Moving on past a neighbour must not run into an own mark again.
    if (hits(textBox(node, offset, true), near)) {
      makeWay(node, dir, [...own, ...near], bounds, offset, node.fontSize ?? 12);
    }
    const box = textBox(node, offset, true);
    if (hits(box, near)) { left++; return false; }
    placed.push({ kind: 'box', box });
    return true;
  });
  if (left > 0) console.warn(`ggpbi: ${left} value labels left out (no room beside their neighbours). Enlarge the visual or shorten the numbers.`);
  return kept;
}
