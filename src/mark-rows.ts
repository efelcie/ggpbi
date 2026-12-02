/**
 * Which rows does a mark stand for? (#321)
 *
 * A click on any mark cross-filters by exactly the rows behind it — the
 * idea of ggplot2's `group` and of Vega-Lite's field-projected point
 * selections. Every clickable scene node names what it stands for:
 *
 * - `row`     — its own row (a point, a label, a segment, an identity bar)
 * - `group`   — its series: every row with the same values of the
 *               aesthetics its geom groups by (a line: group and colour;
 *               an area, a density curve, a smooth band: colour), inside
 *               its facet panel
 * - `group-x` — the series on one x category (a box, a violin)
 * - `group-y` — the series on one y category (horizontal variants)
 *
 * Rows a stat aggregated (histogram bins, counted and summed bars) carry
 * the source rows they were computed from under `SOURCE_ROWS`; those win,
 * so a bin selects exactly the rows it counted, edge values included.
 */
import type { AesMapping, DataPoint } from './types';

export type SelectBy = 'row' | 'group' | 'group-x' | 'group-y';

/** Aesthetics a geom may group its series by. */
export type SeriesAes = 'color' | 'fill' | 'group' | 'shape';

/** What most series geoms group by (area, density, smooth, box, violin). */
export const DEFAULT_SERIES_AES: readonly SeriesAes[] = ['color'];

/**
 * The source rows behind a row a stat computed. A symbol: object spread
 * keeps it, while Object.keys, JSON and tooltips never see it.
 */
export const SOURCE_ROWS: unique symbol = Symbol('ggpbi.sourceRows');

/** The source rows a computed row was built from, when a stat recorded them. */
export function sourceRowsOf(datum: DataPoint): DataPoint[] | undefined {
  const own = (datum as Record<symbol, unknown>)[SOURCE_ROWS];
  return Array.isArray(own) ? own as DataPoint[] : undefined;
}

/** Comparable form of a value: dates by time, numbers and strings by text. */
function norm(v: unknown): string {
  if (v instanceof Date) return `d:${v.getTime()}`;
  if (v == null) return `n:${String(v)}`;
  return `s:${String(v)}`;
}

/**
 * The source rows, grouped on demand by any field combination — built
 * once per render and shared by every mark, so resolving a thousand
 * marks over 30,000 rows is one pass per combination, not per mark.
 */
export class RowIndex {
  private present?: Set<string>;
  private byFields = new Map<string, Map<string, DataPoint[]>>();

  constructor(readonly rows: DataPoint[]) {}

  /** Does any source row carry this field? (Pipeline-only fields do not.) */
  has(field: string): boolean {
    if (!this.present) {
      this.present = new Set();
      for (const r of this.rows) for (const k of Object.keys(r)) this.present.add(k);
    }
    return this.present.has(field);
  }

  /** The rows whose `fields` equal the datum's. */
  lookup(fields: string[], datum: DataPoint): DataPoint[] {
    if (fields.length === 0) return this.rows;
    const sig = fields.join('\u0001');
    let groups = this.byFields.get(sig);
    if (!groups) {
      groups = new Map();
      for (const r of this.rows) {
        const k = fields.map((f) => norm(r[f])).join('\u0000');
        const bucket = groups.get(k);
        if (bucket) bucket.push(r);
        else groups.set(k, [r]);
      }
      this.byFields.set(sig, groups);
    }
    return groups.get(fields.map((f) => norm(datum[f])).join('\u0000')) ?? [];
  }
}

export interface MarkRowsContext {
  /** The source rows (what the host delivered, with selection ids). */
  rows: DataPoint[];
  /** The aesthetics of the mark's layer. */
  aes: AesMapping;
  /** Facet fields: a mark stands only for rows of its own panel. */
  facetFields: string[];
  /** A shared index over `rows`; built on the fly when absent. */
  index?: RowIndex;
}

/**
 * The rows the mark with this datum stands for. `by` names the
 * aesthetics its geom groups series by (default: colour).
 */
export function markRows(
  select: SelectBy,
  datum: DataPoint,
  ctx: MarkRowsContext,
  by: readonly SeriesAes[] = DEFAULT_SERIES_AES,
): DataPoint[] {
  const recorded = sourceRowsOf(datum);
  if (recorded) return recorded;
  if (select === 'row') return [datum];

  const fields: string[] = [];
  for (const a of by) {
    const f = ctx.aes[a];
    if (typeof f === 'string' && f) fields.push(f);
  }
  fields.push(...ctx.facetFields);
  const axis = select === 'group-x' ? ctx.aes.x : select === 'group-y' ? ctx.aes.y : undefined;
  if (typeof axis === 'string' && axis) fields.push(axis);

  // Only fields the datum carries (a fitted row without the colour field
  // stands for its whole layer) and the source rows carry (the pseudo x
  // of a Y-only boxplot exists only inside the pipeline).
  const index = ctx.index ?? new RowIndex(ctx.rows);
  const keys = [...new Set(fields)].filter((f) => f in datum && index.has(f));
  return index.lookup(keys, datum);
}
