/**
 * Discrete colour scales — ggplot2's `scale_colour_discrete()` /
 * `scale_fill_discrete()` and their manual siblings
 * `scale_colour_manual(values =)` / `scale_fill_manual(values =)`.
 *
 * A scale maps each level of the mapped field to a colour. Levels keep
 * the order the data delivers them in (the order the legend lists them).
 * Without values the theme palette is used in that order; with values
 * each level takes its named colour, or the colour at its position.
 * Levels without a colour are drawn in ggplot2's `na.value`, grey50.
 */
import * as d3 from 'd3';
import type { DataPoint, DiscreteScaleConfig, PatternScaleConfig, PatternType } from './types';

/** ggplot2's `na.value` for manual scales: grey50. */
export const MANUAL_NA_VALUE = '#7F7F7F';

/** The levels of a field, in data order, as strings. */
export function discreteLevels(data: DataPoint[], field: string): string[] {
  return Array.from(new Set(data.map(d => String(d[field]))));
}

/** The colour of every level: manual values first, palette otherwise. */
export function discreteRange(
  levels: string[],
  palette: string[],
  config?: DiscreteScaleConfig,
): string[] {
  const values = config?.values;
  if (!values) return levels.map((_, i) => palette[i % palette.length]);
  if (Array.isArray(values)) return levels.map((_, i) => values[i] ?? MANUAL_NA_VALUE);
  const has = (name: string) => Object.prototype.hasOwnProperty.call(values, name);
  return levels.map(level => {
    if (has(level)) return values[level];
    // A logical field reads "true"/"false" here; ggplot2 names its levels
    // TRUE/FALSE (`values = c("TRUE" = …, "FALSE" = …)`). Both spellings match.
    if ((level === 'true' || level === 'false') && has(level.toUpperCase())) return values[level.toUpperCase()];
    return MANUAL_NA_VALUE;
  });
}

/** An ordinal scale level → colour for a mapped field. */
export function createDiscreteScale(
  data: DataPoint[],
  field: string,
  palette: string[],
  config?: DiscreteScaleConfig,
): d3.ScaleOrdinal<string, string> {
  const levels = discreteLevels(data, field);
  const scale = d3.scaleOrdinal<string, string>()
    .domain(levels)
    .range(discreteRange(levels, palette, config));
  // A level the training data did not have (another panel's, a stat's)
  // must not silently take the next palette colour from d3's implicit
  // domain growth when values are manual: it is unmatched, so na.value.
  if (config?.values) scale.unknown(MANUAL_NA_VALUE);
  return scale;
}

/** A discrete scale config from a `ScaleConfig.color` that may be a legacy string. */
export function asDiscreteConfig(cfg: unknown): DiscreteScaleConfig | undefined {
  return cfg && typeof cfg === 'object' ? (cfg as DiscreteScaleConfig) : undefined;
}

/**
 * Read the Format Pane's text form of `values`:
 * `pos = #2E7D32, neg = #C62828` (named) or `#2E7D32, #C62828` (in level
 * order). Entries are separated by commas, semicolons or line breaks, so
 * a level name cannot contain those; quotes around a name are dropped
 * (`'AC < PY' = #C62828`). Returns undefined for an
 * empty text. When some entries are named, unnamed ones are ignored —
 * ggplot2 takes values either all by name or all by position.
 */
export function parseManualValues(text: string | undefined): Record<string, string> | string[] | undefined {
  if (!text || !text.trim()) return undefined;
  const entries = text.split(/[,;\n]/).map(e => e.trim()).filter(e => e !== '');
  const named: Record<string, string> = {};
  const positional: string[] = [];
  let anyNamed = false;
  for (const entry of entries) {
    const eq = entry.lastIndexOf('=');
    if (eq < 0) {
      positional.push(entry);
      continue;
    }
    const name = entry.slice(0, eq).trim().replace(/^(['"`])(.*)\1$/, '$2');
    const color = entry.slice(eq + 1).trim();
    if (color === '') continue;
    named[name] = color;
    anyNamed = true;
  }
  if (anyNamed) return named;
  return positional.length > 0 ? positional : undefined;
}

/** The text form of `values`, the inverse of parseManualValues. */
export function formatManualValues(values: Record<string, string> | string[] | undefined): string {
  if (!values) return '';
  if (Array.isArray(values)) return values.join(', ');
  return Object.entries(values)
    .map(([name, color]) => `${name} = ${color}`)
    .join(', ');
}

// ---------------------------------------------------------------------------
// Pattern scale — ggpattern's scale_pattern_manual(values =)
// ---------------------------------------------------------------------------

/** The patterns ggpbi draws. */
export const PATTERN_TYPES: readonly PatternType[] = ['none', 'stripe', 'crosshatch'];

/** The default cycle without values: the first level plain, then stripe, crosshatch. */
const DEFAULT_PATTERN_CYCLE: readonly PatternType[] = ['none', 'stripe', 'crosshatch'];

/** A known pattern name, or 'none' (unknown names draw plain, like a level without a value). */
export function asPatternType(name: unknown): PatternType {
  const s = typeof name === 'string' ? name.trim().toLowerCase() : '';
  return (PATTERN_TYPES as readonly string[]).includes(s) ? s as PatternType : 'none';
}

/** The pattern of every level: manual values first, the default cycle otherwise. */
export function patternRange(levels: string[], config?: PatternScaleConfig): PatternType[] {
  const values = config?.values;
  if (!values) return levels.map((_, i) => DEFAULT_PATTERN_CYCLE[i % DEFAULT_PATTERN_CYCLE.length]);
  if (Array.isArray(values)) return levels.map((_, i) => asPatternType(values[i]));
  const has = (name: string) => Object.prototype.hasOwnProperty.call(values, name);
  return levels.map(level => {
    if (has(level)) return asPatternType(values[level]);
    if ((level === 'true' || level === 'false') && has(level.toUpperCase())) {
      return asPatternType(values[level.toUpperCase()]);
    }
    return 'none';
  });
}

/**
 * An ordinal scale level → pattern for a mapped field. A level the
 * training data did not have is drawn plain.
 */
export function createPatternScale(
  data: DataPoint[],
  field: string,
  config?: PatternScaleConfig,
): d3.ScaleOrdinal<string, PatternType, PatternType> {
  const levels = discreteLevels(data, field);
  return d3.scaleOrdinal<string, PatternType, PatternType>()
    .domain(levels)
    .range(patternRange(levels, config))
    .unknown('none');
}
