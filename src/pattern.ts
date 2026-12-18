/**
 * Fill patterns — the pattern aesthetic (ggpattern's `aes(pattern =)`).
 *
 * Pure helpers: a mapped level and a layer's `pattern*` parameters
 * resolve to a PatternFill, which scene builders put on a node's style.
 * The scene renderer turns it into an SVG `<pattern>` (scene-renderer.ts,
 * `ensurePattern`). Bar, column and crossbar layers draw patterns.
 */
import type { BoundPoint } from './bind-data';
import type { PatternParams, PatternType } from './types';
import type { PatternFill } from './scene-types';

/** Stripe angle in degrees when a layer sets none (ggpattern's is 30; 45 is the business-chart hatch). */
export const DEFAULT_PATTERN_ANGLE = 45;
/** Distance between stripe centres in px. */
export const DEFAULT_PATTERN_SPACING = 6;
/** Stripe width as a fraction of the spacing. */
export const DEFAULT_PATTERN_DENSITY = 0.35;
/** Stripe colour when neither the layer nor the theme names one. */
export const DEFAULT_PATTERN_COLOUR = '#333333';

/** Geoms that draw the pattern aesthetic. */
export const PATTERN_GEOMS: ReadonlySet<string> = new Set(['bar', 'col', 'crossbar']);

/** A layer's pattern parameters with defaults and sane bounds. */
export function resolvePatternFill(
  type: Exclude<PatternType, 'none'>,
  params: PatternParams,
  ink?: string,
): PatternFill {
  const num = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const spacing = num(params.patternSpacing, DEFAULT_PATTERN_SPACING);
  const density = num(params.patternDensity, DEFAULT_PATTERN_DENSITY);
  return {
    type,
    angle: num(params.patternAngle, DEFAULT_PATTERN_ANGLE),
    // Below 2 px a tile no longer reads as stripes.
    spacing: Math.max(2, spacing),
    density: Math.min(1, Math.max(0.05, density)),
    colour: params.patternColour || ink || DEFAULT_PATTERN_COLOUR,
  };
}

/**
 * The pattern of one mark: its level through the pattern scale, drawn
 * with the layer's parameters. Undefined for 'none', unmapped or missing
 * levels — the mark keeps its plain fill.
 */
export function patternFillFor(
  d: BoundPoint,
  params: PatternParams,
  patternScale?: (level: string) => PatternType,
  ink?: string,
): PatternFill | undefined {
  if (!patternScale || d.pattern === undefined || d.pattern === null) return undefined;
  const type = patternScale(String(d.pattern));
  if (type !== 'stripe' && type !== 'crosshatch') return undefined;
  return resolvePatternFill(type, params, ink);
}

/**
 * The key one `<pattern>` element stands for: the pattern and the
 * background fill it draws under the stripes.
 */
export function patternKey(pattern: PatternFill, background: string | undefined): string {
  return [pattern.type, pattern.angle, pattern.spacing, pattern.density, pattern.colour, background ?? 'none']
    .join('|');
}
