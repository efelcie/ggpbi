/**
 * Theme preset Business charts in Power BI: what the preset sets by itself until the
 * report sets it. A property counts as set when the report's visual.json
 * carries it (`dataView.metadata.objects`), whatever its value — so a
 * report that wants the ggplot2 behaviour back writes it down.
 *
 * Each default is an IBCS 2.0 rule:
 * - value labels outside their columns, above positive and below negative
 *   ones, right / left of bars (UN 2.3)
 * - stacked values in the middle of their segments (UN 2.3)
 * - columns and bars 2/3 of their category (UN 3.1)
 * - the value axis from zero (no truncated scale)
 * - no numbers on the value axis when the values stand at the data (SI 3.1)
 * - the legend right of the chart in stacking order, line names at the
 *   line end (UN 2.3)
 * The theme elements of the preset (zero-line axis, year separators,
 * axis text gap) live in themeBusiness().
 */
import type { GeomConfig, TextGeomConfig } from './types';
import { BAND_PADDING_INNER } from './scales';

/** The report's own objects, as Power BI hands them over. */
export type RawObjects = Record<string, Record<string, unknown> | undefined>;

/** Is `prop` of `object` written in the report? */
export const isSet = (raw: RawObjects, object: string, prop: string): boolean =>
  raw[object]?.[prop] !== undefined;

/**
 * Column width for absolute measures: 2/3 of the category (IBCS UN 3.1).
 * A ggpbi bar width is a share of its band, and the band is the category
 * less its padding (BAND_PADDING_INNER), so 2/3 of the category is
 * 2/3 ÷ 0.9 ≈ 0.74 of the band.
 */
export const BUSINESS_BAR_WIDTH = (2 / 3) / (1 - BAND_PADDING_INNER);

/**
 * Try builds before the first release of the preset saved it as `ibcs`.
 * Those reports keep their look: the value reads as `business`, in the
 * chart and in the Format Pane.
 */
export function readLegacyPreset(settings: { theme: { preset: { value: unknown } } }): void {
  const { preset } = settings.theme;
  const value = preset.value as { value?: unknown } | string | undefined;
  if ((typeof value === 'object' ? value?.value : value) === 'ibcs') preset.value = 'business';
}

type Row = Record<string, unknown>;
export const holdsNumbers = (data: Row[], field: string | undefined): boolean =>
  !!field && data.some(r => typeof r[field] === 'number' && Number.isFinite(r[field] as number));

/**
 * The business-chart defaults of one layer, for the properties its card in the
 * report leaves unset. `object` is the card (`layer1`), `x` / `y` the
 * layer's fields in `data`.
 */
export function businessLayerDefaults(
  geom: GeomConfig,
  raw: RawObjects,
  object: string,
  data: Row[],
  x: string | undefined,
  y: string | undefined,
): Partial<GeomConfig> {
  const unset = (prop: string) => !isSet(raw, object, prop);
  if ((geom.type === 'bar' || geom.type === 'col') && unset('width') && geom.width === undefined) {
    return { width: BUSINESS_BAR_WIDTH };
  }
  if ((geom.type === 'line' || geom.type === 'area') && geom.legendLabel && unset('endLegend')) {
    return { endLegend: true } as Partial<GeomConfig>;
  }
  if (geom.type === 'text') {
    const text = geom as TextGeomConfig;
    const stacked = text.position === 'stack' || text.position === 'fill';
    // Stacked values stand in the middle of their segments (UN 2.3).
    if (stacked) {
      return unset('stackVjust') && text.stackVjust === undefined ? { stackVjust: 0.5 } as Partial<GeomConfig> : {};
    }
    if (text.repel || !unset('vjust') || !unset('hjust')) return {};
    const yValues = holdsNumbers(data, y);
    const xValues = holdsNumbers(data, x);
    // Columns (values up the y axis): above / below. Bars (values along
    // x, categories down y): right / left.
    if (yValues && !xValues) return { vjust: 'outside' } as Partial<GeomConfig>;
    if (xValues && !yValues) return { hjust: 'outside' } as Partial<GeomConfig>;
  }
  return {};
}

/**
 * `{ min: 0 }` or `{ max: 0 }` so the value axis starts at zero: all
 * values at or above zero, or all at or below it. Values on both sides
 * reach zero anyway.
 */
export function businessZeroLimit(data: Row[], fields: string[]): { min?: number; max?: number } {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of data) {
    for (const f of fields) {
      const v = row[f];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (!Number.isFinite(lo)) return {};
  if (lo >= 0 && hi > 0) return { min: 0 };
  if (hi <= 0 && lo < 0) return { max: 0 };
  return {};
}

/**
 * A date x axis under the Business charts preset: month names over years, a line
 * between two years and each year just right of it (UN 3.3, EX 1.1-2),
 * as long as the report sets none of Date format, Date breaks and Label
 * position. Fewer months than room shows the years alone.
 */
export function businessDateAxis(
  raw: RawObjects,
  data: readonly Record<string, unknown>[],
  field: string | undefined,
): { dateLabels: 'year'; dateBreaks: string; dateLabelPosition: 'periodMonths' } | Record<string, never> {
  if (!field || !data.some(d => d[field] instanceof Date)) return {};
  if (['dateFormat', 'dateBreaks', 'dateLabelPosition'].some(p => isSet(raw, 'scaleX', p))) return {};
  return { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'periodMonths' };
}

/**
 * The size of the font the values are written in: the first text layer's
 * size (12 when it sets none, the text layer's default), else the axis
 * text size, in which line end values are written.
 */
export function businessValueFontSize(layers: ReadonlyArray<{ geom: GeomConfig }>, axisTextSize: unknown): number {
  const text = layers.find(l => l.geom.type === 'text');
  if (text) {
    const size = (text.geom as { size?: unknown }).size;
    return typeof size === 'number' && size > 0 ? size : 12;
  }
  return typeof axisTextSize === 'number' && axisTextSize > 0 ? axisTextSize : 0;
}
