/**
 * Power BI DataView integration
 * Converts Power BI DataView to ggpbi internal data format
 */

import type { DataPoint } from './types';
import { SOURCE_ROWS } from './mark-rows';
import { HIGHLIGHT_VALUES, type HighlightValues, hasCrossHighlight, setHighlightValues, countShare } from './cross-highlight';

/**
 * Minimal Power BI DataView types (subset needed for ggpbi)
 * These mirror the actual Power BI SDK types
 */
export interface DataViewCategoryColumn {
  source: {
    displayName: string;
    queryName?: string;
    roles?: { [key: string]: boolean };
    type?: any;
  };
  values: any[];
  identity?: any[];
}

export interface DataViewValueColumn {
  source: {
    displayName: string;
    queryName?: string;
    roles?: { [key: string]: boolean };
    groupName?: string | number | boolean | null;
  };
  values: (number | null)[];
  /**
   * Cross-highlight: present when another visual selects and this visual
   * declares `supportsHighlight`. Same length as `values`; `null` where a
   * value is not part of the selection.
   */
  highlights?: (number | null)[];
}

export interface DataViewValueColumns extends Array<DataViewValueColumn> {
  source?: any;
}

export interface DataViewCategorical {
  categories?: DataViewCategoryColumn[];
  values?: DataViewValueColumns;
}

export interface DataView {
  categorical?: DataViewCategorical;
  metadata?: {
    columns?: any[];
    objects?: Record<string, any>;
  };
}

export interface ConversionOptions {
  /**
   * Map Power BI field names to ggpbi aesthetic properties
   * E.g., { "Date": "x", "Sales": "y", "Region": "color" }
   */
  fieldMapping?: Record<string, string>;

  /**
   * Map Power BI data role names to ggpbi aesthetic property names.
   * Uses `source.roles` on value columns to determine assignment.
   * E.g., { xAxis: "x_num", yAxis: "y1", yAxis2: "y2", sizeField: "size", labelField: "label" }
   *
   * When provided, value columns are mapped by their role instead of by display name.
   */
  roleMapping?: Record<string, string>;

  /**
   * If true, use display names instead of query names for field keys
   * Default: true
   */
  useDisplayNames?: boolean;

  /**
   * Roles where multiple fields get numbered suffixes (e.g. y→y1, y2).
   * Other roles with duplicates are also auto-numbered.
   */
  numberedRoles?: Set<string>;

  /**
   * Optional factory that creates a Power BI SelectionId for each row.
   * When provided, each DataPoint gets a `__selectionId` property for
   * cross-filtering. In series mode (Color as grouped series) it also gets
   * the row's series group: the id must name category AND series, or a
   * click on one colour's line selects every colour at those categories.
   */
  createSelectionId?: (categoryIndex: number, seriesGroup?: string | number | boolean | null) => any;

  /**
   * In series mode, skip a category × series cell whose value columns are
   * all null. Power BI fills every pair, so these cells are pairs with no
   * rows behind them. Set it when no value column is plotted (only
   * Tooltips measures): a chart that counts rows would count each such
   * cell as one. With a plotted measure, a null is a missing value the
   * layers handle themselves, so the default keeps every cell.
   */
  dropEmptySeriesCells?: boolean;
}

/**
 * Convert Power BI DataView (categorical) to ggpbi Data format
 * 
 * @example
 * ```typescript
 * const dataView = options.dataViews[0]; // from Power BI update()
 * const data = fromDataView(dataView, {
 *   fieldMapping: { "Date": "x", "Sales": "y", "Region": "color" }
 * });
 * ```
 */
/**
 * Resolve the output key for a value column.
 * If roleMapping is provided, uses source.roles to find the mapped name.
 * Otherwise falls back to fieldMapping or display/query name.
 */
function resolveValueKey(
  valCol: DataViewValueColumn,
  roleMapping: Record<string, string> | undefined,
  fieldMapping: Record<string, string>,
  useDisplayNames: boolean,
): string {
  // Role-based mapping: check source.roles against roleMapping
  if (roleMapping && valCol.source.roles) {
    for (const roleName of Object.keys(valCol.source.roles)) {
      if (valCol.source.roles[roleName] && roleMapping[roleName]) {
        return roleMapping[roleName];
      }
    }
  }

  // Fallback: field name mapping
  const fieldName = useDisplayNames
    ? valCol.source.displayName
    : valCol.source.queryName || valCol.source.displayName;
  return fieldMapping[fieldName] || fieldName;
}

/**
 * Pre-compute a unique output key for each value column.
 * Roles listed in numberedRoles always get a numeric suffix (y→y1, y2).
 * Other roles that appear only once keep their base name; if they appear
 * multiple times they also get numbered.
 */
function buildValueKeys(
  values: DataViewValueColumn[],
  roleMapping: Record<string, string> | undefined,
  numberedRoles: Set<string>,
  fieldMapping: Record<string, string>,
  useDisplayNames: boolean,
): string[] {
  // First pass: resolve base key per column and count role occurrences
  const baseKeys: string[] = [];
  const roleSources: (string | null)[] = []; // which role produced this key
  const roleCount: Record<string, number> = {};

  for (const valCol of values) {
    let roleName: string | null = null;
    if (roleMapping && valCol.source.roles) {
      for (const rn of Object.keys(valCol.source.roles)) {
        if (valCol.source.roles[rn] && roleMapping[rn]) {
          roleName = rn;
          break;
        }
      }
    }
    roleSources.push(roleName);

    if (roleName && roleMapping) {
      const base = roleMapping[roleName];
      baseKeys.push(base);
      roleCount[roleName] = (roleCount[roleName] || 0) + 1;
    } else {
      baseKeys.push(resolveValueKey(valCol, roleMapping, fieldMapping, useDisplayNames));
    }
  }

  // Second pass: apply numbering
  const roleIdx: Record<string, number> = {};
  const keys: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const roleName = roleSources[i];
    if (roleName && roleMapping) {
      const needsNumber = numberedRoles.has(roleName) || (roleCount[roleName] > 1);
      if (needsNumber) {
        roleIdx[roleName] = (roleIdx[roleName] || 0) + 1;
        keys.push(`${baseKeys[i]}${roleIdx[roleName]}`);
      } else {
        keys.push(baseKeys[i]);
      }
    } else {
      keys.push(baseKeys[i]);
    }
  }
  return keys;
}

/** Roles that only read a value (tooltip rows, `{Field}` in a text) and never need a column of their own. */
const READING_ROLES: ReadonlySet<string> = new Set(['tooltip', 'text']);

/**
 * One value column per well. Power BI sends a measure that sits in two
 * wells (the same measure in Y and Label) as ONE column with both roles,
 * and a column has one key: the second well stayed empty, so the labels
 * were missing. Such a column is repeated, once per well that draws it;
 * a reading role stays with the first copy.
 */
function splitWells(
  values: DataViewValueColumns | undefined,
  roleMapping: Record<string, string> | undefined,
): DataViewValueColumns {
  const columns: DataViewValueColumn[] = Array.from(values ?? []);
  const split = columns.flatMap(col => {
    const active = Object.keys(col?.source?.roles ?? {}).filter(r => col.source.roles![r]);
    const drawn = active.filter(r => roleMapping?.[r] && !READING_ROLES.has(r));
    if (drawn.length === 0 || active.length === 1) return [col];
    const others = active.filter(r => !drawn.includes(r));
    return drawn.map((role, i) => ({
      ...col,
      source: {
        ...col.source,
        roles: Object.fromEntries([role, ...(i === 0 ? others : [])].map(r => [r, true])),
      },
    }));
  });
  return Object.assign(split, values?.source && { source: values.source }) as unknown as DataViewValueColumns;
}

/** Output key of a category or series column: its name, or what fieldMapping makes of it. */
function columnKey(
  source: { displayName: string; queryName?: string },
  fieldMapping: Record<string, string>,
  useDisplayNames: boolean,
): string {
  const fieldName = useDisplayNames
    ? source.displayName
    : source.queryName || source.displayName;
  return fieldMapping[fieldName] || fieldName;
}

/**
 * Series grouping: when values are grouped by a series field,
 * DataViewValueColumns.source holds the grouping column and each value
 * column carries its series value in source.groupName.
 *
 * Power BI may still populate values.source (series metadata) when there
 * are *no* value columns (e.g. raw Y in categories with "Don't summarize"),
 * so this counts as grouped only when value columns exist. Returns the
 * value columns per series value in first-seen order, or null.
 */
function seriesGroups(values: DataViewValueColumns): Array<{
  groupName: string | number | boolean | null;
  groupCols: DataViewValueColumn[];
}> | null {
  if (!values.source || values.length === 0) return null;
  const groupMap = new Map<string | number | boolean | null, DataViewValueColumn[]>();
  for (const valCol of values) {
    const gn = valCol.source.groupName ?? null;
    if (!groupMap.has(gn)) groupMap.set(gn, []);
    groupMap.get(gn)!.push(valCol);
  }
  return Array.from(groupMap.entries()).map(([groupName, groupCols]) => ({ groupName, groupCols }));
}

export function fromDataView(
  dataView: DataView,
  options: ConversionOptions = {}
): DataPoint[] {
  const { fieldMapping = {}, roleMapping, useDisplayNames = true, createSelectionId, dropEmptySeriesCells = false } = options;
  const numberedRoles = options.numberedRoles ?? new Set<string>();

  if (!dataView.categorical) {
    throw new Error('ggpbi: DataView must have categorical data');
  }

  const categorical = dataView.categorical;
  const categories = categorical.categories || [];
  const values = splitWells(categorical.values, roleMapping);

  // Determine row count.
  // Power BI usually keeps category/value column lengths aligned, but during
  // interactive field changes we can temporarily see mismatched lengths.
  // Using max() makes updates more stable and avoids rendering "empty".
  const rowCount = Math.max(
    0,
    ...categories.map(c => c.values.length),
    ...Array.from(values).map(v => (v?.values?.length ?? 0)),
  );

  if (rowCount === 0) {
    return [];
  }

  const seriesGroupList = seriesGroups(values);
  const rows: DataPoint[] = [];
  // Cross-highlight: keep highlights per row only when Power BI sent any,
  // so rows without them stay exactly as before.
  const withHighlights = Array.from(values).some(v => Array.isArray(v?.highlights));

  if (seriesGroupList) {
    // Grouped by series: create N×M rows (categories × series groups)
    const mappedSeriesName = columnKey(values.source, fieldMapping, useDisplayNames);

    // Pre-compute keys per group so each group numbers independently
    const groups = seriesGroupList.map(({ groupName, groupCols }) => ({
      groupName,
      groupCols,
      groupKeys: buildValueKeys(groupCols, roleMapping, numberedRoles, fieldMapping, useDisplayNames),
    }));

    // IMPORTANT: iterate rows (categories) first, then series groups.
    // This preserves the category order exactly as Power BI delivers it
    // (incl. native sort). If we iterate groups first, the first-seen category
    // order becomes dependent on group ordering and can scramble the axis.
    for (let i = 0; i < rowCount; i++) {
      for (const grp of groups) {
        if (dropEmptySeriesCells && grp.groupCols.every(c => c.values[i] == null)) continue;
        const row: Record<string, any> = {};

        // Category columns
        for (const cat of categories) {
          row[columnKey(cat.source, fieldMapping, useDisplayNames)] = cat.values[i];
        }

        // All value columns in this group (multiple measures per series group)
        for (let gi = 0; gi < grp.groupCols.length; gi++) {
          row[grp.groupKeys[gi]] = grp.groupCols[gi].values[i];
        }
        if (withHighlights) {
          const map: HighlightValues = {};
          for (let gi = 0; gi < grp.groupCols.length; gi++) {
            map[grp.groupKeys[gi]] = grp.groupCols[gi].highlights?.[i] ?? null;
          }
          (row as Record<symbol, unknown>)[HIGHLIGHT_VALUES] = map;
        }

        // Series group
        row[mappedSeriesName] = grp.groupName;

        if (createSelectionId) {
          row.__selectionId = createSelectionId(i, grp.groupName);
        }

        rows.push(row);
      }
    }
  } else {
    // Pre-compute keys with numbering support
    const valueKeys = buildValueKeys(
      values as unknown as DataViewValueColumn[],
      roleMapping, numberedRoles, fieldMapping, useDisplayNames,
    );

    // No series grouping: one row per category value
    for (let i = 0; i < rowCount; i++) {
      const row: Record<string, any> = {};

      for (const cat of categories) {
        row[columnKey(cat.source, fieldMapping, useDisplayNames)] = cat.values[i];
      }

      for (let vi = 0; vi < values.length; vi++) {
        row[valueKeys[vi]] = values[vi].values[i];
      }
      if (withHighlights) {
        const map: HighlightValues = {};
        for (let vi = 0; vi < values.length; vi++) {
          map[valueKeys[vi]] = values[vi].highlights?.[i] ?? null;
        }
        (row as Record<symbol, unknown>)[HIGHLIGHT_VALUES] = map;
      }

      if (createSelectionId) {
        row.__selectionId = createSelectionId(i);
      }

      rows.push(row);
    }
  }

  return rows;
}

/**
 * The field name behind every data key `fromDataView` writes, given the
 * same DataView and options.
 *
 * The converter keys rows by role, not by field: with the visual's
 * mapping a raw ("Don't summarize") Y column becomes `yRaw1`, a Y measure
 * `y1`, an X measure `x` (or `x1`, `x2`), the Size well `size`. Anything
 * shown to the report author has to name those keys by the fields they
 * dragged in. Keys that already are display names map to themselves.
 * Later columns win a shared key, as they do in the rows.
 */
export function fieldDisplayNames(
  dataView: DataView,
  options: ConversionOptions = {},
): Record<string, string> {
  const { fieldMapping = {}, roleMapping, useDisplayNames = true } = options;
  const numberedRoles = options.numberedRoles ?? new Set<string>();
  const categorical = dataView.categorical ?? {};
  const values = splitWells(categorical.values, roleMapping);
  const names: Record<string, string> = {};

  for (const cat of categorical.categories ?? []) {
    names[columnKey(cat.source, fieldMapping, useDisplayNames)] = cat.source.displayName;
  }
  const groups = seriesGroups(values);
  for (const cols of groups ? groups.map(g => g.groupCols) : [Array.from(values)]) {
    const keys = buildValueKeys(cols, roleMapping, numberedRoles, fieldMapping, useDisplayNames);
    cols.forEach((col, i) => { names[keys[i]] = col.source.displayName; });
  }
  if (groups) {
    names[columnKey(values.source, fieldMapping, useDisplayNames)] = values.source.displayName;
  }
  return names;
}

/**
 * The data keys `fromDataView` writes for the fields in one data role,
 * given the same DataView and options: category ("Don't summarize")
 * columns first, then measures, each in the order Power BI lists them.
 *
 * A measure in the Tooltips well becomes `tooltip` (`tooltip1`,
 * `tooltip2` for several), a column keeps its display name. A field that
 * also sits in another well keeps that well's key (`yRaw1`, `y1`).
 */
export function roleDataKeys(
  dataView: DataView,
  role: string,
  options: ConversionOptions = {},
): string[] {
  const { fieldMapping = {}, roleMapping, useDisplayNames = true } = options;
  const numberedRoles = options.numberedRoles ?? new Set<string>();
  const categorical = dataView.categorical ?? {};
  const values = splitWells(categorical.values, roleMapping);
  const keys: string[] = [];

  for (const cat of categorical.categories ?? []) {
    if (cat.source.roles?.[role]) keys.push(columnKey(cat.source, fieldMapping, useDisplayNames));
  }
  // Every series group holds the same measures under the same keys.
  const cols = seriesGroups(values)?.[0].groupCols ?? Array.from(values);
  const valueKeys = buildValueKeys(cols, roleMapping, numberedRoles, fieldMapping, useDisplayNames);
  cols.forEach((col, i) => {
    if (col.source.roles?.[role]) keys.push(valueKeys[i]);
  });
  return [...new Set(keys)];
}

/**
 * Rows that only a Text-fields measure filled. A text measure (a title
 * such as "Sales in EUR") has a value at every X, so Power BI returns rows
 * for every X in the model — months long before and after the data — and
 * the x scale spread over all of them. A row counts only when a measure a
 * mark draws has a value there, as without the text measure. Without
 * text columns, or without plotted measure columns, the rows stay as
 * they are.
 */
export function dropTextOnlyRows<T extends Record<string, unknown>>(
  data: T[],
  dataView: DataView,
  options: ConversionOptions = {},
): T[] {
  if (roleDataKeys(dataView, 'text', options).length === 0) return data;
  const { fieldMapping = {}, roleMapping, useDisplayNames = true } = options;
  const numberedRoles = options.numberedRoles ?? new Set<string>();
  const values = splitWells(dataView.categorical?.values, roleMapping);
  const cols = seriesGroups(values)?.[0].groupCols ?? Array.from(values);
  const valueKeys = buildValueKeys(cols, roleMapping, numberedRoles, fieldMapping, useDisplayNames);
  const plotted = [...new Set(cols.map((col, i) => (isPlottedValueColumn(col.source.roles as Record<string, boolean>) ? valueKeys[i] : undefined))
    .filter((k): k is string => k !== undefined))];
  if (plotted.length === 0) return data;
  return data.filter(row => plotted.some(k => row[k] !== null && row[k] !== undefined));
}

/** The rows of a tooltip `show` or `move` call; other options pass through. */
interface TooltipRows {
  dataItems?: Array<{ displayName: string; value?: unknown }>;
}

/** The part of Power BI's `ITooltipService` the visual uses. */
export interface TooltipServiceLike {
  enabled(): boolean;
  show(options: TooltipRows): void;
  move(options: TooltipRows): void;
  hide(options: unknown): void;
}

/**
 * Wrap Power BI's tooltip service so each row is named by its field.
 *
 * The tooltip code labels every row with the data key it reads. In the
 * library those keys are the caller's own field names; in Power BI they
 * are the converter's (`yRaw1`, `y1`, `size`), so a raw mpg on Y showed
 * as "yRaw1". The wrapper renames each row through `names` (from
 * `fieldDisplayNames`) on its way to the host; unknown keys pass as they are.
 * A field that sits in two wells is listed once.
 */
export function withFieldNames(
  service: TooltipServiceLike,
  names: Record<string, string>,
): TooltipServiceLike {
  const nameOf = (key: string) =>
    Object.prototype.hasOwnProperty.call(names, key) ? names[key] : key;
  const rename = (options: TooltipRows): TooltipRows =>
    options?.dataItems
      ? {
          ...options,
          dataItems: options.dataItems
            .map(item => ({ ...item, displayName: nameOf(item.displayName) }))
            // One measure in two wells has two keys, but is one field.
            .filter((item, i, all) => all.findIndex(o => o.displayName === item.displayName && o.value === item.value) === i),
        }
      : options;
  return {
    enabled: () => service.enabled(),
    show: options => service.show(rename(options)),
    move: options => service.move(rename(options)),
    hide: options => service.hide(options),
  };
}

/** Default role mapping for ggpbi aesthetic data roles.
 *  Roles listed in `numberedRoles` get an index suffix (y→y1, y2) when
 *  the user drags multiple fields to the same well.
 *  All other roles map 1-to-1.
 */
export const DEFAULT_ROLE_MAPPING: Record<string, string> = {
  x: 'x',
  y: 'y',
  size: 'size',
  label: 'label',
  fill: 'fill',
  pattern: 'pattern',
  tooltip: 'tooltip',
};

/**
 * Decide how the Label well binds when its column may ALSO serve another
 * categorical role (Color, X, Detail, raw Y). Remapping a shared column to
 * the synthetic 'label' field would steal it from the other role ("name in
 * Color and Label" broke colour binding) — bind aes.label to the shared
 * field name directly instead.
 */
export function resolveLabelBinding(
  labelFieldName: string | undefined,
  otherCategoryFields: Array<string | undefined>,
): { remap: boolean; aesLabel?: string } {
  if (!labelFieldName) return { remap: false };
  const shared = otherCategoryFields.some(f => f !== undefined && f === labelFieldName);
  return shared
    ? { remap: false, aesLabel: labelFieldName }
    : { remap: true, aesLabel: 'label' };
}

/**
 * Restore display-name aliases for dual-role category columns.
 *
 * fromDataView keys each category column under exactly one name. When a
 * column is remapped to a synthetic key (raw Y → yRaw1, Detail → 'detail')
 * but ANOTHER role binds the same column by its display name (Color, Facet,
 * a shared Label), that aesthetic would point at a field that no longer
 * exists ("Category in Y and Color" crashed the visual). Copy the value back
 * under the display name so both bindings see real data.
 */
export function restoreSharedFieldAliases(
  rows: DataPoint[],
  fieldMapping: Record<string, string>,
  boundByDisplayName: Array<string | undefined>,
): void {
  const names = new Set(
    boundByDisplayName.filter((n): n is string => !!n && fieldMapping[n] !== undefined),
  );
  for (const name of names) {
    const key = fieldMapping[name];
    for (const row of rows) {
      row[name] = row[key];
    }
  }
}

/**
 * Classify a DataView that has measures but no category columns.
 * A measure in X and no Y at all is 'x-only' — the value renders as a
 * horizontal strip against a synthesized single y group. Anything else
 * with values is 'y-only' (the classic distribution-against-pseudo-x
 * path). Null when categories exist or there are no values.
 *
 * Treating x-only as y-only bound aes.y to the measure's display name —
 * a field the converter never wrote ("Sum of X is missing from the data").
 */
/**
 * Row cap requested in `capabilities.json`
 * (`dataViewMappings[0].categorical.categories.dataReductionAlgorithm`).
 * Kept in sync by `tests/capabilities-sync.test.ts`.
 */
export const DATA_REDUCTION_CAP = 30000;

/**
 * Did the host hand over only part of the data?
 *
 * Power BI reduces large results before the visual sees them, and says so
 * in two ways. `metadata.segment` is the explicit signal — set whenever
 * the DataView is one segment of a larger set. Hitting the cap exactly is
 * the fallback: a segment marker is not guaranteed on every host build,
 * and landing on precisely 30 000 rows by chance is not worth the silence.
 *
 * A chart drawn from a sample must never pass for a chart drawn from
 * everything, so this errs towards saying something.
 */
export function isDataTruncated(
  dataView: { metadata?: { segment?: unknown } } | undefined,
  rowCount: number,
  cap: number = DATA_REDUCTION_CAP,
): boolean {
  if (dataView?.metadata?.segment != null) return true;
  return rowCount >= cap;
}

export function resolveSoloMeasureMode(opts: {
  hasCategories: boolean;
  hasValues: boolean;
  xMeasures: number;
  yFields: number;
}): 'x-only' | 'y-only' | null {
  if (opts.hasCategories || !opts.hasValues) return null;
  return opts.xMeasures > 0 && opts.yFields === 0 ? 'x-only' : 'y-only';
}

/**
 * Value-column roles that no mark draws: the column only feeds the
 * tooltip, only colours or hatches marks another field places (Fill,
 * Pattern), or only fills `{Field}` in the title and labels (Text fields).
 */
const UNPLOTTED_VALUE_ROLES: ReadonlySet<string> = new Set(['tooltip', 'fill', 'pattern', 'text']);

/**
 * Does a value column feed a mark (X, Y, Size, Label), not just the tooltip?
 *
 * Power BI delivers Tooltips-well measures as value columns next to the
 * plotted ones. Counting them as "the chart has a measure" sent a lone
 * category in X past the counted-bars path, looking for a Y that was never
 * there (`"Sum of …" is missing from the data`). A column in Y *and*
 * Tooltips is plotted. A column without role metadata counts as plotted,
 * as every column did before.
 */
export function isPlottedValueColumn(roles: Record<string, boolean | undefined> | undefined): boolean {
  if (!roles) return true;
  const active = Object.keys(roles).filter(r => roles[r]);
  return active.length === 0 || active.some(r => !UNPLOTTED_VALUE_ROLES.has(r));
}

/**
 * Count rows per combination of the given fields — the counted bars of a
 * chart with a category in X and no measure (ggplot2's `geom_bar()`).
 *
 * Each result row carries the group fields and the count in `__count`,
 * nothing else: a counted bar stands for many rows, so no single row's
 * other values (Detail, tooltips, selection id) belong on it. The rows it
 * counted sit under `SOURCE_ROWS`, so a click selects all of them, as on a
 * bar `stat_count` computed. Groups keep the order in which they first
 * appear.
 */
export function countRows(data: DataPoint[], fields: string[]): DataPoint[] {
  const groups = new Map<string, { counted: DataPoint; rows: DataPoint[] }>();
  for (const row of data) {
    const key = fields.map(f => String(row[f])).join('\u0000');
    const group = groups.get(key);
    if (group) {
      group.rows.push(row);
    } else {
      const counted: DataPoint = {};
      for (const f of fields) counted[f] = row[f];
      groups.set(key, { counted, rows: [row] });
    }
  }
  // Cross-highlight: a counted bar's selected share is the number of its
  // highlighted rows (null when none is).
  const crossHighlight = hasCrossHighlight(data);
  return [...groups.values()].map(({ counted, rows }) => {
    const row: DataPoint = { ...counted, __count: rows.length, [SOURCE_ROWS]: rows };
    if (crossHighlight) setHighlightValues(row, { __count: countShare(rows) });
    return row;
  });
}

/**
 * Parse the Reference Lines card's position input into data-space values.
 *
 * Accepts a comma-separated list of numbers and the keywords `mean` and
 * `median`, which are computed from the given field of the bound data —
 * "draw the average" without a DAX measure. Unparsable entries are
 * skipped rather than failing the render.
 */
export function resolveReferencePositions(
  input: string | undefined,
  data: DataPoint[],
  field: string | undefined,
): number[] {
  const text = String(input ?? '').trim();
  if (text === '') return [];

  // null/'' must be dropped BEFORE Number(): Number(null) is 0, which
  // would pull an average towards zero for every empty cell.
  const values = field
    ? data
        .filter(d => d[field] != null && d[field] !== '')
        .map(d => Number(d[field]))
        .filter(v => Number.isFinite(v))
        .sort((a, b) => a - b)
    : [];

  const out: number[] = [];
  for (const rawPart of text.split(',')) {
    const part = rawPart.trim().toLowerCase();
    if (part === '') continue;
    if (part === 'mean' || part === 'avg' || part === 'average') {
      if (values.length > 0) out.push(values.reduce((a, b) => a + b, 0) / values.length);
    } else if (part === 'median') {
      if (values.length > 0) {
        const mid = values.length >> 1;
        out.push(values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2);
      }
    } else {
      const n = Number(part);
      if (Number.isFinite(n)) out.push(n);
    }
  }
  return out;
}

/** Roles where multiple fields should be numbered (y→y1, y2). */
export const NUMBERED_ROLES: Set<string> = new Set(['y']);

/**
 * Read ggpbi-specific objects from DataView metadata.
 *
 * Power BI delivers visual.json `objects` via `dataView.metadata.objects`.
 * This helper extracts geom type, style, and scale config with type safety.
 *
 * @example
 * ```typescript
 * const objs = getObjects(dataView);
 * // objs.geomType → 'point' | 'line' | 'bar' | ...
 * // objs.alpha    → 0.7
 * // objs.size     → 3
 * // objs.scaleX   → 'time'
 * // objs.scaleY   → 'linear'
 * ```
 */
export interface GgpbiObjects {
  geomType: string;
  alpha?: number;
  size?: number;
  color?: string;
  fill?: string;
  scaleX?: string;
  scaleY?: string;
  xLabel?: string;
  yLabel?: string;
  showLegend?: boolean;
  panelFill?: string;
  gridlineColor?: string;
  ink?: string;
  paper?: string;
  baseSize?: number;
}

/**
 * Resolve a colour value from Power BI metadata or the Format Pane model.
 *
 * Power BI normally hands a visual `{ solid: { color: "#hex" } }`, already
 * resolved from the report's expression. Every other shape a colour can
 * take on the way is accepted too, so a colour that reaches the visual
 * is never silently dropped:
 *
 * - `"#hex"` and a quoted literal `"'#hex'"`
 * - `{ value: … }` — the formatting model's slice value
 * - `{ solid: { color: … } }` — with a string or an expression inside
 * - `{ expr: { Literal: { Value: "'#hex'" } } }` — the PBIR expression form
 * - `ThemeDataColor` (with a palette to resolve it against)
 */
export function resolveColor(val: any, palette: string[] = []): string | undefined {
  if (val == null) return undefined;
  if (typeof val === 'string') {
    const s = val.trim().replace(/^'(.*)'$/s, '$1').trim();
    return s === '' ? undefined : s;
  }
  if (typeof val !== 'object') return undefined;
  if ('solid' in val) return resolveColor(val.solid?.color, palette);
  if ('value' in val) return resolveColor(val.value, palette);
  const literal = val.expr?.Literal?.Value;
  if (typeof literal === 'string') return resolveColor(literal, palette);
  const tdc = val.expr?.ThemeDataColor ?? val.ThemeDataColor;
  if (tdc && palette.length > 0) {
    const base = palette[tdc.ColorId % palette.length];
    return tdc.Percent ? adjustBrightness(base, tdc.Percent) : base;
  }
  return undefined;
}

/**
 * Adjust brightness of a hex color by a percentage (-100 to +100).
 * Positive = lighter, negative = darker.
 */
export function adjustBrightness(hex: string, percent: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);

  const adjust = (c: number) => {
    if (percent > 0) {
      return Math.round(c + (255 - c) * (percent / 100));
    }
    return Math.round(c * (1 + percent / 100));
  };

  const nr = Math.max(0, Math.min(255, adjust(r)));
  const ng = Math.max(0, Math.min(255, adjust(g)));
  const nb = Math.max(0, Math.min(255, adjust(b)));

  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

export function getObjects(dataView: DataView, palette: string[] = []): GgpbiObjects {
  const objs: any = dataView.metadata?.objects ?? {};

  // Read geom type (defaults to 'bar' for backwards compatibility)
  const geomType: string =
    objs.geom?.type ?? 'bar';

  // Read geom style
  const alpha: number | undefined =
    objs.geomStyle?.alpha != null ? Number(objs.geomStyle.alpha) : undefined;
  const size: number | undefined =
    objs.geomStyle?.size != null ? Number(objs.geomStyle.size) : undefined;
  const color: string | undefined =
    objs.geomStyle?.color ?? undefined;
  const fill: string | undefined =
    resolveColor(objs.geomStyle?.fill, palette);

  // Read scale types ('auto' means no override)
  const rawScaleX = objs.scaleX?.type;
  const rawScaleY = objs.scaleY?.type;
  const scaleX: string | undefined =
    rawScaleX && rawScaleX !== 'auto' ? rawScaleX : undefined;
  const scaleY: string | undefined =
    rawScaleY && rawScaleY !== 'auto' ? rawScaleY : undefined;

  // Read axis labels
  const xLabel: string | undefined = objs.scaleX?.label || undefined;
  const yLabel: string | undefined = objs.scaleY?.label || undefined;

  // Read legend toggle
  const showLegend: boolean | undefined =
    objs.legend?.show != null ? Boolean(objs.legend.show) : undefined;

  // Read theme properties
  const panelFill: string | undefined =
    resolveColor(objs.theme?.panelFill, palette) ?? undefined;
  const gridlineColor: string | undefined =
    resolveColor(objs.theme?.gridlineColor, palette) ?? undefined;
  const ink: string | undefined =
    resolveColor(objs.theme?.ink, palette) ?? undefined;
  const paper: string | undefined =
    resolveColor(objs.theme?.paper, palette) ?? undefined;
  const baseSize: number | undefined =
    objs.theme?.baseSize != null ? Number(objs.theme.baseSize) : undefined;

  return { geomType, alpha, size, color, fill, scaleX, scaleY, xLabel, yLabel, showLegend, panelFill, gridlineColor, ink, paper, baseSize };
}

/**
 * Extract available field names from DataView
 * Useful for debugging or auto-mapping
 */
export function getFields(dataView: DataView): {
  categories: string[];
  values: string[];
} {
  const categorical = dataView.categorical;
  if (!categorical) {
    return { categories: [], values: [] };
  }

  const categories =
    categorical.categories?.map((c) => c.source.displayName) || [];
  const values =
    categorical.values?.map((v) => v.source.displayName) || [];

  return { categories, values };
}
