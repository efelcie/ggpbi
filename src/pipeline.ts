/**
 * Pipeline: PlotSpec → BuiltPlot → (SceneGraph → SVG)
 *
 * Pure data pipeline — no DOM, no side effects.
 *
 * Stages (see buildPlot):
 *   resolveGeoms → computeStat → validateAes
 *   → computeLegendInfo → computeLayout
 *   → computeLayerBindings → computeSizeScale
 *   → computePosition → trainScales → BuiltPlot
 */

import * as d3 from 'd3';
import type { PlotSpec, DataPoint, AesMapping, GeomConfig, Layer, StatType, ScaleType, AxisScaleConfig } from './types';
import { bindData, validateAes, type BoundPoint } from './bind-data';
import { createScale, inferScaleType, createSizeScale, type GgpbiScale, type BandScaleOptions } from './scales';
import { stats, DEFAULT_GEOM_STAT, statBinAxis, type StatResult } from './stats';
import { inferGeom } from './auto-geom';
import { computePosition, nudgeExtentPx } from './position';
import { createDiscreteScale, asDiscreteConfig } from './discrete-scale';
import { continuousBandPx } from './geoms/util';
import type { ResolvedTheme } from './theme';
import { resolveTheme } from './theme';
import { estimateLegendWidth, keyShapeOf, legendRowsHeight, legendGridOf, resolveLegendLabel, type LegendEntry } from './legend';
import { GEOM_DEFAULT_COLOR } from './geoms/util';
import { extendedBreaks, formatBreaksAs } from './breaks';
import { formatDates } from './format';
import { describePlot, hasHiddenTransform, fieldLabelsFor, type LayerDescription } from './describe';
import { shouldWarnAggregated, AGGREGATION_NOTE } from './row-identity';
import { facetDims, parseRowAxes } from './facet-layout';
import { specToCode } from './codegen';
import { specToR } from './r-codegen';

// ---------------------------------------------------------------------------
// Pipeline types
// ---------------------------------------------------------------------------

/** Trained scale model — all scales with their domains learned from data. */
export interface ScaleSet {
  x: GgpbiScale;
  y: GgpbiScale;
  color?: d3.ScaleOrdinal<string, string>;
  /** Unwrapped colour scale for layers exempted from highlighting. */
  colorBase?: d3.ScaleOrdinal<string, string>;
  /** Fill scale for `aes.fill` (scale_fill_discrete / scale_fill_manual). */
  fill?: d3.ScaleOrdinal<string, string>;
  xType: ScaleType;
  yType: ScaleType;
  geomPad: { x: number; y: number };
}

/** A single built layer — data bound to aesthetics, stats computed. */
export interface BuiltLayer {
  geom: GeomConfig;
  data: BoundPoint[];
  aes: AesMapping;
}

/** Plot layout dimensions computed from spec + theme. */
export interface PlotLayout {
  width: number;
  height: number;
  innerWidth: number;
  innerHeight: number;
  margin: { top: number; right: number; bottom: number; left: number };
  /**
   * Room the outer margin holds for y tick labels and ticks on the axis
   * side (left, or right for a right-hand axis). 0 with an explicit margin.
   */
  yAxisRoom?: number;
  /** Room the margin holds for the legend on each side (0 inside the panel). */
  legendRoom?: { top: number; right: number; bottom: number; left: number };
}

/** Legend info computed from data + theme. */
export interface LegendInfo {
  entries: LegendEntry[];
  width: number;
  /**
   * Height of the keys laid out in rows for a top or bottom legend
   * (`guide_legend(nrow =)` makes it more than one row). Default: one row.
   */
  height?: number;
  /**
   * A second guide for `aes.fill` when it maps a different field than
   * Color (ggplot2 draws one legend per scale). With Fill alone, the fill
   * entries are `entries` and `title` names the field.
   */
  fill?: { title: string; entries: LegendEntry[] };
  /** Title of `entries`; default the Color field. Empty: no title. */
  title?: string;
  /**
   * Which aesthetic `entries` belongs to (for click-to-select). 'layer':
   * the entries name layers (`legendLabel`), not values of a field —
   * nothing to select by.
   */
  aes?: 'color' | 'fill' | 'layer';
}

/** Result of the pure data pipeline — everything needed to render. */
export interface BuiltPlot {
  /** Spec after auto-geom and stat transforms. */
  spec: PlotSpec;
  /** Data after stat transforms. */
  data: DataPoint[];
  /** Built layers with bound data. */
  layers: BuiltLayer[];
  /** Trained scales. */
  scales: ScaleSet;
  /** Resolved theme. */
  theme: ResolvedTheme;
  /** Layout dimensions. */
  layout: PlotLayout;
  /** Legend info. */
  legend: LegendInfo;
  /** Pixel padding for geom marks (per axis). */
  geomPadPx: { x: number; y: number };
  /** Resolved subtitle line (explicit or generated); undefined when off. */
  subtitleText?: string;
  /** Generated ggpbi code for the debug view; undefined when off. */
  codeText?: string;
}

// ---------------------------------------------------------------------------
// resolveGeoms — infer geom when no layers specified
// ---------------------------------------------------------------------------

/** Resolve auto-geom if no layers specified. Pure. */
export function resolveGeoms(spec: PlotSpec): PlotSpec {
  if (spec.layers.length > 0) return spec;
  const data = spec.data ?? [];
  if (data.length === 0) return spec;
  const autoGeom = inferGeom(data, spec.aes);
  return { ...spec, layers: [{ geom: autoGeom }] };
}

/**
 * geom_col-style orientation inference (ggplot2 infers bar orientation
 * from the data): a bar/col layer with no explicit orientation flips
 * horizontal when x is continuous and y is discrete — "value in X,
 * grouping in Y" must give value bars, not vertical nonsense. Explicit
 * `orientation` always wins. Pure.
 */
export function inferBarOrientation(spec: PlotSpec, data: DataPoint[]): PlotSpec {
  const isBar = (g: GeomConfig): boolean => g.type === 'bar' || g.type === 'col';
  const needsInference = spec.layers.some(
    l => isBar(l.geom) && !(l.geom as { orientation?: string }).orientation,
  );
  if (!needsInference || !spec.aes.x || !spec.aes.y || data.length === 0) return spec;

  const declaredType = (s?: ScaleType | AxisScaleConfig): ScaleType | undefined =>
    typeof s === 'string' ? s : s?.type;
  const xType = declaredType(spec.scales?.x) ?? inferScaleType(data, spec.aes.x);
  const yType = declaredType(spec.scales?.y) ?? inferScaleType(data, spec.aes.y);
  const xContinuous = xType === 'linear' || xType === 'log' || xType === 'sqrt' || xType === 'time';
  const yDiscrete = yType === 'ordinal' || yType === 'category';
  if (!(xContinuous && yDiscrete)) return spec;

  return {
    ...spec,
    layers: spec.layers.map(l =>
      isBar(l.geom) && !(l.geom as { orientation?: string }).orientation
        ? { ...l, geom: { ...l.geom, orientation: 'y' } as GeomConfig }
        : l,
    ),
  };
}

// ---------------------------------------------------------------------------
// mergeAes / computeLayerBindings — bind data to aesthetics per layer
// ---------------------------------------------------------------------------

/**
 * Merge aes mappings: layer-local overrides global, but only for non-empty values.
 */
export function mergeAes(base: AesMapping, overrides?: Partial<AesMapping>): AesMapping {
  if (!overrides) return base;
  const filtered: Partial<AesMapping> = {};
  for (const [k, v] of Object.entries(overrides) as Array<[keyof AesMapping, any]>) {
    if (v !== undefined && v !== null && v !== '') {
      (filtered as any)[k] = v;
    }
  }
  return { ...base, ...filtered };
}

/**
 * Bind data to aesthetics for each layer. Pure.
 * Returns one BoundPoint[] per layer.
 *
 * Per-layer stats (like smooth) are applied here: the layer's data
 * is transformed before binding, keeping other layers' data intact.
 */
export function computeLayerBindings(
  data: DataPoint[],
  globalAes: AesMapping,
  layers: Layer[],
  scales?: PlotSpec['scales'],
): BoundPoint[][] {
  const globalBound = bindData(data, globalAes);

  return layers.map(layer => {
    const layerAes = layer.aes ?? layer.geom.aes;
    const merged = layerAes ? mergeAes(globalAes, layerAes) : globalAes;

    // Per-layer row filter (ggplot2 layer-local data): restrict this
    // layer's rows before stats and binding.
    const layerData = applyLayerFilter(data, layer.geom, merged, scales);

    // Per-layer stat (smooth): transform data before binding
    const statType = resolveLayerStat(layer, globalAes, data);
    if (statType === 'smooth') {
      const statFn = stats[statType];
      const result = statFn(layerData, merged, layer.geom);
      const smoothAes = result.aesOverrides
        ? mergeAes(merged, result.aesOverrides)
        : merged;
      return bindData(result.data, smoothAes);
    }

    if (layerAes || layerData !== data) {
      return bindData(layerData, merged);
    }
    return globalBound;
  });
}

/**
 * Apply a layer's `filter` option (ggplot2's layer-local `data = subset(...)`).
 *
 * A function keeps matching rows. The keywords 'min' / 'max' / 'extremes'
 * keep, per discrete-axis group, the row(s) with the lowest / highest /
 * both value(s) on the continuous axis — the ends of a dumbbell. When
 * neither axis is discrete, rows group by the group/color aesthetic (or
 * form one group). Returns `data` unchanged when there is no filter.
 */
export function applyLayerFilter(
  data: DataPoint[],
  geom: GeomConfig,
  aes: AesMapping,
  scales?: PlotSpec['scales'],
): DataPoint[] {
  const filter = geom.filter;
  if (!filter) return data;
  if (typeof filter === 'function') return data.filter(filter);

  const declaredType = (axis: 'x' | 'y'): ScaleType | undefined => {
    const s = scales?.[axis];
    if (!s) return undefined;
    return typeof s === 'string' ? s : s.type;
  };
  const axisType = (axis: 'x' | 'y', field?: string): ScaleType | undefined =>
    declaredType(axis) ?? (field ? inferScaleType(data, field) : undefined);
  const isDiscrete = (t?: ScaleType): boolean => t === 'ordinal' || t === 'category';

  const xDiscrete = isDiscrete(axisType('x', aes.x));
  const yDiscrete = isDiscrete(axisType('y', aes.y));

  let groupField: string | undefined;
  let valueField: string | undefined;
  if (yDiscrete && !xDiscrete) {
    groupField = aes.y;
    valueField = aes.x;
  } else if (xDiscrete && !yDiscrete) {
    groupField = aes.x;
    valueField = aes.y;
  } else {
    groupField = aes.group ?? aes.color;
    valueField = aes.y ?? aes.x;
  }
  if (!valueField) return data;

  const groups = new Map<string, DataPoint[]>();
  for (const d of data) {
    const v = d[valueField];
    if (v == null || (typeof v === 'number' && isNaN(v))) continue;
    const key = groupField ? String(d[groupField]) : '';
    const rows = groups.get(key);
    if (rows) rows.push(d);
    else groups.set(key, [d]);
  }

  const keep = new Set<DataPoint>();
  for (const rows of groups.values()) {
    let lo = rows[0];
    let hi = rows[0];
    for (const r of rows) {
      if (Number(r[valueField]) < Number(lo[valueField])) lo = r;
      if (Number(r[valueField]) > Number(hi[valueField])) hi = r;
    }
    if (filter === 'min' || filter === 'extremes') keep.add(lo);
    if (filter === 'max' || filter === 'extremes') keep.add(hi);
  }
  return data.filter(d => keep.has(d));
}

// ---------------------------------------------------------------------------
// computeStat — statistical transforms (count, boxplot, …)
// ---------------------------------------------------------------------------

/**
 * Resolve the effective stat for a layer.
 *
 * Priority: Layer.stat → GeomConfig.stat → default for geom type.
 * Special case: bar with explicit y → identity (no counting needed).
 */
/**
 * Does the data carry more than one row per (category × colour × group ×
 * facet)? That is the shape where drawing one rectangle per row differs
 * visibly from drawing the group total.
 */
function hasMultipleRowsPerGroup(
  data: DataPoint[] | undefined,
  aes: AesMapping,
  horizontal: boolean,
  facetFields: string[] = [],
): boolean {
  if (!data || data.length === 0) return false;
  const catField = horizontal ? aes.y : aes.x;
  if (!catField) return false;
  const keyFields = [catField, aes.color, aes.fill, aes.group, aes.facetRow, aes.facetCol, ...facetFields]
    .filter((f): f is string => !!f);
  const seen = new Set<string>();
  for (const d of data) {
    const key = keyFields.map(f => String(d[f])).join('\u0000');
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

/** The fields a facet spec splits panels by (wrap, or row and col). */
export function facetFields(facet?: PlotSpec['facet']): string[] {
  if (!facet) return [];
  if (facet.wrap) return [facet.wrap];
  return [facet.row, facet.col].filter((f): f is string => !!f);
}

/** Missing in the ggplot2 sense: null, undefined, '' or NaN. */
export function isMissingValue(v: unknown): boolean {
  return v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));
}

/**
 * The rows a layer actually draws from: those where its own value
 * aesthetic is present. ggplot2 drops missing values per layer
 * (remove_missing), so a row that only carries another layer's measure
 * — Power BI delivers one row per (category × facet) when any measure is
 * non-blank — does not count towards this layer's groups.
 */
function rowsWithValue(data: DataPoint[] | undefined, field: string | undefined): DataPoint[] | undefined {
  if (!data || !field) return data;
  return data.filter(d => !isMissingValue(d[field]));
}

export function resolveLayerStat(
  layer: Layer,
  globalAes: AesMapping,
  data?: DataPoint[],
  facet?: PlotSpec['facet'],
): StatType {
  // Explicit stat on layer or geom config wins
  const explicit = layer.stat ?? layer.geom.stat;
  if (explicit) return explicit;

  // Default stat for this geom type
  const defaultStat = DEFAULT_GEOM_STAT[layer.geom.type];
  if (!defaultStat) return 'identity';

  // Bar without a value mapping → count (like ggplot2: geom_bar() defaults
  // to stat_count). The value axis depends on orientation: horizontal bars
  // put categories on y and the value on x.
  if (defaultStat === 'count') {
    const horizontal = ('orientation' in layer.geom) && layer.geom.orientation === 'y';
    // The layer's own mapping decides: Power BI binds each layer to its
    // own measure (y2 for layer 2) on top of the global y.
    const aes = mergeAes(globalAes, layer.aes ?? layer.geom.aes);
    const valueField = horizontal ? aes.x : aes.y;
    if (valueField) {
      // Several rows per (category × colour × panel) → sum them instead
      // of drawing one rectangle per row (see statSumFn). Power BI sends
      // this shape whenever a column is set to "Don't summarize". Only
      // rows that carry this layer's value count, and every facet panel
      // is its own group — otherwise one bar per month in panel B looks
      // like a duplicate of the blank row in panel A.
      return hasMultipleRowsPerGroup(rowsWithValue(data, valueField), aes, horizontal, facetFields(facet))
        ? 'sum'
        : 'identity';
    }
  }

  // Histogram always uses stat_bin (never identity)
  if (defaultStat === 'bin') return 'bin';

  // Smooth always uses stat_smooth
  if (defaultStat === 'smooth') return 'smooth';

  return defaultStat;
}

/**
 * Apply statistical transforms. Pure.
 *
 * Uses the stat registry to dispatch based on resolved stat type.
 * Returns potentially modified spec + data.
 */
/**
 * Drop layer-local aes overrides for aesthetics a stat has just computed.
 * Without this the layer keeps binding the pre-stat field while scales
 * train on the computed one — axis and marks disagree.
 */
function stripStatAes(layers: Layer[], keys: Array<keyof AesMapping>): Layer[] {
  const strip = (a?: Partial<AesMapping>): Partial<AesMapping> | undefined => {
    if (!a) return a;
    let changed = false;
    const out: Partial<AesMapping> = { ...a };
    for (const k of keys) {
      if (k in out) {
        delete out[k];
        changed = true;
      }
    }
    return changed ? out : a;
  };

  return layers.map(layer => {
    const layerAes = strip(layer.aes);
    const geomAes = strip(layer.geom.aes);
    if (layerAes === layer.aes && geomAes === layer.geom.aes) return layer;
    return {
      ...layer,
      ...(layerAes !== layer.aes && { aes: layerAes }),
      ...(geomAes !== layer.geom.aes && { geom: { ...layer.geom, aes: geomAes } }),
    };
  });
}

export function computeStat(
  spec: PlotSpec,
  data: DataPoint[],
): { spec: PlotSpec; data: DataPoint[] } {
  // Find the first layer that needs a non-identity, non-per-layer stat.
  // Per-layer stats (smooth) are handled in computeLayerBindings instead.
  for (const layer of spec.layers) {
    const statType = resolveLayerStat(layer, spec.aes, data, spec.facet);
    if (statType === 'identity' || statType === 'boxplot' || statType === 'smooth') continue;

    const statFn = stats[statType];
    // The stat reads the layer's own value field (layer 2 sums y2, not
    // the global y1). Every stat runs per facet panel, the way ggplot2
    // computes every stat per PANEL: the facet field must survive the
    // aggregation, or the panels collapse into one "undefined" panel.
    const statAes = mergeAes(spec.aes, layer.aes ?? layer.geom.aes);
    const range = statType === 'bin'
      ? sharedBinRange(data, statAes, layer.geom, spec.facet)
      : undefined;
    const result = statPerPanel(data, spec.facet, part => statFn(part, statAes, layer.geom, range));

    // A stat that yields nothing leaves the scales with an empty field, whose
    // error blames the field ("no numeric values") instead of the real cause:
    // density and its relatives need at least two observations per group.
    if (data.length > 0 && result.data.length === 0) {
      throw new Error(`ggpbi: stat "${statType}" needs at least 2 values per group`);
    }

    const newAes = result.aesOverrides
      ? { ...spec.aes, ...result.aesOverrides }
      : spec.aes;

    // A stat replaces the data AND the aesthetic it computes (y → __sum,
    // __count, …). Layer-local overrides for that same aesthetic must go:
    // they would still point at the raw field, which the aggregated rows
    // only carry as a leftover of the first row of each group. Power BI
    // sets such an override on every layer (aes.y = 'yRaw1'), so leaving
    // them in place drew the first raw value per bar while the axis was
    // trained on the computed one.
    const newLayers = result.aesOverrides
      ? stripStatAes(spec.layers, Object.keys(result.aesOverrides) as Array<keyof AesMapping>)
      : spec.layers;

    return {
      spec: { ...spec, data: result.data, aes: newAes, layers: newLayers },
      data: result.data,
    };
  }

  return { spec, data };
}

/**
 * The range stat_bin spreads its breaks over when facet panels share the
 * binned axis: the extent of every panel's rows, so all panels get the
 * same bins — ggplot2's compute_bins() reads the scale's dimension, and a
 * fixed scale spans all panels. A free binned axis (freeX, or freeY for a
 * horizontal histogram) leaves each panel to its own range, as in ggplot2
 * with `scales = "free_x"`. Undefined without facets: the data's own
 * range is the same thing.
 */
function sharedBinRange(
  data: DataPoint[],
  aes: AesMapping,
  geom: GeomConfig,
  facet: PlotSpec['facet'],
): [number, number] | undefined {
  if (facetFields(facet).length === 0) return undefined;
  const axis = statBinAxis(aes, geom);
  if (!axis || (axis === 'x' ? facet?.freeX : facet?.freeY)) return undefined;
  const field = aes[axis]!;
  let lo = Infinity;
  let hi = -Infinity;
  for (const d of data) {
    const raw = d[field];
    if (raw == null) continue;
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo <= hi ? [lo, hi] : undefined;
}

/**
 * Run a stat once per facet panel and keep the panel fields on its rows.
 * Without a facet this is just `run(data)`.
 */
function statPerPanel(
  data: DataPoint[],
  facet: PlotSpec['facet'],
  run: (part: DataPoint[]) => StatResult,
): StatResult {
  const fields = facetFields(facet);
  if (fields.length === 0) return run(data);

  const parts = new Map<string, DataPoint[]>();
  for (const d of data) {
    const key = fields.map(f => String(d[f])).join('\u0000');
    const part = parts.get(key);
    if (part) part.push(d);
    else parts.set(key, [d]);
  }
  let aesOverrides: Partial<AesMapping> | undefined;
  const out: DataPoint[] = [];
  for (const part of parts.values()) {
    const result = run(part);
    aesOverrides ??= result.aesOverrides;
    const panel = Object.fromEntries(fields.map(f => [f, part[0][f]]));
    for (const row of result.data) out.push({ ...row, ...panel });
  }
  return { data: out, ...(aesOverrides && { aesOverrides }) };
}

// ---------------------------------------------------------------------------
// computeSizeScale — map size aesthetic to pixel values
// ---------------------------------------------------------------------------

/**
 * Map size aesthetic to pixel radius. Returns NEW arrays (no mutation).
 */
export function computeSizeScale(
  layerBindings: BoundPoint[][],
  data: DataPoint[],
  sizeField?: string,
): BoundPoint[][] {
  if (!sizeField) return layerBindings;

  const sizeScale = createSizeScale(data, sizeField);

  return layerBindings.map(layer =>
    layer.map(bp => {
      if (bp.size != null) {
        return { ...bp, size: sizeScale(Number(bp.size)) };
      }
      return bp;
    }),
  );
}

// ---------------------------------------------------------------------------
// trainScales — learn scale domains from data
// ---------------------------------------------------------------------------

/** Default expand multiplier (ggplot2: expansion(mult = 0.05)) */
const EXPAND_MULT = 0.05;

/** Parse a ScaleConfig entry. */
export function parseScaleConfig(cfg: ScaleType | AxisScaleConfig | undefined): AxisScaleConfig {
  if (!cfg) return {};
  if (typeof cfg === 'string') return { type: cfg };
  return cfg;
}

/** Normalize scale type: validate compatibility with data. */
function normalizeScaleType(chosen: ScaleType | undefined, inferred: ScaleType, axis: 'x' | 'y', warn = true): ScaleType {
  if (!chosen) return inferred;

  const isCategorical = (t: ScaleType) => t === 'ordinal' || t === 'category';
  const isContinuousNumeric = (t: ScaleType) => t === 'linear' || t === 'log' || t === 'sqrt';

  if (isCategorical(inferred) && !isCategorical(chosen)) {
    if (warn) console.warn(`ggpbi: incompatible ${axis}-scale "${chosen}" for categorical data; falling back to "${inferred}"`);
    return inferred;
  }
  if (inferred === 'time' && (chosen === 'log' || chosen === 'sqrt')) {
    if (warn) console.warn(`ggpbi: incompatible ${axis}-scale "${chosen}" for time data; falling back to "time"`);
    return 'time';
  }
  // If the data looks numeric but the user explicitly chose a categorical scale,
  // honour that choice (treat numbers like discrete categories).
  // This is important for scenarios like Power BI numeric groupings where the
  // user wants ticks at 3/4/5 rather than a continuous axis.
  if (isContinuousNumeric(inferred) && chosen === 'time') {
    if (warn) console.warn(`ggpbi: incompatible ${axis}-scale "${chosen}" for numeric data; falling back to "${inferred}"`);
    return inferred;
  }
  return chosen;
}

/** A position value as a number: dates by their time, the rest by Number(). */
function positionNumber(v: unknown): number {
  return v instanceof Date ? v.getTime() : Number(v);
}

/**
 * Band padding for a category axis under an explicit `expand` — the same
 * rule as on a continuous axis, with the categories at 1…n (ggplot2's
 * discrete positions): 'halfStep' puts the band centres at (i + ½) of an
 * even share of the width, 'none' centres the first and last band on the
 * panel edges (a negative outer padding of half a band). A paddingOuter
 * set in the spec wins; 'auto' leaves the default.
 */
export function expandBandOptions(cfg: AxisScaleConfig): BandScaleOptions {
  const paddingInner = cfg.paddingInner;
  const inner = paddingInner ?? 0.1;
  let paddingOuter = cfg.paddingOuter;
  if (paddingOuter === undefined && cfg.expand === 'halfStep') paddingOuter = inner / 2;
  if (paddingOuter === undefined && cfg.expand === 'none') paddingOuter = -(1 - inner) / 2;
  return { paddingInner, paddingOuter };
}

/** Is the expansion fixed (independent of the geoms' pixel padding)? */
export function isFixedExpand(expand: AxisScaleConfig['expand']): expand is 'halfStep' | 'none' {
  return expand === 'halfStep' || expand === 'none';
}

/**
 * Apply ggplot2-style expand padding and optional user limits.
 * Mutates the scale domain. Only continuous scales.
 *
 * `expand` 'none' or 'halfStep' replaces the default (5 % widened by the
 * geoms' pixel padding, `extraPadPx`): the domain then depends on the data
 * alone. 'halfStep' needs the axis `positions` to find the smallest gap.
 */
export function applyExpandAndLimits(
  scale: GgpbiScale,
  scaleType: ScaleType,
  limits?: { min?: number; max?: number },
  extraPadPx: number = 0,
  expand?: AxisScaleConfig['expand'],
  positions?: readonly unknown[],
  pinZero = false,
): void {
  if (scaleType === 'ordinal' || scaleType === 'category') return;

  const dom = (scale as any).domain() as [number, number];
  if (!dom || dom.length < 2) return;

  const range = Number(dom[1]) - Number(dom[0]);
  const expandAmount = isFixedExpand(expand) ? 0 : range * EXPAND_MULT;

  let newMin = Number(dom[0]) - expandAmount;
  let newMax = Number(dom[1]) + expandAmount;

  // Expansion happens in the scale's transform space, like ggplot2's, so
  // log and sqrt axes widen evenly on screen.
  const fwd = scaleType === 'log' ? Math.log
    : scaleType === 'sqrt' ? Math.sqrt
    : (v: number) => v;
  const inv = scaleType === 'log' ? Math.exp
    : scaleType === 'sqrt' ? (t: number) => t * t
    : (t: number) => t;

  if (expand === 'halfStep' && positions) {
    // Half the smallest gap between distinct positions (ggplot2's
    // resolution()) on each side: a bar of full width would just fit.
    const step = continuousBandPx(positions.map(v => fwd(positionNumber(v))), NaN);
    if (Number.isFinite(step) && step > 0) {
      const lo = inv(fwd(Number(dom[0])) - step / 2);
      const hi = inv(fwd(Number(dom[1])) + step / 2);
      if (Number.isFinite(lo)) newMin = lo;
      if (Number.isFinite(hi)) newMax = hi;
    }
  }

  if (!isFixedExpand(expand) && extraPadPx > 0 && typeof (scale as any).range === 'function') {
    try {
      const r = (scale as any).range() as [number, number];
      const rLen = Math.abs(Number(r[1]) - Number(r[0]));

      // Solve for the padded domain EXACTLY: after widening the domain,
      // pixels-per-unit shrink, so inverting the pad on the original scale
      // under-delivers (a 103px request came out as ~87px and boxes were
      // clipped at the panel edges). We need δ such that the original
      // domain occupies rLen − 2·pad pixels — computed in the scale's
      // transform space so log/sqrt axes pad correctly too.
      if (rLen > 2 * extraPadPx) {
        const t0 = fwd(Number(dom[0]));
        const t1 = fwd(Number(dom[1]));
        const tSpan = t1 - t0;
        if (Number.isFinite(tSpan) && tSpan > 0) {
          const delta = (extraPadPx * tSpan) / (rLen - 2 * extraPadPx);
          const lo = inv(t0 - delta);
          const hi = inv(t1 + delta);
          if (Number.isFinite(lo)) newMin = Math.min(newMin, lo);
          if (Number.isFinite(hi)) newMax = Math.max(newMax, hi);
        }
      }
    } catch {
      // ignore
    }
  }

  // Bars stand on the panel edge: a zero end of the trained range is not
  // expanded (ggplot2 would leave 5 % below it).
  if (pinZero && Number(dom[0]) === 0) newMin = 0;
  if (pinZero && Number(dom[1]) === 0) newMax = 0;

  if (limits?.min !== undefined) newMin = limits.min;
  if (limits?.max !== undefined) newMax = limits.max;

  (scale as any).domain([newMin, newMax]);
}

/**
 * The value axes of bars and areas, trained the ggplot2 way: a bar's
 * ymin = 0 and its stack edges join the data range BEFORE the 5 %
 * expansion, so the domain depends on zero and the largest value only.
 * Mutates the unexpanded domain; returns the axes that stand on zero.
 */
function trainBaselineAxes(
  spec: PlotSpec,
  layerBindings: BoundPoint[][],
  xScale: GgpbiScale,
  yScale: GgpbiScale,
  xType: ScaleType,
  yType: ScaleType,
): { x: boolean; y: boolean } {
  const geoms = spec.layers.map(l => l.geom);
  const isBarLike = (g: GeomConfig) => g.type === 'bar' || g.type === 'col' || g.type === 'histogram';
  const hasFillPosition = geoms.some(g => isBarLike(g) && g.position === 'fill');
  const hasHorizontalBars = geoms.some(g => isBarLike(g) && ('orientation' in g ? g.orientation : undefined) === 'y');
  const needsZeroBaseline = geoms.some(g => isBarLike(g) || g.type === 'area');
  const linear = (t: ScaleType) => t === 'linear' || t === 'sqrt';

  // Stack edges (_v0/_v1) of bars: a stack's top, not its single values.
  let stackMin = Infinity;
  let stackMax = -Infinity;
  layerBindings.forEach((points, li) => {
    if (!geoms[li] || !isBarLike(geoms[li])) return;
    for (const pt of points as Array<BoundPoint & { _v0?: number; _v1?: number }>) {
      for (const v of [pt._v0, pt._v1]) {
        if (v !== undefined && Number.isFinite(v)) {
          stackMin = Math.min(stackMin, v);
          stackMax = Math.max(stackMax, v);
        }
      }
    }
  });
  const widen = (scale: GgpbiScale): void => {
    const continuous = scale as d3.ScaleLinear<number, number>;
    const [d0, d1] = continuous.domain();
    continuous.domain([Math.min(d0, 0, stackMin), Math.max(d1, 0, stackMax)]);
  };

  const y = needsZeroBaseline && !hasHorizontalBars && linear(yType);
  if (y) {
    if (hasFillPosition) (yScale as d3.ScaleLinear<number, number>).domain([0, 1]);
    else widen(yScale);
  }
  const x = hasHorizontalBars && linear(xType);
  if (x) widen(xScale);
  return { x, y };
}

/**
 * Compute pixel padding needed so geom marks don't overflow the panel.
 * Returns per-axis padding: bars need padding on the category axis only,
 * points need it on both axes, etc.
 */
export function computeGeomPadding(
  geoms: GeomConfig[],
  layerBindings: BoundPoint[][],
  spec: PlotSpec,
  xType: ScaleType,
  yType: ScaleType,
  innerWidth: number,
  innerHeight: number,
): { x: number; y: number } {
  let xPad = 0;
  let yPad = 0;

  for (let gi = 0; gi < geoms.length; gi++) {
    const geom = geoms[gi];
    switch (geom.type) {
      case 'point': {
        const defaultR = geom.size ?? 4;
        const strokeW = geom.strokeWidth ?? 0.5;
        const pts = layerBindings[gi] ?? [];
        let maxR = defaultR;
        for (const p of pts as any[]) {
          const r = (p?.size ?? defaultR);
          if (typeof r === 'number' && Number.isFinite(r)) maxR = Math.max(maxR, r);
        }
        const pad = maxR + strokeW + 1;
        xPad = Math.max(xPad, pad);
        yPad = Math.max(yPad, pad);
        break;
      }
      case 'line':
      case 'area':
      case 'smooth': {
        const pad = (geom.size ?? 2) / 2 + 1;
        xPad = Math.max(xPad, pad);
        yPad = Math.max(yPad, pad);
        break;
      }
      case 'text': {
        const fontSize = geom.size ?? 12;
        xPad = Math.max(xPad, fontSize * 2);
        // The digits run from 0.8 em above the baseline to 0.2 em below it,
        // and dy moves the baseline: a label lifted off its bar needs more.
        const em = /^(-?[\d.]+)em$/.exec((geom.dy ?? '0.35em').trim());
        const baseline = em && !geom.repel && geom.vjust !== 'inward' ? Number(em[1]) : 0.35;
        yPad = Math.max(yPad, fontSize * Math.max(0.5, 0.8 - baseline, baseline + 0.2));
        break;
      }
      case 'bar':
      case 'col':
      case 'histogram':
      case 'boxplot':
      case 'violin': {
        const isHoriz = ('orientation' in geom) ? geom.orientation === 'y' : false;
        const catAxis = isHoriz ? 'y' : 'x';
        const catType = catAxis === 'x' ? xType : yType;

        // Band scales handle padding via paddingOuter — only add small buffer
        if (catType === 'ordinal' || catType === 'category') {
          const pad = 2;
          if (catAxis === 'x') xPad = Math.max(xPad, pad);
          else yPad = Math.max(yPad, pad);
          break;
        }

        // Continuous scale: estimate half a mark width, the same way the
        // geoms size themselves — from the smallest gap between distinct
        // values (ggplot2's resolution()), scaled by the unpadded
        // pixels-per-unit. Padding the domain only shrinks that ratio, so
        // the estimate errs on the roomy side.
        const catSize = catAxis === 'x' ? innerWidth : innerHeight;
        const field = spec.aes[catAxis];
        if (!field) break;
        const rows = layerBindings[gi] ?? [];
        const values = [...new Set(rows.map(d => Number(d[catAxis === 'x' ? 'x' : 'y'])))]
          .filter(v => Number.isFinite(v));
        const nCat = new Set(rows.map(d => String(d[catAxis === 'x' ? 'x' : 'y']))).size || 1;

        const widthFraction = geom.width ?? 0.9;
        const minGapUnits = continuousBandPx(values, NaN);
        const extent = values.length > 1 ? Math.max(...values) - Math.min(...values) : 0;
        const multiplier = geom.type === 'boxplot' || geom.type === 'violin' ? 0.6 : 0.8;
        const halfBarWidth = Number.isFinite(minGapUnits) && extent > 0
          ? (minGapUnits / extent) * catSize * widthFraction / 2
          : (catSize / nCat) * multiplier * widthFraction / 2;

        if (catAxis === 'x') xPad = Math.max(xPad, halfBarWidth);
        else yPad = Math.max(yPad, halfBarWidth);
        break;
      }
    }

    // position_nudge moves the layer's marks; like ggplot2, a continuous
    // scale makes room for where they land (a band axis has its own
    // outer padding).
    if (geom.position === 'nudge') {
      const rows = layerBindings[gi] ?? [];
      if (xType !== 'ordinal' && xType !== 'category') {
        xPad += nudgeExtentPx(rows.map(d => d.x), xType, geom.nudgeX, innerWidth);
      }
      if (yType !== 'ordinal' && yType !== 'category') {
        yPad += nudgeExtentPx(rows.map(d => d.y), yType, geom.nudgeY, innerHeight);
      }
    }
  }
  return { x: xPad, y: yPad };
}

/**
 * Create the ordinal colour scale (aes.color) from data + theme palette,
 * or from manual values (scale_colour_manual).
 */
function createColorScale(
  data: DataPoint[],
  aes: AesMapping,
  theme: ResolvedTheme,
  scales?: PlotSpec['scales'],
): d3.ScaleOrdinal<string, string> | undefined {
  if (!aes.color) return undefined;
  return createDiscreteScale(data, aes.color, theme.colorPalette, asDiscreteConfig(scales?.color));
}

/** The fill scale (aes.fill): palette or manual values (scale_fill_manual). */
function createFillScale(
  data: DataPoint[],
  aes: AesMapping,
  theme: ResolvedTheme,
  scales?: PlotSpec['scales'],
): d3.ScaleOrdinal<string, string> | undefined {
  if (!aes.fill) return undefined;
  return createDiscreteScale(data, aes.fill, theme.colorPalette, scales?.fill);
}

/**
 * The range a set of bound layers occupies on one continuous axis — what
 * ggplot2 trains a position scale on: every layer's own values (layer 2's
 * y2, not just the global y), range ends, stacked extents, and the zero
 * baseline bars and areas stand on. Missing values are skipped, so a
 * panel where one layer is blank trains on the layers that are not.
 *
 * Undefined when no layer has a finite value on that axis.
 */
export function boundExtent(
  bindings: BoundPoint[][],
  geoms: GeomConfig[],
  axis: 'x' | 'y',
  includeZeroBaseline = true,
): [number, number] | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  const add = (v: unknown): void => {
    if (isMissingValue(v)) return;
    const n = v instanceof Date ? v.getTime() : Number(v);
    if (!Number.isFinite(n)) return;
    if (n < lo) lo = n;
    if (n > hi) hi = n;
  };
  const rangeKeys = axis === 'y'
    ? (['y', 'ymin', 'ymax', 'yend'] as const)
    : (['x', 'xmin', 'xmax', 'xend'] as const);

  bindings.forEach((points, li) => {
    const geom = geoms[li];
    const barLike = !!geom && (geom.type === 'bar' || geom.type === 'col' || geom.type === 'histogram');
    const horizontal = !!geom && 'orientation' in geom && geom.orientation === 'y';
    const valueAxis = horizontal ? 'x' : 'y';
    const onZero = !!geom && standsOnZero(geom, axis);
    let any = false;
    for (const p of points as Array<BoundPoint & { _v0?: number; _v1?: number }>) {
      if (barLike && axis === valueAxis && (p._v0 !== undefined || p._v1 !== undefined)) {
        // Stacked or filled: the stack edges ARE the drawn extent. A blank
        // value stacks as a zero-height segment at 0 — it draws nothing
        // and must not pull the scale to zero.
        if (isMissingValue(p[axis])) continue;
        if (Number.isFinite(p._v0) && Number.isFinite(p._v1)) {
          add(p._v0);
          add(p._v1);
          any = true;
        }
        continue;
      }
      for (const k of rangeKeys) add(p[k]);
      if (!isMissingValue(p[axis]) && Number.isFinite(Number(p[axis]))) any = true;
    }
    if (onZero && includeZeroBaseline && any) add(0);
  });

  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : undefined;
}

/**
 * Does this geom stand on zero along `axis`? Bars (vertical: y, horizontal:
 * x) and vertical areas do — their value scale always includes the
 * baseline, like ggplot2's ymin = 0.
 */
export function standsOnZero(geom: GeomConfig, axis: 'x' | 'y'): boolean {
  const barLike = geom.type === 'bar' || geom.type === 'col' || geom.type === 'histogram';
  const horizontal = 'orientation' in geom && geom.orientation === 'y';
  if (barLike) return axis === (horizontal ? 'x' : 'y');
  return geom.type === 'area' && axis === 'y';
}

/**
 * Train scales from data and spec. Pure (creates new scale objects).
 */
export function trainScales(
  spec: PlotSpec,
  data: DataPoint[],
  layerBindings: BoundPoint[][],
  innerWidth: number,
  innerHeight: number,
  theme: ResolvedTheme,
): ScaleSet {
  const xCfg = parseScaleConfig(spec.scales?.x);
  const yCfg = parseScaleConfig(spec.scales?.y);

  const inferredX = inferScaleType(data, spec.aes.x!);
  const inferredY = inferScaleType(data, spec.aes.y!);

  const xType = normalizeScaleType(xCfg.type, inferredX, 'x');
  const yType = normalizeScaleType(yCfg.type, inferredY, 'y');

  const geoms = spec.layers.map(l => l.geom);
  const geomPad = computeGeomPadding(geoms, layerBindings, spec, xType, yType, innerWidth, innerHeight);

  // Band scale options
  const xBandOpts: BandScaleOptions | undefined =
    (xType === 'ordinal' || xType === 'category')
      ? expandBandOptions(xCfg)
      : undefined;

  // A fixed x expansion ignores the geoms' room: the mapping depends on
  // the data and the panel width only.
  if (xBandOpts && geomPad.x > 0 && !isFixedExpand(xCfg.expand)) {
    const domainLen = new Set(data.map(d => String((d as any)[spec.aes.x!]))).size;
    const step = domainLen > 0 ? (innerWidth / domainLen) : innerWidth;
    const extraFrac = step > 0 ? Math.min(1, (geomPad.x / step)) : 0;
    const baseOuter = xBandOpts.paddingOuter ?? 0.5;
    xBandOpts.paddingOuter = Math.max(baseOuter, extraFrac);
  }

  // Range aesthetics (segment ends, pointrange bounds) extend the domain
  // of their axis — a segment to xend must stay inside the panel.
  const collectRangeFields = (axis: 'x' | 'y'): string[] => {
    const keys: Array<keyof AesMapping> = axis === 'x'
      ? ['xend', 'xmin', 'xmax']
      : ['yend', 'ymin', 'ymax'];
    const fields: string[] = [];
    const layerAesList = [spec.aes, ...spec.layers.map(l => l.aes ?? l.geom.aes)];
    for (const a of layerAesList) {
      if (!a) continue;
      for (const k of keys) {
        const f = a[k];
        if (typeof f === 'string' && f) fields.push(f);
      }
    }
    return fields;
  };

  // X scale (union domain with range fields on continuous axes)
  const xScale = createScale(data, spec.aes.x!, xType, [0, innerWidth], xBandOpts);
  const xRangeFields = collectRangeFields('x');
  if (xRangeFields.length > 0 && xType !== 'ordinal' && xType !== 'category') {
    let xMin = Infinity;
    let xMax = -Infinity;
    for (const field of [spec.aes.x!, ...xRangeFields]) {
      for (const d of data) {
        if (isMissingValue(d[field])) continue;
        const v = Number(d[field]);
        if (!isNaN(v)) {
          if (v < xMin) xMin = v;
          if (v > xMax) xMax = v;
        }
      }
    }
    if (isFinite(xMin) && isFinite(xMax)) {
      (xScale as any).domain([xMin, xMax]);
    }
  }
  // Y scale: union domain across all y-fields
  const allYFields = new Set<string>();
  if (spec.aes.y) allYFields.add(spec.aes.y);
  for (const layer of spec.layers) {
    const layerAes = layer.aes ?? layer.geom.aes;
    if (layerAes?.y) allYFields.add(layerAes.y);
  }
  for (const f of collectRangeFields('y')) {
    if (yType !== 'ordinal' && yType !== 'category') allYFields.add(f);
  }

  let yScale: GgpbiScale;
  if (allYFields.size > 1) {
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const field of allYFields) {
      for (const d of data) {
        // Blank is not zero: Number(null) is 0, and a measure that is
        // BLANK for half the rows would drag every axis down to 0.
        if (isMissingValue(d[field])) continue;
        const v = Number(d[field]);
        if (!isNaN(v)) {
          if (v < yMin) yMin = v;
          if (v > yMax) yMax = v;
        }
      }
    }
    // Build the scale from a field that has values: the global y may be
    // blank where another layer's measure is not.
    const scaleField = [spec.aes.y!, ...allYFields].find(f => data.some(d => !isMissingValue(d[f])))
      ?? spec.aes.y!;
    yScale = createScale(data, scaleField, yType, [innerHeight, 0]);
    if (isFinite(yMin) && isFinite(yMax)) {
      (yScale as any).domain([yMin, yMax]);
    }
  } else {
    yScale = createScale(data, spec.aes.y!, yType, [innerHeight, 0]);
  }
  // Bars and areas stand on zero: the baseline and the stack edges join
  // the trained range first, then both axes expand (and limits apply) once.
  const onZero = trainBaselineAxes(spec, layerBindings, xScale, yScale, xType, yType);
  applyExpandAndLimits(xScale, xType, xCfg, geomPad.x, xCfg.expand,
    isFixedExpand(xCfg.expand) ? data.map(d => d[spec.aes.x!]) : undefined, onZero.x);
  applyExpandAndLimits(yScale, yType, yCfg, geomPad.y, undefined, undefined, onZero.y);

  // Color scale
  const colorScale = createColorScale(data, spec.aes, theme, spec.scales);
  const fillScale = createFillScale(data, spec.aes, theme, spec.scales);

  return { x: xScale, y: yScale, color: colorScale, fill: fillScale, xType, yType, geomPad };
}

// ---------------------------------------------------------------------------
// Layout computation
// ---------------------------------------------------------------------------

/** Compute legend entries and required width. */
export function computeLegendInfo(
  spec: PlotSpec,
  data: DataPoint[],
  theme: ResolvedTheme,
): LegendInfo {
  const info = legendGuides(spec, data, theme);
  // guide_legend(reverse = TRUE): the keys in reverse order.
  if (spec.legendReverse) {
    info.entries = [...info.entries].reverse();
    if (info.fill) info.fill = { ...info.fill, entries: [...info.fill.entries].reverse() };
  }
  return sizeLegend(info, spec, theme);
}

/**
 * The legend's width (right/left: the widest guide, its columns added
 * up) and, for a top or bottom legend, the height of its rows.
 */
export function sizeLegend(info: LegendInfo, spec: PlotSpec, theme: ResolvedTheme): LegendInfo {
  if (info.entries.length === 0) return { ...info, width: 0, height: undefined };
  const grid = legendGridOf(spec);
  const title = info.title ?? spec.aes.color ?? '';
  const width = Math.max(
    estimateLegendWidth(info.entries, title, theme, grid),
    info.fill && info.fill.entries.length > 0 ? estimateLegendWidth(info.fill.entries, info.fill.title, theme, grid) : 0,
  );
  const height = legendRowsHeight(info.entries, title, theme, grid);
  return { ...info, width, height };
}

/** The legend's guides — entries and titles — before layout. */
function legendGuides(
  spec: PlotSpec,
  data: DataPoint[],
  theme: ResolvedTheme,
): LegendInfo {
  const showLegend = spec.showLegend !== false;
  const { color, fill } = spec.aes;
  if (!showLegend || data.length === 0) return { entries: [], width: 0 };
  if (!color && !fill) {
    const entries = layerLegendEntries(spec, data);
    return entries.length > 0
      ? { entries, width: 0, title: '', aes: 'layer' }
      : { entries: [], width: 0 };
  }
  // One guide per scale; the same field in Color and Fill shares one
  // (ggplot2 merges guides with the same title and levels).
  const entriesOf = (scale: d3.ScaleOrdinal<string, string>): LegendEntry[] =>
    scale.domain().map(level => ({ label: level, color: scale(level) }));
  // A Fill measure binds as the key 'fill'; its guide names the field the
  // author dragged in.
  const fillTitle = spec.fieldLabels?.fill ?? fill ?? '';
  const colorScale = createColorScale(data, spec.aes, theme, spec.scales);
  const fillScale = fill && fill !== color ? createFillScale(data, spec.aes, theme, spec.scales) : undefined;
  if (colorScale && color) {
    // Same field in both: the marks take the fill scale's colours when it
    // has its own values, so the shared guide shows those.
    const shared = fill === color && spec.scales?.fill?.values
      ? createFillScale(data, spec.aes, theme, spec.scales)
      : undefined;
    const entries = entriesOf(shared ?? colorScale);
    const fillGuide = fillScale && fill ? { title: fillTitle, entries: entriesOf(fillScale) } : undefined;
    return { entries, width: 0, title: color, aes: 'color', ...(fillGuide && { fill: fillGuide }) };
  }
  const entries = entriesOf(fillScale!);
  return { entries, width: 0, title: fillTitle, aes: 'fill' };
}

/**
 * Legend entries from layer labels — ggplot2's constant mapped to colour,
 * `geom_line(aes(colour = "Plan"))`, one per layer. In layer order; a label
 * two layers share is one entry (the first layer's look); a layer whose
 * values are all missing has none, so a measure that is blank under the
 * current filter leaves no key for a line that is not drawn.
 */
export function layerLegendEntries(spec: PlotSpec, data: DataPoint[]): LegendEntry[] {
  const entries: LegendEntry[] = [];
  const seen = new Set<string>();
  for (const layer of spec.layers) {
    const geom = layer.geom;
    const template = geom.legendLabel?.trim();
    if (!template) continue;
    if (!layerHasData(layer, spec, data)) continue;
    // A label from the data: '{Plan basis}' → the field's value.
    const label = template.includes('{')
      ? resolveLegendLabel(template, layerRows(layer, spec, data), data, spec.dataFieldNames)?.trim()
      : template;
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const shape = keyShapeOf(geom.type);
    const linetype = shape === 'line' && geom.linetype && geom.linetype !== 'solid' ? geom.linetype : undefined;
    entries.push({
      label,
      color: geom.color ?? GEOM_DEFAULT_COLOR,
      shape,
      ...(linetype && { linetype }),
    });
  }
  return entries;
}

/**
 * Whether a layer has anything to draw: some row with a value in its y
 * (x for horizontal bars). A layer whose field the data does not carry
 * (a stat output, a reference line) counts as drawn.
 */
/** The rows a layer draws: those with a value in its y (x for horizontal bars). */
function layerRows(layer: Layer, spec: PlotSpec, data: DataPoint[]): DataPoint[] {
  const field = layerValueField(layer, spec);
  if (!field || !data.some(d => field in d)) return data;
  return data.filter(d => !isMissingValue(d[field]));
}

function layerValueField(layer: Layer, spec: PlotSpec): string | undefined {
  const aes = { ...spec.aes, ...(layer.geom.aes ?? {}), ...(layer.aes ?? {}) };
  const horizontal = (layer.geom as { orientation?: string }).orientation === 'y';
  return horizontal ? aes.x : aes.y;
}

function layerHasData(layer: Layer, spec: PlotSpec, data: DataPoint[]): boolean {
  const field = layerValueField(layer, spec);
  if (!field || !data.some(d => field in d)) return true;
  return data.some(d => !isMissingValue(d[field]));
}

/** Approximate rendered text width in px (char count × average glyph width). */
export function estimateTextWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.6;
}

/** d3 axis default tickPadding (gap between tick line and label). */
export const AXIS_TICK_PADDING = 3;

/**
 * Estimate the widest y-axis tick label in px. Pure — mirrors the labels
 * renderPanel will produce: category values for band scales, formatted
 * Wilkinson breaks for continuous scales.
 */
export function estimateYTickLabelWidth(
  spec: PlotSpec,
  data: DataPoint[],
  theme: ResolvedTheme,
): number {
  const yField = spec.aes.y;
  if (!yField || data.length === 0) return 0;

  const yCfg = parseScaleConfig(spec.scales?.y);
  // element_blank(): no labels, no room.
  if (yCfg.showLabels === false) return 0;
  const inferred = inferScaleType(data, yField);
  const yType = normalizeScaleType(yCfg.type, inferred, 'y', false);

  let labels: string[];
  if (yType === 'ordinal' || yType === 'category') {
    labels = Array.from(new Set(data.map(d => String(d[yField]))));
  } else if (yType === 'time') {
    // d3 time tick labels are short ("March", "12:00", "2024") — assume ~6 chars
    labels = ['MMMMMM'];
  } else {
    // Every layer's own y counts — the widest labels may belong to layer 2.
    const yFields = new Set([yField]);
    for (const layer of spec.layers) {
      const layerY = (layer.aes ?? layer.geom.aes)?.y;
      if (layerY) yFields.add(layerY);
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const field of yFields) {
      for (const d of data) {
        if (isMissingValue(d[field])) continue;
        const v = Number(d[field]);
        if (Number.isFinite(v)) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    }
    if (!isFinite(lo) || !isFinite(hi)) return 0;
    if (yCfg.min !== undefined) lo = yCfg.min;
    if (yCfg.max !== undefined) hi = yCfg.max;
    labels = formatBreaksAs(extendedBreaks(lo, hi, theme.nBreaks), yCfg.labels,
      { ...spec.format, unit: yCfg.labelUnit, unitSuffix: yCfg.unitSuffix, decimals: yCfg.labelDecimals });
  }

  let maxWidth = 0;
  for (const label of labels) {
    maxWidth = Math.max(maxWidth, estimateTextWidth(label, theme.axisTextSize));
  }
  return maxWidth;
}

/** Compute layout dimensions from spec + theme. */
export function computeLayout(
  spec: PlotSpec,
  theme: ResolvedTheme,
  legendWidth: number,
  margin?: { top: number; right: number; bottom: number; left: number },
  /** Whether a subtitle/notice line will be drawn above the panel. */
  hasSubtitle?: boolean,
  /** Height of a top or bottom legend's rows of keys; default one row. */
  legendHeight?: number,
): PlotLayout {
  const width = spec.width ?? 600;
  const height = spec.height ?? 400;

  let baseMargin = margin ?? theme.margin;
  let yAxisRoom = 0;
  const yRight = parseScaleConfig(spec.scales?.y).position === 'right';
  if (!margin) {
    // The theme's static margin budgets one font-height for tick labels,
    // which clips wide labels (e.g. category names on a horizontal strip plot).
    // Grow the y-axis side to fit the widest estimated y tick label, capped at
    // 40% of the chart width so extreme labels can't squeeze out the panel.
    // A blank title (" ", ggplot2's labs(y = NULL)) takes no room.
    const yTitle = !isBlankLabel(spec.yLabel);
    // Blank tick labels (ggplot2 element_blank()) take no room at all:
    // only the ticks stay, so the panel edge no longer depends on the
    // label text — stacked charts line up.
    const yText = parseScaleConfig(spec.scales?.y).showLabels !== false;
    const labelWidth = estimateYTickLabelWidth(spec, spec.data ?? [], theme);
    const titleRoom = yTitle ? theme.axisTitleSize + theme.axisTitleMargin : 0;
    const required = Math.ceil(
      theme.halfLine * 2                             // outer plot margin
      + titleRoom                                    // y-axis title strip
      + labelWidth
      + theme.tickLength + (yText ? AXIS_TICK_PADDING : 0),
    );
    const cap = Math.floor(width * 0.4);
    const floor = yTitle && yText ? theme.margin.left : Math.round(theme.halfLine * 2);
    const side = Math.max(floor, Math.min(required, cap));
    yAxisRoom = Math.max(0, side - theme.halfLine * 2 - titleRoom);

    // Bottom: x tick labels and title, each only when it is drawn.
    const xTitle = !isBlankLabel(spec.xLabel);
    const xAxis = drawsBottomXAxis(spec);
    const xText = xAxis && parseScaleConfig(spec.scales?.x).showLabels !== false;
    const bottom = xTitle && xText
      ? theme.margin.bottom
      : Math.round(
        theme.halfLine * 2
        + (xText ? theme.axisTextSize + theme.halfLine / 2 : xAxis ? theme.tickLength : 0)
        + (xTitle ? theme.axisTitleSize + theme.halfLine / 2 : 0),
      );
    // With the y axis on the right nothing on the left makes room for the
    // first x label, which is centred on the panel's left edge ("Jan. 2024"
    // under a time axis): keep half of it inside the plot.
    const left = yRight
      ? Math.max(Math.round(theme.halfLine * 2), Math.ceil(estimateXTickLabelWidth(spec, theme) / 2))
      : side;
    baseMargin = yRight
      ? { ...theme.margin, left, right: side, bottom }
      : { ...theme.margin, left: side, bottom };
  }

  // The legend takes room on its own side; a top or bottom legend is its
  // rows of keys high (one, unless guide_legend(nrow =) asks for more);
  // an inside legend takes none.
  const legendSide = spec.legendPosition ?? 'right';
  const legendRowHeight = legendWidth > 0
    ? Math.ceil((legendHeight ?? theme.legendTextSize * 1.2) + theme.halfLine * 2)
    : 0;
  const legendRoom = {
    top: legendSide === 'top' ? legendRowHeight : 0,
    right: legendSide === 'right' ? legendWidth : 0,
    bottom: legendSide === 'bottom' ? legendRowHeight : 0,
    left: legendSide === 'left' ? legendWidth : 0,
  };
  const effectiveMargin = {
    ...baseMargin,
    left: baseMargin.left + legendRoom.left,
    right: baseMargin.right + legendRoom.right,
    bottom: baseMargin.bottom + legendRoom.bottom,
    // Subtitle sits above the panel — reserve a line plus breathing room.
    top: baseMargin.top + legendRoom.top
      + (hasSubtitle ?? !!spec.subtitle ? Math.round(theme.plotCaptionSize * 1.9) : 0),
  };
  return {
    width,
    height,
    innerWidth: width - effectiveMargin.left - effectiveMargin.right,
    innerHeight: height - effectiveMargin.top - effectiveMargin.bottom,
    margin: effectiveMargin,
    yAxisRoom,
    legendRoom,
  };
}

/**
 * Estimated width of the widest x tick label: on a time axis the longest
 * month label the chosen date format writes in the report locale (a full
 * year of them), on a numeric axis the formatted breaks. 0 for a category
 * axis — its first label sits half a band inside the panel.
 */
export function estimateXTickLabelWidth(spec: PlotSpec, theme: ResolvedTheme): number {
  const data = spec.data ?? [];
  const xField = spec.aes.x;
  if (!xField || data.length === 0) return 0;
  // Blank labels (showLabels: false) still count: the room this feeds sits
  // left of the panel under a right-hand y axis, and a stack whose bottom
  // chart alone shows x labels must keep one left edge.
  const xCfg = parseScaleConfig(spec.scales?.x);
  const type = normalizeScaleType(xCfg.type, inferScaleType(data, xField), 'x', false);
  let labels: string[] = [];
  if (type === 'time') {
    const year = Array.from({ length: 12 }, (_, m) => new Date(2024, m, 1));
    const fmt = xCfg.dateLabels && xCfg.dateLabels !== 'auto' ? xCfg.dateLabels : 'monthYear';
    labels = formatDates(year, fmt, spec.format ?? {});
  } else if (type === 'linear' || type === 'log' || type === 'sqrt') {
    const xs = data.map(d => Number(d[xField])).filter(Number.isFinite);
    if (xs.length === 0) return 0;
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    if (lo === hi) return 0;
    labels = formatBreaksAs(extendedBreaks(lo, hi, theme.nBreaks), xCfg.labels,
      { ...spec.format, unit: xCfg.labelUnit, unitSuffix: xCfg.unitSuffix, decimals: xCfg.labelDecimals });
  }
  return labels.reduce((w, l) => Math.max(w, estimateTextWidth(l, theme.axisTextSize)), 0);
}

/** A label of only whitespace is ggplot2's `labs(x = NULL)`: no title, no room. */
export function isBlankLabel(label: string | undefined): boolean {
  return label !== undefined && label.trim() === '';
}

/**
 * Does the plot draw x tick labels along its bottom edge? Not when a
 * facet's `rowAxes` takes them off the last row (the flat bar panel of a
 * line-over-bars chart), so that edge needs no room for them.
 */
export function drawsBottomXAxis(spec: PlotSpec): boolean {
  const facet = spec.facet;
  if (!facet?.rowAxes || !(facet.wrap || facet.row || facet.col)) return true;
  const { nRows } = facetDims(facet, (spec.data ?? []) as Array<Record<string, unknown>>);
  return parseRowAxes(facet.rowAxes[nRows - 1])?.x ?? true;
}

// ---------------------------------------------------------------------------
// buildPlot — the main pipeline orchestrator (pure)
// ---------------------------------------------------------------------------

/**
 * Build a plot from a spec — the pure data pipeline.
 *
 * PlotSpec → resolveGeoms → computeStat → validateAes → computeAesthetics
 * → computeSizeScale → trainScales → BuiltPlot
 *
 * No DOM, no D3 selections. Only data in → data out.
 */
/**
 * Resolve the subtitle: an explicit string passes through, 'auto' only
 * speaks up when the plot does something invisible (auto-picked geom,
 * summing, binning, density), 'always' describes unconditionally.
 *
 * `inputSpec` is the pre-resolution spec — it reveals whether the geom
 * was chosen by the user or inferred.
 */
function resolveSubtitle(
  spec: PlotSpec,
  inputSpec: PlotSpec,
  preStatSpec: PlotSpec,
  rawData: DataPoint[],
): string | undefined {
  // Data notices outrank the subtitle setting: the reader has to learn
  // that marks are missing, or that rows were collapsed, even when
  // descriptions are switched off.
  const notes: string[] = [];
  if (spec.truncation) {
    notes.push(`showing a sample of ${spec.truncation.shown.toLocaleString()} rows — the source has more`);
  }
  if (spec.warnAggregated) {
    const descriptions = preStatSpec.layers.map(layer => ({
      geom: layer.geom.type,
      stat: resolveLayerStat(layer, preStatSpec.aes, rawData, preStatSpec.facet),
    }));
    if (shouldWarnAggregated(descriptions, preStatSpec.aes, rawData, spec.sourceRows)) {
      notes.push(AGGREGATION_NOTE);
    }
  }
  const noteLine = notes.length > 0 ? notes.join(' · ') : undefined;
  const withNote = (line: string | undefined) =>
    line && noteLine ? `${line} · ${noteLine}` : line ?? noteLine;

  const mode = spec.subtitle;
  if (!mode) return withNote(undefined);
  if (mode !== 'auto' && mode !== 'always') return withNote(mode);

  const autoGeom = inputSpec.layers.length === 0;
  const descriptions: LayerDescription[] = preStatSpec.layers.map(layer => ({
    geom: layer.geom.type,
    stat: resolveLayerStat(layer, preStatSpec.aes, rawData, preStatSpec.facet),
    autoGeom,
  }));

  if (mode === 'auto' && !hasHiddenTransform(descriptions)) return withNote(undefined);

  // Labels come from the PRE-stat spec: after a stat the aesthetic points
  // at a synthetic field (__sum, __count), which means nothing to a reader.
  const labels = fieldLabelsFor(preStatSpec, spec.fieldLabels ?? {});
  return withNote(describePlot(descriptions, labels, {
    rowCount: rawData.length,
    showRowCount: false,
  }) ?? undefined);
}

/** Synthetic colour key marking unhighlighted rows (row-level gghighlight). */
export const HIGHLIGHT_UNHL = '__ggpbi_unhighlighted__';

/**
 * Apply gghighlight semantics to bound layer data:
 * - reorder points so unhighlighted marks draw first (underneath),
 * - without a colour aesthetic, tag unhighlighted rows with a synthetic
 *   colour key that the wrapped colour scale maps to grey.
 * Scales and legend stay trained on the FULL data, so highlighted groups
 * keep exactly the colours they would have without highlighting.
 */
export function applyHighlightToBindings(
  bindings: BoundPoint[][],
  spec: PlotSpec,
): BoundPoint[][] {
  const hl = spec.highlight;
  if (!hl) return bindings;
  const colorField = spec.aes.color;

  return bindings.map((points, li) => {
    const geom = spec.layers[li]?.geom;
    // Per-layer opt-out: exempted layers stay completely untouched.
    if (geom?.highlight === false) return points;
    const isHighlighted = (bp: BoundPoint): boolean => {
      if (colorField) {
        // Group semantics: judged via the row itself is not enough — the
        // group verdict was precomputed on spec (any row passes). Recompute
        // cheaply per point group using the filter on the row.
        return groupVerdict(points, bp, colorField, hl.filter);
      }
      return hl.filter(bp.datum);
    };

    // Text layers get gghighlight's direct-label semantics: only the
    // highlighted rows keep their labels — grey labels on grey points are
    // noise, and the repel search gets room to breathe. Exempt a text
    // layer with highlight: false to keep every label.
    if (geom?.type === 'text') {
      return points.filter(isHighlighted);
    }

    const unhl: BoundPoint[] = [];
    const hlPts: BoundPoint[] = [];
    for (const bp of points) {
      if (isHighlighted(bp)) hlPts.push(bp);
      else unhl.push(colorField ? bp : { ...bp, color: HIGHLIGHT_UNHL });
    }
    return [...unhl, ...hlPts];
  });
}

/** Cache of group→highlighted verdicts per bindings array. */
const groupVerdictCache = new WeakMap<BoundPoint[], Map<string, boolean>>();
function groupVerdict(
  points: BoundPoint[],
  bp: BoundPoint,
  colorField: string,
  filter: (d: DataPoint) => boolean,
): boolean {
  let cache = groupVerdictCache.get(points);
  if (!cache) {
    cache = new Map<string, boolean>();
    for (const p of points) {
      const key = String(p.datum[colorField]);
      if (!cache.get(key) && filter(p.datum)) cache.set(key, true);
      else if (!cache.has(key)) cache.set(key, false);
    }
    groupVerdictCache.set(points, cache);
  }
  return cache.get(String(bp.datum[colorField])) ?? false;
}

/**
 * Synthetic x field injected when a spec maps only y — every row gets the
 * empty-string category, producing one unlabelled band.
 */
export const X_PSEUDO_FIELD = '__x_all';

export function buildPlot(
  inputSpec: PlotSpec,
  externalMargin?: { top: number; right: number; bottom: number; left: number },
): BuiltPlot {
  const data = inputSpec.data ?? [];
  const theme = resolveTheme(inputSpec.theme);

  // Early exit for empty data
  if (data.length === 0) {
    const legend = computeLegendInfo(inputSpec, data, theme);
    const layout = computeLayout(inputSpec, theme, legend.width, externalMargin, undefined, legend.height);
    return {
      spec: inputSpec,
      data,
      layers: [],
      scales: {
        x: null as any,
        y: null as any,
        xType: 'linear',
        yType: 'linear',
        geomPad: { x: 0, y: 0 },
      },
      theme,
      layout,
      legend,
      geomPadPx: { x: 0, y: 0 },
    };
  }

  // 1. Resolve auto-geom
  let spec = resolveGeoms(inputSpec);

  // 1.5 geom_col-style orientation inference for bar layers
  spec = inferBarOrientation(spec, data);

  // Snapshot before stats: resolveLayerStat must see the user's own
  // aesthetics — after a stat, aes.y points at __count/__sum and would
  // re-resolve to a different stat.
  const preStatSpec = spec;

  // 2. Compute stats (stat_count for bars)
  const statResult = computeStat(spec, data);
  spec = statResult.spec;
  let statData = statResult.data;

  // 2.5 Missing x → constant pseudo category. A y-only mapping (e.g. a
  // single measure) still needs an x position for every geom; a single
  // unlabelled band is the Grammar of Graphics equivalent of ggplot2's
  // implicit single group (one boxplot, one strip, …). The pseudo field
  // never appears in labels — its only value is the empty string.
  if (!spec.aes.x && spec.aes.y) {
    statData = statData.map(d => ({ ...d, [X_PSEUDO_FIELD]: '' }));
    spec = { ...spec, data: statData, aes: { ...spec.aes, x: X_PSEUDO_FIELD } };
  }

  // 3. Validate aesthetics
  validateAes(statData, spec.aes);

  // 4. Compute legend (needs data + theme for width estimation).
  // gghighlight: entries are computed from the FULL data first (stable
  // palette assignment), then filtered to highlighted groups only.
  const legend = computeLegendInfo(spec, statData, theme);
  if (spec.highlight && spec.aes.color) {
    const colorField = spec.aes.color;
    const hlGroups = new Set(
      statData.filter(spec.highlight.filter).map(d => String(d[colorField])),
    );
    legend.entries = legend.entries.filter(e => hlGroups.has(e.label));
    Object.assign(legend, sizeLegend(legend, spec, theme));
  }

  // 5. Compute layout. The subtitle has to be resolved first: a data
  // notice can appear with descriptions switched off, and the line needs
  // its space reserved either way.
  const subtitleText = resolveSubtitle(spec, inputSpec, preStatSpec, data);
  // Code is generated from the spec as the user built it: after a stat the
  // aesthetics point at __sum / __count, which is precisely what the code
  // below would compute for them.
  const codeText = spec.showCode
    ? spec.codeTextOverride
      ?? (spec.codeSyntax === 'ggplot2' ? specToR : specToCode)(
        preStatSpec,
        fieldLabelsFor(preStatSpec, spec.fieldLabels ?? {}),
      )
    : undefined;
  const layout = computeLayout(spec, theme, legend.width, externalMargin, !!subtitleText, legend.height);

  // 6. Bind data to aesthetics per layer
  let layerBindings = computeLayerBindings(statData, spec.aes, spec.layers, spec.scales);

  // 7. Apply size scale (returns new arrays, no mutation)
  layerBindings = computeSizeScale(layerBindings, statData, spec.aes.size);

  // 8. Position adjustments (dodge, stack, fill — pure data transforms)
  const positionedBindings: BoundPoint[][] = spec.layers.map((layer, i) => {
    const geom = layer.geom;
    const needsPosition = geom.type === 'bar' || geom.type === 'col' || geom.type === 'histogram';
    if (needsPosition) {
      return computePosition(layerBindings[i], geom);
    }
    return layerBindings[i];
  });

  // 8.5 gghighlight: unhighlighted marks draw first (underneath) and, in
  // row mode, carry a synthetic colour key the wrapped scale maps to grey.
  const finalBindings = applyHighlightToBindings(positionedBindings, spec);

  // 9. Train scales (also computes geom padding internally)
  const scales = trainScales(
    spec, statData, finalBindings,
    layout.innerWidth, layout.innerHeight, theme,
  );

  // 9.5 gghighlight: wrap the colour scale — unhighlighted groups/rows in
  // grey, everything highlighted keeps its trained colour.
  if (spec.highlight) {
    const grey = spec.highlight.color ?? '#BEBEBE';
    scales.colorBase = scales.color;
    if (spec.aes.color && scales.color) {
      const colorField = spec.aes.color;
      const hlGroups = new Set(
        statData.filter(spec.highlight.filter).map(d => String(d[colorField])),
      );
      const orig = scales.color;
      scales.color = Object.assign(
        ((v: string) => (hlGroups.has(String(v)) ? orig(v) : grey)) as any,
        orig,
      );
    } else {
      // Row mode: only unhighlighted points carry a colour (the synthetic
      // key) — highlighted points fall back to the layer's own colour.
      scales.color = Object.assign(
        ((_v: string) => grey) as any,
        d3.scaleOrdinal<string, string>().domain([HIGHLIGHT_UNHL]).range([grey]),
      );
    }
  }

  // 10. Build layers
  const builtLayers: BuiltLayer[] = spec.layers.map((layer, i) => {
    const layerAes = layer.aes ?? layer.geom.aes;
    return {
      geom: layer.geom,
      data: finalBindings[i],
      aes: layerAes ? mergeAes(spec.aes, layerAes) : spec.aes,
    };
  });

  return {
    spec,
    data: statData,
    layers: builtLayers,
    subtitleText,
    codeText,
    scales,
    theme,
    layout,
    legend,
    geomPadPx: scales.geomPad,
  };
}
