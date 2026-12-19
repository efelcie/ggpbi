import * as d3 from 'd3';
import type { BoundPoint } from '../bind-data';
import type { LinetypeType, ShapeType } from '../types';
import type { MarkValueText } from '../scene-types';

/** Default geom colour — ggplot2 Steel Blue (pch 19 default). */
export const GEOM_DEFAULT_COLOR = '#4682B4';

const PLAIN_DATE = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * A value in an accessible name when no panel supplied its axis format
 * (a scene builder called on its own): a date as a full date, never
 * `Date.toString()`; a number the runtime's way.
 */
export function plainValueText(v: unknown): string {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? PLAIN_DATE.format(v) : String(v);
  if (typeof v === 'number') return v.toLocaleString();
  return String(v);
}

/** Fallback value text for both axes. */
export const PLAIN_VALUE_TEXT: MarkValueText = { x: plainValueText, y: plainValueText };

/**
 * The colour of one mark: a colour set on the layer wins over the Color
 * mapping, as a ggplot2 parameter overrides the aesthetic
 * (`geom_point(colour = "grey20")` ignores `aes(colour = …)`); otherwise
 * the mapped level's colour; otherwise the geom's default.
 */
export function markColour(
  set: string | undefined,
  key: unknown,
  scale: ((level: string) => string) | undefined,
  fallback: string,
): string {
  if (set !== undefined) return set;
  if (key !== undefined && key !== null && key !== '' && scale) return scale(String(key));
  return fallback;
}

/** Default reference-line colour — near-black ink, like ggplot2 geom_hline/vline/abline. */
export const REFLINE_DEFAULT_COLOR = '#333333';

/** Sort points by x value (Dates by timestamp, numbers by value). */
export function sortByX(points: BoundPoint[]): BoundPoint[] {
  return [...points].sort((a, b) => {
    if (a.x instanceof Date && b.x instanceof Date) return a.x.getTime() - b.x.getTime();
    return Number(a.x) - Number(b.x);
  });
}

/** Group points by color aesthetic. Returns null if no color mapping. */
export function groupByColor(points: BoundPoint[]): Map<any, BoundPoint[]> | null {
  if (!points.some(p => p.color !== undefined)) return null;
  return d3.group(points, d => d.color);
}

// ---------------------------------------------------------------------------
// NA handling — centralized for all geoms
// ---------------------------------------------------------------------------

/**
 * Filter out NA/null/NaN values from bound points.
 *
 * Matches ggplot2 behaviour:
 * - naRm=true: silently remove NA values
 * - naRm=false (default): remove and warn once per call
 *
 * @param points  Input bound points
 * @param naRm    If true, suppress warning
 * @param geomName  Geom name for the warning message (e.g., 'point', 'bar')
 * @param fields  Which fields to check (default: ['x', 'y'])
 */
export function filterNA(
  points: BoundPoint[],
  naRm: boolean = false,
  geomName: string = 'geom',
  fields: Array<'x' | 'y' | 'xintercept' | 'yintercept'> = ['x', 'y'],
): BoundPoint[] {
  const isNA = (p: BoundPoint): boolean => {
    for (const f of fields) {
      const v = p[f];
      if (v == null) return true;
      if (typeof v === 'number' && isNaN(v)) return true;
      if (v instanceof Date && isNaN(v.getTime())) return true;
    }
    return false;
  };

  let naCount = 0;
  const filtered: BoundPoint[] = [];

  for (const p of points) {
    if (isNA(p)) {
      naCount++;
    } else {
      filtered.push(p);
    }
  }

  if (naCount > 0 && !naRm) {
    console.warn(
      `ggpbi: removed ${naCount} rows containing non-finite values (${geomName}).`,
    );
  }
  return filtered;
}

/**
 * Convert linetype name to SVG stroke-dasharray value.
 *
 * Dash lengths grow with the line once it is wider than the default 2 px,
 * as R scales its dash patterns by the line width: a 3 px dashed line in
 * a 3× layout keeps the look of a dashed line instead of turning dotted.
 */
export function linetypeToDasharray(linetype?: LinetypeType, lineWidth?: number): string | null {
  let pattern: number[];
  switch (linetype) {
    case 'dashed':   pattern = [6, 4]; break;
    case 'dotted':   pattern = [2, 3]; break;
    case 'dashdot':  pattern = [6, 3, 2, 3]; break;
    case 'longdash': pattern = [10, 4]; break;
    case 'twodash':  pattern = [2, 2, 8, 2]; break;
    default:         return null; // 'solid' or undefined
  }
  const k = lineWidth !== undefined && lineWidth > 2 ? lineWidth / 2 : 1;
  return pattern.map(v => Math.round(v * k * 100) / 100).join(' ');
}

/** Return band center offset (half bandwidth) for band scales, 0 for others. */
export function bandOffset(scale: any): number {
  return typeof scale.bandwidth === 'function' ? scale.bandwidth() / 2 : 0;
}

// --- Custom D3 symbol types for line-based shapes ---

/** Plus sign (+) — ggplot2 pch 3 */
const symbolPlus: d3.SymbolType = {
  draw(context: any, size: number) {
    const r = Math.sqrt(size / Math.PI);
    context.moveTo(0, -r);
    context.lineTo(0, r);
    context.moveTo(-r, 0);
    context.lineTo(r, 0);
  },
};

/** X cross — ggplot2 pch 4 */
const symbolXCross: d3.SymbolType = {
  draw(context: any, size: number) {
    const r = Math.sqrt(size / Math.PI) * 0.707;
    context.moveTo(-r, -r);
    context.lineTo(r, r);
    context.moveTo(r, -r);
    context.lineTo(-r, r);
  },
};

/** Asterisk (*) — ggplot2 pch 8 (plus + X combined) */
const symbolAsterisk: d3.SymbolType = {
  draw(context: any, size: number) {
    const r = Math.sqrt(size / Math.PI);
    const r2 = r * 0.707;
    context.moveTo(0, -r);
    context.lineTo(0, r);
    context.moveTo(-r, 0);
    context.lineTo(r, 0);
    context.moveTo(-r2, -r2);
    context.lineTo(r2, r2);
    context.moveTo(r2, -r2);
    context.lineTo(-r2, r2);
  },
};

// --- Shape info system ---

/**
 * Shape categories determine how fill/stroke are applied:
 * - filled:     fill = colour, no separate border
 * - open:       fill = none, stroke = colour (border only)
 * - fillBorder: fill = fill aesthetic, stroke = colour (two-tone)
 * - line:       fill = none, stroke = colour (line marks)
 */
export type ShapeCategory = 'filled' | 'open' | 'fillBorder' | 'line';

export interface ShapeInfo {
  symbol: d3.SymbolType;
  category: ShapeCategory;
}

const SHAPE_MAP: Record<ShapeType, ShapeInfo> = {
  // Filled (colour only — pch 19, 15, 17, 18)
  circle:   { symbol: d3.symbolCircle,   category: 'filled' },
  square:   { symbol: d3.symbolSquare,   category: 'filled' },
  triangle: { symbol: d3.symbolTriangle, category: 'filled' },
  diamond:  { symbol: d3.symbolDiamond,  category: 'filled' },
  // Open (border only — pch 1, 0, 2, 5)
  circleOpen:   { symbol: d3.symbolCircle,   category: 'open' },
  squareOpen:   { symbol: d3.symbolSquare,   category: 'open' },
  triangleOpen: { symbol: d3.symbolTriangle, category: 'open' },
  diamondOpen:  { symbol: d3.symbolDiamond,  category: 'open' },
  // Fill + Border (two-tone — pch 21, 22, 24, 23)
  circleFilled:   { symbol: d3.symbolCircle,   category: 'fillBorder' },
  squareFilled:   { symbol: d3.symbolSquare,   category: 'fillBorder' },
  triangleFilled: { symbol: d3.symbolTriangle, category: 'fillBorder' },
  diamondFilled:  { symbol: d3.symbolDiamond,  category: 'fillBorder' },
  // Line shapes (stroke only — pch 3, 4, 8, 11)
  plus:     { symbol: symbolPlus,     category: 'line' },
  cross:    { symbol: symbolXCross,   category: 'line' },
  asterisk: { symbol: symbolAsterisk, category: 'line' },
  star:     { symbol: d3.symbolStar,  category: 'line' },
};

/** Get shape info (symbol type + category) for a ShapeType. Defaults to circle. */
export function getShapeInfo(shape?: ShapeType): ShapeInfo {
  if (!shape) return SHAPE_MAP.circle;
  return SHAPE_MAP[shape] ?? SHAPE_MAP.circle;
}

/** Convert shape name to d3 symbol type (backwards-compatible). */
export function shapeToSymbol(shape?: ShapeType): d3.SymbolType {
  return getShapeInfo(shape).symbol;
}

/**
 * Mark thickness on a continuous axis, ggplot2-style.
 *
 * ggplot2 sizes bars and boxes by `resolution(x)` — the smallest gap
 * between adjacent distinct positions — so marks can touch but never
 * overlap. Dividing the panel evenly (`innerWidth / nCategories`) assumes
 * regular spacing; with irregular values (mtcars weights, say) the marks
 * are wider than their nearest neighbour is away, and overlap.
 *
 * @param positions scaled centres of the distinct category values, in px
 * @param evenShare fallback when fewer than two finite positions exist
 * @returns the smallest adjacent gap in px, or `evenShare`
 */
export function continuousBandPx(positions: number[], evenShare: number): number {
  const distinct = [...new Set(positions.filter(p => Number.isFinite(p)))].sort((a, b) => a - b);
  if (distinct.length < 2) return evenShare;
  let min = Infinity;
  for (let i = 1; i < distinct.length; i++) min = Math.min(min, distinct[i] - distinct[i - 1]);
  return min;
}

/** Line height of a tick label written over several lines, in em. */
export const TICK_LINE_HEIGHT = 1.1;

// ---------------------------------------------------------------------------
// Reference line positions — shared by geom_vline / geom_hline
// ---------------------------------------------------------------------------

/**
 * A number on a discrete (band) axis, as ggplot2 places it: level k sits
 * at k (1, 2, …), so 3.5 falls halfway between the third and the fourth
 * band — `geom_vline(xintercept = 3.5)` between Dec and Jan. Extrapolates
 * past the ends. NaN without levels.
 */
export function bandNumberPosition(scale: any, value: number): number {
  const levels: unknown[] = scale.domain();
  if (levels.length === 0 || !Number.isFinite(value)) return NaN;
  const centre = (i: number): number => Number(scale(levels[i])) + scale.bandwidth() / 2;
  const [r0, r1] = scale.range() as [number, number];
  const step = levels.length > 1 ? centre(1) - centre(0) : scale.step() * (r1 < r0 ? -1 : 1);
  return centre(0) + (value - 1) * step;
}

/**
 * Pixel positions of reference lines on one axis.
 *
 * A fixed intercept (the geom option) places the same line(s) in every
 * panel and ignores the rows, as before. Without one, the lines come from
 * the rows' `xintercept` / `yintercept` aesthetic, like ggplot2's
 * `aes(xintercept =)`: rows without a value drop (with the usual
 * "removed N rows" warning unless naRm), and identical positions draw
 * once — ggplot2's GeomVline/GeomHline draw `unique(data)`. On a band
 * axis a value that is one of its levels sits in the middle of the band;
 * a number cannot be placed there and draws nothing.
 */
export function referenceLinePositions(
  points: BoundPoint[],
  scale: any,
  fixed: unknown,
  key: 'xintercept' | 'yintercept',
  geomName: string,
  naRm?: boolean,
): number[] {
  const band = typeof scale.bandwidth === 'function';
  if (fixed !== undefined && fixed !== null) {
    // Unchanged since the first release: no band centring, no dedupe —
    // except a number on a band axis, which counts levels (ggplot2).
    const values = Array.isArray(fixed) ? fixed : [fixed];
    return values
      .map(v => (band && typeof v === 'number' ? bandNumberPosition(scale, v) : Number(scale(v))))
      .filter(Number.isFinite);
  }
  const rows = filterNA(points.filter(p => key in p), naRm, geomName, [key]);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const p of rows) {
    const raw = p[key];
    // Text on a band axis is a level; anything else is a number or Date.
    const value = raw instanceof Date || (band && typeof raw === 'string') ? raw : Number(raw);
    let px: number;
    if (band && typeof value === 'number') {
      // A number on a band axis counts levels: 3.5 between the 3rd and 4th.
      px = bandNumberPosition(scale, value);
    } else {
      px = Number(scale(value));
      if (band) px += scale.bandwidth() / 2;
    }
    if (!Number.isFinite(px)) continue;
    const k = Math.round(px * 1e6) / 1e6;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(px);
  }
  return out;
}

/** Gap between a line's last point (or its dot) and the name beside it, in font heights. */
export const END_LABEL_GAP = 0.35;
