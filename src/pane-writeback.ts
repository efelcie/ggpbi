/**
 * Translate an applied code edit into Format Pane properties.
 *
 * The editor and the pane are meant to be two doors into the same room:
 * change the geom in the code, and the pane's dropdown follows — the
 * edit becomes persisted report configuration instead of a session
 * overlay. The visual persists these instances via `persistProperties`;
 * the host then re-invokes update() with the new values, the pane-built
 * spec matches the edit, and the overlay dissolves.
 *
 * The pane cannot hold everything the code can say. Field bindings
 * (`.aes(…)`) are well state, not properties; a seventh layer has no
 * card; `min`/`max` on scales and free-text subtitles have no slice yet.
 * Whatever finds no pane home sets `residual` — the caller keeps the
 * session overlay (and its "(edited)" label) for exactly those parts.
 *
 * Property names and enum values mirror capabilities.json;
 * tests/pane-writeback.test.ts asserts they stay in sync.
 */
import { formatManualValues } from './discrete-scale';
import type { DiscreteScaleConfig } from './types';
import type { PlotSpec } from './types';
import { FUNC, type CodePatch } from './code-parse';
import { parseRowAxes } from './facet-layout';
import { LAYER_COUNT } from './formatting-settings';
import { LABEL_OUTSIDE_VJUST } from './theme';

export interface PersistInstance {
  objectName: string;
  selector: null;
  properties: Record<string, unknown>;
}

export interface WritebackResult {
  instances: PersistInstance[];
  /** True when parts of the patch have no pane home — keep the overlay. */
  residual: boolean;
}

// --- The pane's vocabulary (asserted against capabilities.json) -------------

export const LAYER_TYPES = new Set([
  'auto', 'bar', 'point', 'line', 'area', 'text', 'boxplot', 'histogram',
  'smooth', 'segment', 'pointrange', 'linerange', 'errorbar', 'crossbar', 'blank', 'density', 'violin',
  'hline', 'vline',
]);
export const POSITIONS = new Set(['identity', 'stack', 'dodge', 'dodge2', 'fill', 'jitter', 'nudge']);
export const LINE_STYLES = new Set(['solid', 'dashed', 'dotted', 'dashdot', 'longdash', 'twodash']);
export const SHAPES = new Set([
  'circle', 'square', 'triangle', 'diamond',
  'circleOpen', 'squareOpen', 'triangleOpen', 'diamondOpen',
  'circleFilled', 'squareFilled', 'triangleFilled', 'diamondFilled',
  'plus', 'cross', 'asterisk', 'star',
]);
export const SCALE_TYPES = new Set(['auto', 'linear', 'log', 'sqrt', 'time', 'ordinal', 'category']);
export const LABEL_FORMATS = new Set(['auto', 'thousands', 'compact', 'currency', 'percent']);
export const DATE_FORMATS = new Set(['auto', 'year', 'monthYear', 'monthDay', 'date', 'dateTime']);

const fill = (color: string): unknown => ({ solid: { color } });

/**
 * Geom option → layer-card property. The value mapper returns undefined
 * to reject (→ residual) — an enum value the pane does not know must
 * never be persisted.
 */
const LAYER_OPTION_MAP: Record<string, { prop: string; map: (v: unknown) => unknown }> = {
  alpha: { prop: 'alpha', map: (v) => (typeof v === 'number' ? v : undefined) },
  size: { prop: 'size', map: (v) => (typeof v === 'number' ? v : undefined) },
  color: { prop: 'fill', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  fill: { prop: 'pointFill', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  linetype: { prop: 'lineStyle', map: (v) => (LINE_STYLES.has(v as string) ? v : undefined) },
  position: { prop: 'position', map: (v) => (POSITIONS.has(v as string) ? v : undefined) },
  shape: { prop: 'shape', map: (v) => (SHAPES.has(v as string) ? v : undefined) },
  strokeWidth: { prop: 'strokeWidth', map: (v) => (typeof v === 'number' ? v : undefined) },
  jitterWidth: { prop: 'jitterWidth', map: (v) => (typeof v === 'number' ? v : undefined) },
  jitterHeight: { prop: 'jitterHeight', map: (v) => (typeof v === 'number' ? v : undefined) },
  lineend: { prop: 'lineEnd', map: (v) => (['butt', 'round', 'square'].includes(v as string) ? v : undefined) },
  linejoin: { prop: 'lineJoin', map: (v) => (['round', 'miter', 'bevel'].includes(v as string) ? v : undefined) },
  step: { prop: 'step', map: (v) => (['hv', 'vh', 'mid'].includes(v as string) ? v : undefined) },
  arrowShow: { prop: 'arrowShow', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  arrowEnds: { prop: 'arrowEnds', map: (v) => (['last', 'first', 'both'].includes(v as string) ? v : undefined) },
  arrowType: { prop: 'arrowType', map: (v) => (['open', 'closed'].includes(v as string) ? v : undefined) },
  arrowLength: { prop: 'arrowLength', map: (v) => (typeof v === 'number' ? v : undefined) },
  arrowAngle: { prop: 'arrowAngle', map: (v) => (typeof v === 'number' ? v : undefined) },
  just: { prop: 'just', map: (v) => (typeof v === 'number' ? v : undefined) },
  width: { prop: 'width', map: (v) => (typeof v === 'number' && v > 0 && v <= 1 ? v : undefined) },
  nudgeX: { prop: 'nudgeX', map: (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined) },
  nudgeY: { prop: 'nudgeY', map: (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined) },
  patternAngle: { prop: 'patternAngle', map: (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined) },
  patternSpacing: { prop: 'patternSpacing', map: (v) => (typeof v === 'number' && v >= 2 ? v : undefined) },
  patternDensity: { prop: 'patternDensity', map: (v) => (typeof v === 'number' && v > 0 && v <= 1 ? v : undefined) },
  patternColour: { prop: 'patternColour', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  stackVjust: { prop: 'stackVjust', map: (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined) },
  orientation: { prop: 'orientation', map: (v) => (v === 'x' || v === 'y' ? v : undefined) },
  repel: { prop: 'repel', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  // ggplot2's hjust / vjust numbers as the pane's words; values between
  // (hjust = 0.2) have no pane slice. Above / Below take both their
  // ggplot2 and their Business charts number (LABEL_OUTSIDE_VJUST).
  hjust: { prop: 'hjust', map: (v) => (v === 'inward' || v === 'outside' ? v : v === 0 ? 'left' : v === 0.5 ? 'center' : v === 1 ? 'right' : undefined) },
  vjust: { prop: 'vjust', map: (v) => (v === 'inward' || v === 'outside' ? v : v === 0 ? 'bottom' : v === 0.5 ? 'middle' : v === 1 ? 'top'
    : v === LABEL_OUTSIDE_VJUST.ggplot2.above || v === LABEL_OUTSIDE_VJUST.business.above ? 'above'
      : v === LABEL_OUTSIDE_VJUST.ggplot2.below || v === LABEL_OUTSIDE_VJUST.business.below ? 'below' : undefined) },
  labelTemplate: { prop: 'labelTemplate', map: (v) => (typeof v === 'string' ? v : undefined) },
  legendLabel: { prop: 'legendLabel', map: (v) => (typeof v === 'string' ? v : undefined) },
  endPoint: { prop: 'endPoint', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  endLabel: { prop: 'endLabel', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  endLegend: { prop: 'endLegend', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  endMarksAt: { prop: 'endMarksAt', map: (v) => (v === 'last' || v === 'yearEnds' || v === 'both' ? v : undefined) },
  lastFill: { prop: 'lastFill', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  selectedFill: { prop: 'selectedFill', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
};

/** Theme option → theme-card property. */
const THEME_OPTION_MAP: Record<string, { prop: string; map: (v: unknown) => unknown }> = {
  panelFill: { prop: 'panelFill', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  gridColor: { prop: 'gridlineColor', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  ink: { prop: 'ink', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  paper: { prop: 'paper', map: (v) => (typeof v === 'string' ? fill(v) : undefined) },
  baseSize: { prop: 'baseSize', map: (v) => (typeof v === 'number' ? v : undefined) },
  endRoom: { prop: 'endRoom', map: (v) => (typeof v === 'number' ? v : undefined) },
  gridX: { prop: 'gridX', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  gridY: { prop: 'gridY', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  gridMinor: { prop: 'gridMinor', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  ticks: { prop: 'ticks', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  axisLineX: { prop: 'axisLineX', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  axisLineY: { prop: 'axisLineY', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  axisTextSize: { prop: 'axisTextSize', map: (v) => (typeof v === 'number' ? v : undefined) },
  axisTextPadding: { prop: 'axisTextPadding', map: (v) => (typeof v === 'number' ? v : undefined) },
  axisGroupLines: { prop: 'axisGroupLines', map: (v) => (typeof v === 'boolean' ? v : undefined) },
  fontFamily: { prop: 'fontFamily', map: (v) => (typeof v === 'string' ? v : undefined) },
};

/** Axis display units the pane offers. */
export const LABEL_UNITS = new Set(['none', 'thousands', 'millions', 'billions']);
/** Unit naming styles the pane offers. */
export const UNIT_SUFFIXES = new Set(['short', 'shortSpace', 'locale']);
export const EXPANDS = new Set(['auto', 'halfStep', 'none']);

/** Theme keys the host supplies — present in the code, but never edits. */
const THEME_HOST_KEYS = new Set(['colorPalette', 'isHighContrast']);

// ---------------------------------------------------------------------------

/**
 * Compute the pane's share of an applied patch.
 *
 * `live` is the pane-built spec of the same update — the baseline against
 * which "did the edit change this?" is decided for the parts (like aes)
 * that only the wells can change. `merged` is the spec after
 * `applyCodeEdit`, whose aes already carries internal field names.
 */
export function computePaneWriteback(
  patch: CodePatch,
  live: PlotSpec,
  merged: PlotSpec,
  /**
   * The pane's default values per object → property, from a pristine
   * formatting model. With them, a DELETED line writes its property
   * back to the default — the pane follows deletions like edits, and
   * closing the overlay can never snap the chart back.
   */
  paneDefaults: Record<string, Record<string, unknown>> = {},
): WritebackResult {
  const instances: PersistInstance[] = [];
  let residual = false;

  const add = (objectName: string, properties: Record<string, unknown>): void => {
    if (Object.keys(properties).length === 0) return;
    instances.push({ objectName, selector: null, properties });
  };

  /** A pane default in persistable form (hex colors become fills). */
  const defaultFor = (objectName: string, prop: string): unknown => {
    const value = paneDefaults[objectName]?.[prop];
    if (value === undefined) return undefined;
    return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value) ? fill(value) : value;
  };

  /**
   * The live spec carried a value the edit no longer expresses: revert
   * the pane property to its default, or flag residual if the default
   * is unknown.
   */
  const revert = (
    properties: Record<string, unknown>,
    objectName: string,
    prop: string,
  ): void => {
    const fallback = defaultFor(objectName, prop);
    if (fallback === undefined) residual = true;
    else properties[prop] = fallback;
  };

  // --- aes: wells, not properties — any change is overlay-only ---
  if (patch.aes) {
    const a = merged.aes as unknown as Record<string, unknown>;
    const b = live.aes as unknown as Record<string, unknown>;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[key] !== b[key]) { residual = true; break; }
    }
  }

  // --- layers: one card each, up to LAYER_COUNT ---
  const cardLayers = patch.layers.slice(0, LAYER_COUNT);
  if (patch.layers.length > LAYER_COUNT) residual = true;
  cardLayers.forEach((layer, i) => {
    const properties: Record<string, unknown> = { enabled: true };
    // The pane spells col as bar; the visual resolves bar back to col
    // when a y is mapped.
    const paneType = layer.type === 'col' ? 'bar' : layer.type;
    // A reference line at a fixed position lives in the Reference Lines
    // card, not a layer. One drawn from a field (aes(xintercept =)) is a
    // layer: Vertical line at its X field, Horizontal line at its Y field
    // — the field itself is well state, so only an unchanged one persists.
    const refLine = paneType === 'hline' || paneType === 'vline';
    const interceptKey = paneType === 'vline' ? 'xintercept' : 'yintercept';
    const mergedAes = refLine ? (merged.layers[i]?.aes ?? merged.layers[i]?.geom.aes) : undefined;
    const liveLayer = live.layers[i];
    const liveAes = liveLayer?.geom.type === paneType ? (liveLayer.aes ?? liveLayer.geom.aes) : undefined;
    if (refLine && (layer.opts[interceptKey] !== undefined || !mergedAes?.[interceptKey])) {
      residual = true;
      return;
    }
    if (LAYER_TYPES.has(paneType)) properties.type = paneType;
    else {
      residual = true;
      return;
    }
    if (refLine && mergedAes?.[interceptKey] !== liveAes?.[interceptKey]) residual = true;
    for (const [key, value] of Object.entries(layer.opts)) {
      if (refLine && key === 'aes') continue; // the field, judged above
      if (value === FUNC || typeof value === 'function') continue; // live-owned
      const entry = LAYER_OPTION_MAP[key];
      const mapped = entry?.map(value);
      if (entry && mapped !== undefined) properties[entry.prop] = mapped;
      else residual = true; // geom-card options (bins, method, …) for now
    }
    // Options the live layer had and the edit deleted revert to default.
    const liveGeom = live.layers[i]?.geom as unknown as Record<string, unknown> | undefined;
    if (liveGeom) {
      for (const [key, entry] of Object.entries(LAYER_OPTION_MAP)) {
        if (liveGeom[key] === undefined || typeof liveGeom[key] === 'function') continue;
        if (key in layer.opts) continue;
        revert(properties, `layer${i + 1}`, entry.prop);
      }
    }
    add(`layer${i + 1}`, properties);
  });
  // Layers the edit removed: switch their cards off.
  const liveCardLayers = Math.min(live.layers.length, LAYER_COUNT);
  for (let i = cardLayers.length; i < liveCardLayers; i++) {
    add(`layer${i + 1}`, { enabled: false });
  }

  // --- scales ---
  const SCALE_PROP: Record<string, string> = {
    type: 'type', labels: 'labelFormat', dateLabels: 'dateFormat',
    labelUnit: 'labelUnit', unitSuffix: 'unitSuffix', labelColor: 'labelColor', dateBreaks: 'dateBreaks', position: 'position',
    showLabels: 'showLabels', expand: 'expand', reverse: 'reverse',
    dateLabelPosition: 'dateLabelPosition', labelDecimals: 'labelDecimals',
    min: 'min', max: 'max',
  };
  const scalePatch = (axis: 'x' | 'y', objectName: string): void => {
    const cfg = patch.scales?.[axis];
    const properties: Record<string, unknown> = {};
    const entries: Record<string, unknown> =
      cfg === undefined ? {}
        : typeof cfg === 'string' ? { type: cfg } : (cfg as Record<string, unknown>);
    for (const [key, value] of Object.entries(entries)) {
      if (key === 'type' && SCALE_TYPES.has(value as string)) properties.type = value;
      else if (key === 'labels' && LABEL_FORMATS.has(value as string)) properties.labelFormat = value;
      else if (key === 'dateLabels' && DATE_FORMATS.has(value as string)) properties.dateFormat = value;
      else if (key === 'labelUnit' && LABEL_UNITS.has(value as string)) properties.labelUnit = value;
      else if (key === 'unitSuffix' && UNIT_SUFFIXES.has(value as string)) properties.unitSuffix = value;
      else if (key === 'labelColor' && typeof value === 'string') properties.labelColor = fill(value);
      else if (key === 'dateBreaks' && typeof value === 'string') properties.dateBreaks = value;
      else if (key === 'labelDecimals' && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 3) properties.labelDecimals = String(value);
      else if (key === 'dateLabelPosition' && axis === 'x' && (value === 'break' || value === 'period' || value === 'periodMonths')) properties.dateLabelPosition = value;
      else if (key === 'position' && axis === 'y' && (value === 'left' || value === 'right')) properties.position = value;
      else if (key === 'position' && axis === 'x' && (value === 'bottom' || value === 'top')) properties.position = value;
      else if (key === 'showLabels' && typeof value === 'boolean') properties.showLabels = value;
      else if (key === 'reverse' && typeof value === 'boolean') properties.reverse = value;
      else if (key === 'expand' && axis === 'x' && EXPANDS.has(value as string)) properties.expand = value;
      // Numeric limits; a Date limit (time axis) has no pane home.
      else if ((key === 'min' || key === 'max') && typeof value === 'number' && Number.isFinite(value)) properties[key] = String(value);
      else residual = true; // breaks, Date limits … have no pane slice yet
    }
    // Live scale settings the edit deleted (or the whole call) revert.
    const liveCfg = live.scales?.[axis];
    const liveEntries: Record<string, unknown> =
      liveCfg === undefined ? {}
        : typeof liveCfg === 'string' ? { type: liveCfg } : (liveCfg as Record<string, unknown>);
    for (const [key, prop] of Object.entries(SCALE_PROP)) {
      if (liveEntries[key] === undefined || key in entries) continue;
      // Empty text is the default of date breaks (automatic spacing) and
      // of Min / Max (automatic limits).
      if (prop === 'dateBreaks' || prop === 'min' || prop === 'max') properties[prop] = '';
      else revert(properties, objectName, prop);
    }
    add(objectName, properties);
  };
  scalePatch('x', 'scaleX');
  scalePatch('y', 'scaleY');
  // Discrete colour scales: manual values as the card's text.
  for (const [key, objectName] of [['color', 'scaleColor'], ['fill', 'scaleFill'], ['pattern', 'scalePattern']] as const) {
    const cfg = patch.scales?.[key];
    const liveCfg = live.scales?.[key];
    if (cfg !== undefined && typeof cfg === 'object') {
      const { values, ...rest } = cfg as DiscreteScaleConfig;
      if (Object.keys(rest).length > 0) residual = true;
      add(objectName, { values: formatManualValues(values) });
    } else if (cfg !== undefined) {
      residual = true;
    } else if (liveCfg && typeof liveCfg === 'object' && liveCfg.values) {
      // The edit deleted the manual scale: back to the palette.
      add(objectName, { values: '' });
    }
  }
  if (patch.scales) {
    for (const key of Object.keys(patch.scales)) {
      if (key !== 'x' && key !== 'y' && key !== 'color' && key !== 'fill' && key !== 'pattern') residual = true;
    }
  }

  // --- facet: the field is a well; the layout options are properties ---
  {
    const FACET_PROP: Record<string, string> = {
      ncol: 'columns', freeX: 'freeX', freeY: 'freeY', heights: 'heights', widths: 'widths', strips: 'strips', rowAxes: 'rowAxes',
    };
    const properties: Record<string, unknown> = {};
    if (patch.facet) {
      for (const [key, value] of Object.entries(patch.facet)) {
        if (key === 'ncol' && typeof value === 'number') properties.columns = value;
        else if (key === 'freeX' && typeof value === 'boolean') properties.freeX = value;
        else if (key === 'freeY' && typeof value === 'boolean') properties.freeY = value;
        else if ((key === 'heights' || key === 'widths') && Array.isArray(value)
          && value.length > 0 && value.every(h => typeof h === 'number' && h > 0)) {
          // The pane holds row heights and column widths as text: [4, 1] → "4,1".
          properties[key] = value.join(',');
        } else if (key === 'strips' && typeof value === 'boolean') properties.strips = value;
        else if (key === 'rowAxes' && Array.isArray(value) && value.length > 0
          && value.every(e => parseRowAxes(e) !== undefined)) {
          properties.rowAxes = value.join(',');
        } else if (key === 'wrap' || key === 'row' || key === 'col') {
          const liveFacet = live.facet as Record<string, unknown> | undefined;
          if (liveFacet?.[key] !== value) residual = true; // rebinding is well work
        } else residual = true;
      }
    } else if (live.facet) {
      // Deleting .facet(…) unfacets — but the bound field sits in a well
      // the visual cannot clear.
      residual = true;
    }
    // Layout options the edit deleted revert to their defaults.
    const liveFacet = (live.facet ?? {}) as Record<string, unknown>;
    for (const [key, prop] of Object.entries(FACET_PROP)) {
      if (liveFacet[key] === undefined) continue;
      if (patch.facet && key in patch.facet) continue;
      // Empty text is the default of the text options (equal rows and
      // columns, outer axes).
      if (prop === 'heights' || prop === 'widths' || prop === 'rowAxes') properties[prop] = '';
      else if (prop === 'strips') properties.strips = true;
      else revert(properties, 'facet', prop);
    }
    add('facet', properties);
  }

  // --- theme ---
  {
    const properties: Record<string, unknown> = {};
    if (patch.theme && patch.theme !== FUNC) {
      for (const [key, value] of Object.entries(patch.theme)) {
        if (THEME_HOST_KEYS.has(key)) continue;
        const entry = THEME_OPTION_MAP[key];
        const mapped = entry?.map(value);
        if (entry && mapped !== undefined) properties[entry.prop] = mapped;
        else residual = true; // preset spreads (dark/minimal internals) etc.
      }
    }
    // Theme values the edit deleted (or the whole call) revert.
    if (patch.theme !== FUNC) {
      const liveTheme = (live.theme ?? {}) as Record<string, unknown>;
      const patchTheme = (patch.theme ?? {}) as Record<string, unknown>;
      for (const [key, entry] of Object.entries(THEME_OPTION_MAP)) {
        if (liveTheme[key] === undefined || key in patchTheme) continue;
        revert(properties, 'theme', entry.prop);
      }
    }
    add('theme', properties);
  }

  // --- highlight ---
  if (patch.highlight && patch.highlight !== FUNC) {
    const values = (patch.highlight as { values?: unknown }).values;
    if (Array.isArray(values) && values.every(v => typeof v === 'string' || typeof v === 'number')) {
      add('highlight', { enabled: true, values: values.map(String).join(', ') });
    } else {
      residual = true;
    }
  } else if (patch.highlight === undefined && live.highlight) {
    add('highlight', { enabled: false });
  }

  // --- title: free text in the theme card; removing it clears the card ---
  if ((patch.title ?? '') !== (live.title ?? '')) {
    add('theme', { title: patch.title ?? '' });
  }

  // --- caption: free text in the theme card, like the title ---
  if ((patch.caption ?? '') !== (live.caption ?? '')) {
    add('theme', { caption: patch.caption ?? '' });
  }

  // --- subtitle: the pane knows auto/always/off, not free text ---
  if (patch.subtitle !== undefined) {
    if (patch.subtitle === 'auto' || patch.subtitle === 'always') {
      add('theme', { subtitle: patch.subtitle });
    } else {
      residual = true;
    }
  } else if (typeof live.subtitle === 'string' && live.subtitle !== 'auto' && live.subtitle !== 'always') {
    // A deleted explicit subtitle had come from an earlier overlay — the
    // pane cannot have held it.
    residual = true;
  }

  // --- legend: show, position, inside corner and anchor, key layout ---
  {
    const before = legendCard(live);
    const after = legendCard(merged);
    const properties: Record<string, unknown> = {};
    for (const key of Object.keys(after) as Array<keyof typeof after>) {
      if (after[key] !== before[key]) properties[key] = after[key];
    }
    // A justification the corner dropdown cannot hold ([0.2, 0.8]).
    if (merged.legendPosition === 'inside' && Array.isArray(merged.legendJustification)
      && !CORNER_OF_JUSTIFICATION[merged.legendJustification.join(',')]) residual = true;
    add('legend', properties);
  }

  // --- format: locale is the host's; currency has a slice ---
  if (patch.format) {
    const properties: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch.format)) {
      if (key === 'currency' && typeof value === 'string') properties.currency = value;
      else if (key === 'locale') continue; // host-owned, informational
      else residual = true;
    }
    add('theme', properties);
  }

  return { instances, residual };
}

/** ggplot2 justification words / pairs → the Legend card's corner values. */
const CORNER_OF_JUSTIFICATION: Record<string, string> = {
  'top right': 'topRight', 'right top': 'topRight', '1,1': 'topRight',
  'top left': 'topLeft', 'left top': 'topLeft', '0,1': 'topLeft',
  'bottom right': 'bottomRight', 'right bottom': 'bottomRight', '1,0': 'bottomRight',
  'bottom left': 'bottomLeft', 'left bottom': 'bottomLeft', '0,0': 'bottomLeft',
  top: 'top', '0.5,1': 'top', bottom: 'bottom', '0.5,0': 'bottom',
  left: 'left', '0,0.5': 'left', right: 'right', '1,0.5': 'right',
  center: 'center', centre: 'center', '0.5,0.5': 'center',
};

/** The Legend card's view of a spec's legend settings. */
function legendCard(spec: PlotSpec): {
  show: boolean; position: string; justification: string; positionInside: string;
  nrow: number; ncol: number; byrow: boolean; reverse: boolean; endNamesAlways: boolean;
} {
  const j = spec.legendJustification;
  const key = Array.isArray(j) ? j.join(',') : String(j ?? 'top right').toLowerCase().trim();
  return {
    show: spec.showLegend !== false,
    position: spec.legendPosition ?? 'right',
    justification: CORNER_OF_JUSTIFICATION[key] ?? 'topRight',
    positionInside: spec.legendPositionInside ? spec.legendPositionInside.join(', ') : '',
    // guide_legend(nrow, ncol): 0 = automatic, as the card shows it.
    nrow: spec.legendNrow ?? 0,
    ncol: spec.legendNcol ?? 0,
    byrow: spec.legendByrow === true,
    reverse: spec.legendReverse === true,
    endNamesAlways: spec.endLegendMode === 'always',
  };
}
