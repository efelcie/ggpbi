/**
 * Position adjustments — pure data transforms, no DOM, no scales.
 *
 * Like ggplot2's position_dodge(), position_stack(), position_fill():
 * all adjustments happen in DATA space before scales are applied.
 *
 * Each function returns NEW arrays (no mutation).
 */

import type { BoundPoint } from './bind-data';
import type { GeomConfig, PositionType } from './types';

// ---------------------------------------------------------------------------
// Positioned point — BoundPoint enriched with position metadata
// ---------------------------------------------------------------------------

export interface PositionedPoint extends BoundPoint {
  /** Stack/fill: lower edge in data coordinates. */
  _v0?: number;
  /** Stack/fill: upper edge in data coordinates. */
  _v1?: number;
  /** Dodge: which color group (0-based index). */
  _dodgeIndex?: number;
  /** Dodge: total number of color groups. */
  _dodgeN?: number;
  /** Dodge: use padding between sub-bars (dodge2). */
  _dodgePadded?: boolean;
  /**
   * Cross-highlight, stack/fill: the selected share's edges in data
   * coordinates. Set only on the first point of each series block
   * (category × group|colour × sign) with a non-zero share, clamped to the
   * block: one consolidated share per series, not stripes per row.
   */
  _s0?: number;
  _s1?: number;
  /**
   * Stacked or filled text: the value before stacking moved the position
   * (the label and the tooltip still show it).
   */
  _value?: unknown;
  /** The axis stacked text moved along ('y' for columns, 'x' for horizontal bars). */
  _stackAxis?: 'x' | 'y';
}

// ---------------------------------------------------------------------------
// position_dodge / position_dodge2
// ---------------------------------------------------------------------------

/**
 * Annotate points with dodge group info.
 * The renderer uses _dodgeIndex and _dodgeN to compute pixel offsets.
 *
 * Like ggplot2's position_dodge(): each color group gets its own sub-bar
 * within the category bandwidth.
 */
export function applyDodge(
  points: BoundPoint[],
  padded: boolean = false,
): PositionedPoint[] {
  // Groups are the colour × fill × pattern combinations, like ggplot2
  // grouping by every discrete aesthetic.
  const groupKey = (d: BoundPoint) => {
    let key = String(d.color ?? '__none__');
    if (d.fill !== undefined) key += `\u0000${String(d.fill)}`;
    if (d.pattern !== undefined) key += `\u0001${String(d.pattern)}`;
    return key;
  };
  const colorGroups = Array.from(new Set(points.map(groupKey)));
  const nColors = colorGroups.length;

  return points.map(d => ({
    ...d,
    _dodgeIndex: colorGroups.indexOf(groupKey(d)),
    _dodgeN: nColors,
    _dodgePadded: padded,
  }));
}

// ---------------------------------------------------------------------------
// position_stack
// ---------------------------------------------------------------------------

/**
 * Compute cumulative stack positions in DATA coordinates.
 * Each point gets _v0 (bottom edge) and _v1 (top edge).
 *
 * Like ggplot2's position_stack(): positive values stack upward,
 * negative values stack downward (diverging stacks).
 */
export function applyStack(
  points: BoundPoint[],
  orientation: 'x' | 'y' = 'x',
): PositionedPoint[] {
  const isHorizontal = orientation === 'y';
  const catKey = (d: BoundPoint) => String(isHorizontal ? d.y : d.x);
  const seriesKey = (d: BoundPoint) =>
    `${String(d.group ?? '')}|${String(d.color ?? '')}|${String(d.fill ?? '')}|${String(d.pattern ?? '')}`;

  // Group by category
  const groups = new Map<string, BoundPoint[]>();
  for (const d of points) {
    const key = catKey(d);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(d);
  }

  // Within a category, stack by colour/group like ggplot2's
  // position_stack — all rows of one group form ONE contiguous block.
  // Stacking in raw data order interleaves the groups and turns a
  // two-colour bar into stripes.
  const seriesOrder = new Map<string, number>();
  for (const d of points) {
    const key = seriesKey(d);
    if (!seriesOrder.has(key)) seriesOrder.set(key, seriesOrder.size);
  }
  if (seriesOrder.size > 1) {
    for (const group of groups.values()) {
      group.sort((a, b) => seriesOrder.get(seriesKey(a))! - seriesOrder.get(seriesKey(b))!);
    }
  }

  // Build index for fast lookup (preserves original order)
  const result: PositionedPoint[] = new Array(points.length);
  const pointIndex = new Map<BoundPoint, number>();
  for (let i = 0; i < points.length; i++) {
    pointIndex.set(points[i], i);
  }

  // Cross-highlight: the value share of a point (x when horizontal).
  const shareOfPoint = (d: BoundPoint) => (isHorizontal ? d.hl?.x : d.hl?.y);

  for (const [, group] of groups) {
    let cumPos = 0;
    let cumNeg = 0;
    // Series blocks of this category (series × sign), for the share.
    const blocks = new Map<string, { first: number; base: number; end: number; sum: number | null }>();

    for (const d of group) {
      const val = Number(isHorizontal ? d.x : d.y);
      const idx = pointIndex.get(d)!;

      // Non-finite values must not poison the cumulative sums — one NaN
      // would make every later segment in the category NaN. Emit a
      // zero-height segment and let the geom's NA filter drop/warn it.
      if (!Number.isFinite(val)) {
        result[idx] = { ...d, _v0: cumPos, _v1: cumPos };
        continue;
      }

      const base = val >= 0 ? cumPos : cumNeg;
      if (val >= 0) {
        result[idx] = { ...d, _v0: cumPos, _v1: cumPos + val };
        cumPos += val;
      } else {
        result[idx] = { ...d, _v0: cumNeg + val, _v1: cumNeg };
        cumNeg += val;
      }

      if (d.hl) {
        const key = `${seriesKey(d)}|${val >= 0 ? '+' : '-'}`;
        let block = blocks.get(key);
        if (!block) blocks.set(key, block = { first: idx, base, end: base, sum: null });
        block.end = val >= 0 ? cumPos : cumNeg;
        const share = shareOfPoint(d);
        if (share != null && Number.isFinite(share)) block.sum = (block.sum ?? 0) + share;
      }
    }

    // One share per block, from the block's base, clamped to the block.
    // A non-additive measure (an average) can exceed its value.
    for (const block of blocks.values()) {
      if (block.sum == null || block.sum === 0) continue;
      const lo = Math.min(block.base, block.end);
      const hi = Math.max(block.base, block.end);
      const tip = Math.min(hi, Math.max(lo, block.base + block.sum));
      if (tip === block.base) continue;
      const p = result[block.first];
      p._s0 = Math.min(block.base, tip);
      p._s1 = Math.max(block.base, tip);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// position_fill
// ---------------------------------------------------------------------------

/**
 * Like position_stack but normalised to [0, 1] per category.
 *
 * Like ggplot2's position_fill(): each stack sums to 1.0 (100%).
 */
export function applyFill(
  points: BoundPoint[],
  orientation: 'x' | 'y' = 'x',
): PositionedPoint[] {
  // First stack normally
  const stacked = applyStack(points, orientation);

  const isHorizontal = orientation === 'y';
  const catKey = (d: BoundPoint) => String(isHorizontal ? d.y : d.x);

  // Compute positive and negative totals per category separately.
  // ggplot2 normalizes each direction independently:
  // positive values → [0, 1], negative values → [-1, 0].
  const posTotal = new Map<string, number>();
  const negTotal = new Map<string, number>();
  for (const d of stacked) {
    const key = catKey(d);
    const v1 = d._v1!;
    const v0 = d._v0!;
    if (v1 > 0) posTotal.set(key, Math.max(posTotal.get(key) ?? 0, v1));
    if (v0 < 0) negTotal.set(key, Math.min(negTotal.get(key) ?? 0, v0));
  }

  // Cross-highlight: share edges divide by the same totals as the
  // segments, by the share's own sign.
  const withShare = (d: PositionedPoint, out: PositionedPoint): PositionedPoint => {
    if (d._s0 == null || d._s1 == null) return out;
    const key = catKey(d);
    const total = d._s1 > 0 ? (posTotal.get(key) ?? 0) : Math.abs(negTotal.get(key) ?? 0);
    if (total === 0) return out;
    return { ...out, _s0: d._s0 / total, _s1: d._s1 / total };
  };

  // Normalize
  return stacked.map(d => withShare(d, normalized(d)));

  function normalized(d: PositionedPoint): PositionedPoint {
    const key = catKey(d);
    const v0 = d._v0!;
    const v1 = d._v1!;
    // Determine which total to use based on whether this bar is positive or negative
    if (v1 > 0 && v0 >= 0) {
      // Fully positive segment
      const total = posTotal.get(key) ?? 1;
      if (total === 0) return d;
      return { ...d, _v0: v0 / total, _v1: v1 / total };
    } else if (v0 < 0 && v1 <= 0) {
      // Fully negative segment
      const total = Math.abs(negTotal.get(key) ?? -1);
      if (total === 0) return d;
      return { ...d, _v0: v0 / total, _v1: v1 / total };
    }
    // Zero or mixed — leave as-is (shouldn't happen with standard stacking)
    return d;
  }
}

// ---------------------------------------------------------------------------
// computePosition — dispatcher
// ---------------------------------------------------------------------------

/**
 * Apply position adjustments for a layer.
 * Pure function: BoundPoint[] → PositionedPoint[].
 *
 * Pipeline stage 5: between computeStat and trainScales.
 */
export function computePosition(
  points: BoundPoint[],
  geom: GeomConfig,
): PositionedPoint[] {
  const position: PositionType = geom.position ?? 'stack';
  const orientation = ('orientation' in geom ? geom.orientation : undefined) ?? 'x';

  switch (position) {
    case 'dodge':
      return applyDodge(points);
    case 'dodge2':
      return applyDodge(points, true);
    case 'stack':
      return applyStack(points, orientation);
    case 'fill':
      return applyFill(points, orientation);
    case 'identity':
    case 'jitter':
    case 'nudge':
      // Identity: no adjustment. Jitter and nudge are scale-dependent and
      // happen at render time (nudge: nudgeOffsetPx).
      return points.map(d => ({ ...d }));
  }
}

// ---------------------------------------------------------------------------
// Text positions — labels at the bars they belong to
// ---------------------------------------------------------------------------

/**
 * Position adjustment for a text layer, ggplot2's `geom_text(position =)`:
 *
 * - `stack` / `fill`: the rows stack exactly as bars do (same category,
 *   same group order, negative values in their own stack), and each label
 *   moves to `stackVjust` of its segment — 0 the bottom, 0.5 the middle,
 *   1 the top (the default), `position_stack(vjust =)`; lower and upper
 *   on the axis, for a negative segment too. The value before
 *   stacking stays in `_value`.
 * - `dodge` / `dodge2`: the rows carry the dodge group like dodged bars;
 *   the text scene moves each label to the centre of its group's slot
 *   (the slots span `width` of the band, `position_dodge(width =)`).
 * - anything else: the rows as they are.
 *
 * `orientation` 'y' stacks along x (horizontal bars).
 */
export function positionText(
  points: BoundPoint[],
  geom: GeomConfig,
  orientation: 'x' | 'y' = 'x',
): PositionedPoint[] {
  const position = geom.position;
  if (position === 'dodge' || position === 'dodge2') return applyDodge(points, position === 'dodge2');
  if (position !== 'stack' && position !== 'fill') return points.map(d => ({ ...d }));
  const vjustRaw = geom.stackVjust;
  const vjust = typeof vjustRaw === 'number' && Number.isFinite(vjustRaw) ? vjustRaw : 1;
  const stacked = position === 'fill' ? applyFill(points, orientation) : applyStack(points, orientation);
  const axis = orientation === 'y' ? 'x' : 'y';
  return stacked.map(d => {
    const v0 = d._v0;
    const v1 = d._v1;
    const raw = d[axis];
    // A blank value (null, BLANK() from Power BI) stays blank: no label,
    // and the stack stays put — Number(null) would be a 0 at the bottom.
    if (v0 === undefined || v1 === undefined || raw == null || raw === '' || !Number.isFinite(Number(raw))) return d;
    // ggplot2 pos_stack: y = (1 - vjust) * ymin + vjust * ymax — the
    // lower and the upper edge on the axis, for negative segments too.
    return { ...d, _value: raw, _stackAxis: axis, [axis]: (1 - vjust) * Math.min(v0, v1) + vjust * Math.max(v0, v1) };
  });
}

// ---------------------------------------------------------------------------
// position_nudge
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The pixel shift of `position_nudge()` along one axis.
 *
 * ggplot2 nudges in the scale's (transformed) data space, so the shift is
 * the same for every mark of the layer and comes out as one constant pixel
 * offset:
 * - category (band) axis: `nudge` category distances — discrete positions
 *   are 1, 2, 3 …, so 0.15 is 15 % of the step from one category to the next
 * - linear axis: `nudge` data units
 * - time axis: `nudge` days (ggplot2's Date scale counts days)
 * - log axis: `nudge` log10 units; sqrt axis: `nudge` square-root units
 *
 * Returns 0 for a zero or non-finite nudge and for scales it cannot read.
 */
export function nudgeOffsetPx(scale: any, nudge: number | undefined): number {
  if (!nudge || !Number.isFinite(nudge) || !scale) return 0;

  // Band scale: a step per unit, in the direction the categories run.
  if (typeof scale.bandwidth === 'function' && typeof scale.step === 'function') {
    const [r0, r1] = scale.range() as [number, number];
    return nudge * scale.step() * (r1 < r0 ? -1 : 1);
  }

  const domain = typeof scale.domain === 'function' ? scale.domain() : undefined;
  const range = typeof scale.range === 'function' ? scale.range() as number[] : undefined;
  if (!domain || !range || domain.length < 2 || range.length < 2) return 0;
  const [d0, d1] = domain;
  const span = range[range.length - 1] - range[0];

  // Time: days.
  if (d0 instanceof Date && d1 instanceof Date) {
    const px = Number(scale(new Date(d0.getTime() + nudge * DAY_MS))) - Number(scale(d0));
    return Number.isFinite(px) ? px : 0;
  }

  const a = Number(d0);
  const b = Number(d1);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return 0;

  // Log scale (d3 scaleLog has base()): pixels per log10 unit.
  if (typeof scale.base === 'function') {
    if (a <= 0 || b <= 0) return 0;
    return nudge * span / (Math.log10(b) - Math.log10(a));
  }
  // Power scale (d3 scaleSqrt has exponent()): pixels per transformed unit.
  if (typeof scale.exponent === 'function') {
    const e = scale.exponent() as number;
    const t = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
    const dt = t(b) - t(a);
    return dt === 0 ? 0 : nudge * span / dt;
  }
  // Linear.
  return nudge * span / (b - a);
}

/**
 * The nudge a layer applies, in data units: `nudgeX` / `nudgeY` with
 * `position: 'nudge'`, and on a stacked or filled text layer, where the
 * labels move after stacking — `ggpp::position_stacknudge(x =, y =)`,
 * series names beside the last column. Nothing otherwise.
 */
export function layerNudge(geom: GeomConfig): { x?: number; y?: number } {
  const stackedText = geom.type === 'text' && (geom.position === 'stack' || geom.position === 'fill');
  return geom.position === 'nudge' || stackedText ? { x: geom.nudgeX, y: geom.nudgeY } : {};
}

/**
 * A position moved by `position_nudge()`, the way ggplot2 moves it: in the
 * scale's transformed space — data units on a linear axis, log10 units on
 * a log axis, square-root units on a sqrt axis, days on a time axis (the
 * value is a time in ms there). The scale trains on the moved position.
 */
export function nudgedPosition(value: number, type: string, nudge: number | undefined): number {
  if (!nudge || !Number.isFinite(nudge) || !Number.isFinite(value)) return value;
  if (type === 'time') return value + nudge * DAY_MS;
  if (type === 'log') return value > 0 ? value * 10 ** nudge : NaN;
  if (type === 'sqrt') {
    const t = Math.sign(value) * Math.sqrt(Math.abs(value)) + nudge;
    return Math.sign(t) * t * t;
  }
  return value + nudge;
}
