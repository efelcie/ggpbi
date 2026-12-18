/**
 * Cross-highlight: a selection made in another Power BI visual.
 *
 * With `supportsHighlight`, Power BI no longer filters the visual when
 * another visual selects. It sends the full `values` plus a parallel
 * `highlights` array per value column: `null` where a value is not part of
 * the selection, a number (possibly smaller than the value) where it is.
 *
 * `fromDataView` keeps each row's highlights under `HIGHLIGHT_VALUES`,
 * keyed by the same data key as the value. Not `highlight`: that name is
 * gghighlight (`spec.highlight`, `applyHighlightToBindings`).
 *
 * Null is not zero: a highlight of `0` is a selected row whose selected
 * share is zero. Every test here uses `!= null`, never truthiness.
 */
import type { AesMapping, DataPoint } from './types';

/**
 * A row's highlight values, by data key. A symbol: object spread keeps it,
 * while Object.keys, JSON and tooltips never see it.
 */
export const HIGHLIGHT_VALUES: unique symbol = Symbol('ggpbi.highlightValues');

/** Highlight value per data key; `null` means "not part of the selection". */
export type HighlightValues = Record<string, number | null>;

/** A row's highlight values, when Power BI sent any. */
export function highlightValuesOf(row: DataPoint): HighlightValues | undefined {
  const own = (row as Record<symbol, unknown>)[HIGHLIGHT_VALUES];
  return own && typeof own === 'object' ? own as HighlightValues : undefined;
}

/**
 * Is a cross-highlight active? Yes when any row carries highlight values,
 * even if all of them are null ("active, nothing matches" is a different
 * state from "no cross-highlight").
 */
export function hasCrossHighlight(rows: readonly DataPoint[]): boolean {
  return rows.some(r => highlightValuesOf(r) !== undefined);
}

/** Is this row part of the selection? Any of its highlight values `!= null`. */
export function isRowHighlighted(row: DataPoint): boolean {
  const map = highlightValuesOf(row);
  if (!map) return false;
  for (const key in map) if (map[key] != null) return true;
  return false;
}

/** Attach highlight values to a computed row, replacing any copied map. */
export function setHighlightValues(row: DataPoint, map: HighlightValues): void {
  (row as Record<symbol, unknown>)[HIGHLIGHT_VALUES] = map;
}

/**
 * A row's share of one field.
 *
 * A map entry wins. Without one, a highlighted row counts a finite number
 * in full and an un-highlighted row counts `null`: a raw ("Don't
 * summarize") Y next to a Tooltips measure carries no highlight of its
 * own, but the row is selected or not as a whole (plan decision 2).
 * `undefined` means no share at all: the row carries no map, or the field
 * is not a number (a category).
 */
export function shareOf(row: DataPoint, field: string): number | null | undefined {
  const map = highlightValuesOf(row);
  if (!map) return undefined;
  if (Object.prototype.hasOwnProperty.call(map, field)) return map[field];
  const value = row[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return isRowHighlighted(row) ? value : null;
}

/**
 * How many of the rows are highlighted (or the sum of their weights).
 * `null` when none is: an aggregate of un-selected rows reads "not
 * selected", not "selected with zero" (plan decision 3).
 */
export function countShare(rows: readonly DataPoint[], weightField?: string): number | null {
  let n = 0;
  let any = false;
  for (const row of rows) {
    if (!isRowHighlighted(row)) continue;
    any = true;
    n += weightField ? (Number(row[weightField]) || 0) : 1;
  }
  return any ? n : null;
}

/** Sum of the rows' non-null shares of `field`; `null` when all are null. */
export function sumShare(rows: readonly DataPoint[], field: string): number | null {
  let sum = 0;
  let any = false;
  for (const row of rows) {
    const s = shareOf(row, field);
    if (s == null || !Number.isFinite(s)) continue;
    any = true;
    sum += s;
  }
  return any ? sum : null;
}

/**
 * A bound point's selected share, per position aesthetic, and whether its
 * row is part of the selection. `x`/`y` are `undefined` for a field with
 * no share (a category) and `null` for "not selected".
 */
export interface CrossHighlightShare {
  x?: number | null;
  y?: number | null;
  on: boolean;
}

/**
 * The share a bound point draws, or `undefined` when its datum carries no
 * map.
 *
 * Beside a field with its own highlight entry, a field without one is the
 * category axis (a year, a bin position) and has no share, even when it
 * is a number. Otherwise a horizontal bar over years would report its
 * year as the selected value.
 */
export function crossHighlightShareOf(datum: DataPoint, aes: AesMapping): CrossHighlightShare | undefined {
  const map = highlightValuesOf(datum);
  if (!map) return undefined;
  const own = (field?: string) => !!field && Object.prototype.hasOwnProperty.call(map, field);
  const ownX = own(aes.x);
  const ownY = own(aes.y);
  return {
    x: aes.x && !(ownY && !ownX) ? shareOf(datum, aes.x) : undefined,
    y: aes.y && !(ownX && !ownY) ? shareOf(datum, aes.y) : undefined,
    on: isRowHighlighted(datum),
  };
}
