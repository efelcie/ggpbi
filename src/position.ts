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
  // Groups are the colour × fill combinations, like ggplot2 grouping by
  // every discrete aesthetic.
  const groupKey = (d: BoundPoint) => d.fill === undefined
    ? String(d.color ?? '__none__')
    : `${String(d.color ?? '__none__')}\u0000${String(d.fill)}`;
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
  const seriesKey = (d: BoundPoint) => `${String(d.group ?? '')}|${String(d.color ?? '')}|${String(d.fill ?? '')}`;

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

  for (const [, group] of groups) {
    let cumPos = 0;
    let cumNeg = 0;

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

      if (val >= 0) {
        result[idx] = { ...d, _v0: cumPos, _v1: cumPos + val };
        cumPos += val;
      } else {
        result[idx] = { ...d, _v0: cumNeg + val, _v1: cumNeg };
        cumNeg += val;
      }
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

  // Normalize
  return stacked.map(d => {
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
  });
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
 * Estimated pixels a nudge needs on a continuous axis before the scale
 * exists: |nudge| in the axis's (transformed) units over the data extent,
 * scaled to the panel size. Padding only shrinks pixels per unit, so the
 * estimate errs on the roomy side. 0 when there is nothing to measure.
 */
export function nudgeExtentPx(
  values: unknown[],
  type: string,
  nudge: number | undefined,
  sizePx: number,
): number {
  if (!nudge || !Number.isFinite(nudge) || !(sizePx > 0)) return 0;
  const t = (v: unknown): number => {
    if (v instanceof Date) return v.getTime() / DAY_MS;
    const n = Number(v);
    if (type === 'log') return n > 0 ? Math.log10(n) : NaN;
    if (type === 'sqrt') return Math.sign(n) * Math.sqrt(Math.abs(n));
    return n;
  };
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    const n = t(v);
    if (!Number.isFinite(n)) continue;
    if (n < lo) lo = n;
    if (n > hi) hi = n;
  }
  const span = hi - lo;
  return Number.isFinite(span) && span > 0 ? Math.abs(nudge) / span * sizePx : 0;
}
