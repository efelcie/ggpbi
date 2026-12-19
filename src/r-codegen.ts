/**
 * Turn a PlotSpec into the ggplot2 (R) code that would produce it.
 *
 * The second dialect of the code view: where `specToCode` speaks the
 * fluent ggpbi chain, this speaks ggplot2 — the language the grammar was
 * learned from. The same two honesty rules apply: field names are the
 * ones in the wells, and only non-defaults are emitted.
 *
 * It is a dialect, not an R interpreter: the code shown is real ggplot2
 * wherever a true equivalent exists (`scale_y_log10()`,
 * `facet_wrap(~ cyl, ncol = 3)`, `theme_minimal()`), and carries
 * ggpbi-flavoured arguments where ggplot2 has no direct slice
 * (`labels = "compact"`). r-parse.ts reads exactly this dialect back.
 */
import { legendSettingsOf } from './legend';
import { inferScaleType } from './scales';
import type { PlotSpec, GeomConfig, AesMapping, AxisScaleConfig, ScaleType } from './types';
import type { CodeFieldLabels, CodeToken, TokenKind } from './codegen';
import { interceptAesOf } from './codegen';

/** ggpbi aesthetic → ggplot2 aes() argument name. */
const AES_TO_R: Array<[keyof AesMapping, string]> = [
  ['x', 'x'], ['y', 'y'], ['color', 'colour'], ['fill', 'fill'], ['pattern', 'pattern'],
  ['size', 'size'], ['shape', 'shape'], ['alpha', 'alpha'], ['group', 'group'],
  ['label', 'label'], ['xend', 'xend'], ['yend', 'yend'],
  ['xmin', 'xmin'], ['xmax', 'xmax'], ['ymin', 'ymin'], ['ymax', 'ymax'],
];

/** ggpbi geom type → ggplot2 geom function. */
export const GEOM_TO_R: Record<string, string> = {
  point: 'geom_point', line: 'geom_line', bar: 'geom_bar', col: 'geom_col',
  area: 'geom_area', text: 'geom_text', boxplot: 'geom_boxplot',
  histogram: 'geom_histogram', smooth: 'geom_smooth', density: 'geom_density',
  violin: 'geom_violin', hline: 'geom_hline', vline: 'geom_vline',
  abline: 'geom_abline', segment: 'geom_segment', pointrange: 'geom_pointrange',
  linerange: 'geom_linerange', errorbar: 'geom_errorbar', crossbar: 'geom_crossbar',
  blank: 'geom_blank',
};

/** Geom option name → ggplot2 argument name (only where they differ). */
const OPT_TO_R: Record<string, string> = {
  color: 'colour',
  lineend: 'lineend',
  linejoin: 'linejoin',
  // ggpattern's pattern_* arguments. Units differ: ggpbi's spacing is px,
  // ggpattern's a fraction of the panel — the values are written as they are.
  patternAngle: 'pattern_angle',
  patternSpacing: 'pattern_spacing',
  patternDensity: 'pattern_density',
  patternColour: 'pattern_colour',
};

/**
 * ggpbi geom type → ggpattern geom function: the geoms that draw
 * aes(pattern). A layer is written with its `_pattern` twin when the plot
 * maps a pattern or the layer sets a pattern parameter — plain
 * geom_col() ignores aes(pattern = …).
 */
export const GEOM_TO_R_PATTERN: Record<string, string> = {
  bar: 'geom_bar_pattern', col: 'geom_col_pattern', crossbar: 'geom_crossbar_pattern',
};

/** The R function for one layer: its ggpattern twin when it draws a pattern. */
function geomFunction(geom: GeomConfig, aes: AesMapping): string | undefined {
  const pattern = GEOM_TO_R_PATTERN[geom.type];
  if (pattern && (aes.pattern || Object.keys(geom).some(k => k.startsWith('pattern')))) return pattern;
  return GEOM_TO_R[geom.type];
}

/** Options that never appear in R code — internals or host-owned. */
const SKIP_OPT = new Set(['type', 'aes', 'stat', 'applyHighlight', 'naRm']);

const GEOM_DEFAULTS: Record<string, unknown> = {
  position: 'identity', alpha: 1, repel: false, orientation: 'x',
  linetype: 'solid', shape: 'circle', notch: false, varwidth: false, se: true,
};

/** A bare R name, backtick-quoted when it needs to be. */
const rName = (name: string): string =>
  /^[a-zA-Z.][\w.]*$/.test(name) ? name : `\`${name.replace(/`/g, '')}\``;

const rString = (s: string): string => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;

function rValue(value: unknown): string {
  if (typeof value === 'string') return rString(value);
  if (typeof value === 'number') return String(Math.round(value * 1000) / 1000);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return `as.Date(${rString(value.toISOString().slice(0, 10))})`;
  if (Array.isArray(value)) return `c(${value.map(rValue).join(', ')})`;
  return String(value);
}

function fieldName(aes: AesMapping, key: keyof AesMapping, labels: CodeFieldLabels): string | undefined {
  const bound = aes[key];
  if (typeof bound !== 'string' || !bound || bound.startsWith('__')) return undefined;
  return (labels as Record<string, string | undefined>)[key] ?? bound;
}

function geomArgs(geom: GeomConfig, layerLegend = false, intercept?: { key: string; label: string }): string {
  const parts: string[] = [];
  // A legend label is a constant mapped to colour, aes(colour = "Plan");
  // its colour then lives in scale_colour_manual(), not on the layer.
  const label = layerLegend ? geom.legendLabel?.trim() : undefined;
  // geom_vline(aes(xintercept = field)): the line's position is a field.
  const aesParts = [
    ...(intercept ? [`${intercept.key} = ${rName(intercept.label)}`] : []),
    ...(label ? [`colour = ${rString(label)}`] : []),
  ];
  if (aesParts.length > 0) parts.push(`aes(${aesParts.join(', ')})`);
  for (const [key, value] of Object.entries(geom as unknown as Record<string, unknown>)) {
    if (SKIP_OPT.has(key)) continue;
    // With a Color field the label makes no legend; it rides along as a
    // ggpbi argument so an edit in this view keeps it.
    if (key === 'legendLabel' && label) continue;
    if (label && key === 'color') continue;
    // position_nudge(x =, y =) carries the nudge distances; ggplot2 has
    // no separate nudgeX / nudgeY arguments on a geom.
    if (key === 'nudgeX' || key === 'nudgeY' || key === 'stackVjust') continue;
    if (key === 'position' && value === 'nudge') {
      const xy = [
        geom.nudgeX ? `x = ${rValue(geom.nudgeX)}` : '',
        geom.nudgeY ? `y = ${rValue(geom.nudgeY)}` : '',
      ].filter(Boolean).join(', ');
      parts.push(`position = position_nudge(${xy})`);
      continue;
    }
    // position_stack(vjust =) / position_fill(vjust =): a label's place
    // in its segment is a parameter of the position, not of the geom.
    // Stacked text moved after stacking (series names beside the last
    // column) has no ggplot2 spelling; ggpp's position_stacknudge() is it.
    if (key === 'position' && (value === 'stack' || value === 'fill') && geom.type === 'text'
      && (geom.nudgeX || geom.nudgeY)) {
      const args = [
        geom.stackVjust !== undefined ? `vjust = ${rValue(geom.stackVjust)}` : '',
        geom.nudgeX ? `x = ${rValue(geom.nudgeX)}` : '',
        geom.nudgeY ? `y = ${rValue(geom.nudgeY)}` : '',
      ].filter(Boolean).join(', ');
      parts.push(`position = ggpp::position_${value}nudge(${args})`);
      continue;
    }
    if (key === 'position' && (value === 'stack' || value === 'fill') && geom.stackVjust !== undefined) {
      parts.push(`position = position_${value}(vjust = ${rValue(geom.stackVjust)})`);
      continue;
    }
    // Text has no width of its own: a dodged label layer spells the width
    // of the bars it labels in position_dodge(width =), as ggplot2 needs.
    if (geom.type === 'text' && (value === 'dodge' || value === 'dodge2') && key === 'position') {
      parts.push(`position = position_${value}(width = ${rValue(geom.width ?? 0.9)})`);
      continue;
    }
    if (geom.type === 'text' && key === 'width') continue;
    // geom_step(direction =): "hv" is ggplot2's default and goes unsaid.
    if (key === 'step') {
      if (value && value !== 'hv') parts.push(`direction = ${rValue(value)}`);
      continue;
    }
    if (value === undefined || value === null || value === '') continue;
    if (key in GEOM_DEFAULTS && GEOM_DEFAULTS[key] === value) continue;
    if (typeof value === 'function') continue;
    parts.push(`${OPT_TO_R[key] ?? key} = ${rValue(value)}`);
  }
  return parts.join(', ');
}

/** Scale options whose R spelling differs from the spec key. */
export const R_SCALE_ARG: Record<string, string> = {
  dateBreaks: 'date_breaks',
  dateLabelPosition: 'date_label_position',
  labelDecimals: 'label_decimals',
  labelUnit: 'label_unit',
  unitSuffix: 'unit_suffix',
  labelColor: 'label_colour',
};

/**
 * Is the axis discrete by its data (text values)? Then ggplot2 spells its
 * scale `scale_x_discrete()`; without data the continuous spelling stays.
 */
function discreteAxis(spec: PlotSpec, axis: 'x' | 'y'): boolean {
  const field = spec.aes[axis];
  const data = spec.data;
  if (!field || !data || data.length === 0) return false;
  return inferScaleType(data, field) === 'ordinal';
}

function scaleLine(axis: 'x' | 'y', cfg: ScaleType | AxisScaleConfig | undefined, discrete = false): string | undefined {
  if (!cfg) return undefined;
  const conf: AxisScaleConfig = typeof cfg === 'string' ? { type: cfg } : cfg;
  const args: string[] = [];
  const type = conf.type && (conf.type as string) !== 'auto' ? conf.type : undefined;
  if (type === 'log') {
    // Real ggplot2 — extra arguments ride along.
    for (const [key, value] of Object.entries(conf)) {
      if (key === 'type' || value === undefined || value === null || value === '') continue;
      if (typeof value === 'function') continue;
      if (key === 'min' || key === 'max') continue; // handled via limits below
      args.push(`${key} = ${rValue(value)}`);
    }
    const limits = limitsArg(conf);
    if (limits) args.push(limits);
    return `scale_${axis}_log10(${args.join(', ')})`;
  }
  for (const [key, value] of Object.entries(conf)) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'function') continue;
    if (key === 'type') { if (type) args.push(`trans = ${rString(type)}`); continue; }
    if (key === 'labels') { args.push(`labels = ${rString(String(value))}`); continue; }
    if (key === 'showLabels') {
      // ggplot2 spells hidden tick labels labels = NULL; a label format
      // (which end labels still follow) keeps its own labels = and the
      // switch rides along as a ggpbi extension.
      if (value === false) args.push(conf.labels ? 'show_labels = FALSE' : 'labels = NULL');
      continue;
    }
    if (key === 'expand') {
      if (value === 'none') args.push('expand = c(0, 0)');
      else if (value !== 'auto') args.push(`expand = ${rString(String(value))}`);
      continue;
    }
    if (key === 'dateLabels') { args.push(`date_labels = ${rString(String(value))}`); continue; }
    if (key === 'min' || key === 'max') continue;
    // ggplot2 reverses a discrete scale's levels with limits = rev.
    if (key === 'reverse') { if (value === true) args.push('limits = rev'); continue; }
    // ggplot2's own names where it has them (date_breaks, position);
    // ggpbi extensions in the same snake_case.
    const rKey = R_SCALE_ARG[key] ?? key;
    args.push(`${rKey} = ${rValue(value)}`);
  }
  const limits = discrete ? undefined : limitsArg(conf);
  if (limits) args.push(limits);
  if (args.length === 0) return undefined;
  return `scale_${axis}_${discrete ? 'discrete' : 'continuous'}(${args.join(', ')})`;
}

/**
 * The colours of labelled layers as ggplot2 writes them:
 * `scale_colour_manual(values = c(Actual = "#416B84", Plan = "#5B8DB8"))`.
 * ggplot2 sorts constant levels alphabetically; ggpbi keeps layer order,
 * so `breaks =` spells it out when the two differ.
 */
function layerLegendValues(spec: PlotSpec): string | undefined {
  const values: Record<string, string> = {};
  for (const layer of spec.layers) {
    const label = layer.geom.legendLabel?.trim();
    if (!label || label in values || !layer.geom.color) continue;
    values[label] = layer.geom.color;
  }
  const labels = Object.keys(values);
  if (labels.length === 0) return undefined;
  const sorted = [...labels].sort((a, b) => a.localeCompare(b));
  const breaks = labels.some((l, i) => l !== sorted[i])
    ? `, breaks = c(${labels.map(rString).join(', ')})`
    : '';
  return `scale_colour_manual(values = ${manualValuesR(values)}${breaks})`;
}

/** `c(pos = "#2E7D32", neg = "#C62828")` or `c("#2E7D32", "#C62828")`. */
function manualValuesR(values: Record<string, string> | string[]): string {
  if (Array.isArray(values)) return `c(${values.map(rString).join(', ')})`;
  return `c(${Object.entries(values).map(([k, v]) => `${rArgName(k)} = ${rString(v)}`).join(', ')})`;
}

/** R's reserved words: never a bare name (`c(TRUE = …)` does not parse). */
const R_RESERVED = new Set([
  'if', 'else', 'repeat', 'while', 'function', 'for', 'next', 'break', 'in',
  'TRUE', 'FALSE', 'NULL', 'Inf', 'NaN', 'NA', 'NA_integer_', 'NA_real_', 'NA_character_',
]);

/** A name on the left of `=` inside c(): bare when R allows it, quoted otherwise. */
const rArgName = (name: string): string =>
  /^([a-zA-Z]|\.(?!\d))[\w.]*$/.test(name) && !R_RESERVED.has(name) ? name : rString(name);

function limitsArg(conf: AxisScaleConfig): string | undefined {
  const { min, max } = conf as { min?: unknown; max?: unknown };
  if (min === undefined && max === undefined) return undefined;
  const lo = min === undefined ? 'NA' : rValue(min);
  const hi = max === undefined ? 'NA' : rValue(max);
  return `limits = c(${lo}, ${hi})`;
}

/**
 * Generate ggplot2 code for a spec — the R sibling of `specToCode`.
 */
export function specToR(spec: PlotSpec, labels: CodeFieldLabels = {}): string {
  const aesParts: string[] = [];
  for (const [key, rArg] of AES_TO_R) {
    const name = fieldName(spec.aes, key, labels);
    if (name) aesParts.push(`${rArg} = ${rName(name)}`);
  }

  const lines: string[] = [`ggplot(data, aes(${aesParts.join(', ')}))`];

  // Layer labels make the legend only without a Color or Fill field.
  const layerLegend = !spec.aes.color && !spec.aes.fill;
  for (const layer of spec.layers) {
    // A line drawn as steps is ggplot2's geom_step(direction =).
    const fn = layer.geom.type === 'line' && layer.geom.step ? 'geom_step' : geomFunction(layer.geom, spec.aes);
    if (!fn) continue;
    lines.push(`  ${fn}(${geomArgs(layer.geom, layerLegend, interceptAesOf(layer, spec.dataFieldNames))})`);
  }

  for (const axis of ['x', 'y'] as const) {
    const line = scaleLine(axis, spec.scales?.[axis], discreteAxis(spec, axis));
    if (line) lines.push(`  ${line}`);
  }
  // scale_colour_manual() / scale_fill_manual(values = c(pos = "#…")),
  // and ggpattern's scale_pattern_manual(values = c(FC = "stripe")).
  const layerColours = layerLegend ? layerLegendValues(spec) : undefined;
  for (const [key, rName] of [['color', 'colour'], ['fill', 'fill'], ['pattern', 'pattern']] as const) {
    if (key === 'color' && layerColours) {
      lines.push(`  ${layerColours}`);
      continue;
    }
    const cfg = spec.scales?.[key];
    if (!cfg || typeof cfg !== 'object' || !cfg.values) continue;
    lines.push(`  scale_${rName}_manual(values = ${manualValuesR(cfg.values)})`);
  }

  if (spec.facet) {
    const { wrap, row, col, ncol, nrow, freeX, freeY, heights, widths, strips, rowAxes } = spec.facet;
    const scalesArg =
      freeX && freeY ? ', scales = "free"'
        : freeX ? ', scales = "free_x"'
          : freeY ? ', scales = "free_y"' : '';
    // ggpbi extensions to the facet call: strip = FALSE (ggplot2 spells it
    // theme(strip.text = element_blank())) and row_axes, which ggplot2
    // has no counterpart for.
    const extArgs = (strips === false ? ', strip = FALSE' : '')
      + (rowAxes && rowAxes.length > 0 ? `, row_axes = ${rValue(rowAxes)}` : '');
    if (wrap) {
      const extra = ncol ? `, ncol = ${ncol}` : nrow ? `, nrow = ${nrow}` : '';
      lines.push(`  facet_wrap(~ ${rName(wrap)}${extra}${scalesArg}${extArgs})`);
    } else if (row || col) {
      lines.push(`  facet_grid(${row ? rName(row) : '.'} ~ ${col ? rName(col) : '.'}${scalesArg}${extArgs})`);
    }
    // Relative row heights and column widths: ggplot2 itself has no
    // fixed-ratio panel sizes; ggh4x's force_panelsizes is the closest
    // equivalent, both in one call.
    const sizes = [
      heights && heights.length > 0 ? `rows = c(${heights.join(', ')})` : '',
      widths && widths.length > 0 ? `cols = c(${widths.join(', ')})` : '',
    ].filter(Boolean);
    if (sizes.length > 0 && (wrap || row || col)) {
      lines.push(`  ggh4x::force_panelsizes(${sizes.join(', ')})`);
    }
  }

  if (spec.highlight) {
    const values = (spec.highlight as { values?: unknown[] }).values;
    lines.push(Array.isArray(values)
      ? `  gghighlight(${rValue(values)})`
      : '  gghighlight() # filter from the live chart');
  }

  if (spec.theme && Object.keys(spec.theme).length > 0) {
    const entries = Object.entries(spec.theme as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== '' && typeof v !== 'function');
    const host = entries.filter(([k]) => k === 'colorPalette' || k === 'isHighContrast');
    const own = entries.filter(([k]) => k !== 'colorPalette' && k !== 'isHighContrast');
    if (host.length > 0) {
      // Host-owned values on their own lines — shown whole, greyed in the
      // editor, not yours to change.
      const inner = [...host, ...own].map(([k, v]) => `    ${k} = ${rValue(v)}`);
      lines.push(`  theme_ggpbi(\n${inner.join(',\n')}\n  )`);
    } else if (own.length > 0) {
      lines.push(`  theme_ggpbi(${own.map(([k, v]) => `${k} = ${rValue(v)}`).join(', ')})`);
    }
  }

  // Legend placement: ggplot2's own theme() settings.
  const legendSettings = legendSettingsOf(spec);
  if (legendSettings === false) {
    lines.push('  theme(legend.position = "none")');
  } else if (legendSettings) {
    if (legendSettings.position) {
      const args = [`legend.position = ${rString(legendSettings.position)}`];
      if (legendSettings.positionInside) args.push(`legend.position.inside = ${rValue(legendSettings.positionInside)}`);
      if (legendSettings.justification !== undefined) {
        args.push(`legend.justification = ${rValue(legendSettings.justification)}`);
      }
      lines.push(`  theme(${args.join(', ')})`);
    }
    // The key layout: guides(colour = guide_legend(nrow = 2, reverse = TRUE)).
    const guide: string[] = [];
    if (legendSettings.nrow) guide.push(`nrow = ${legendSettings.nrow}`);
    if (legendSettings.ncol) guide.push(`ncol = ${legendSettings.ncol}`);
    if (legendSettings.byrow) guide.push('byrow = TRUE');
    if (legendSettings.reverse) guide.push('reverse = TRUE');
    if (guide.length > 0) {
      // Every guide the plot has: colour (a Color field or layer labels)
      // and a fill guide of its own.
      const { color, fill } = spec.aes;
      const aesNames = [
        ...(color || !fill ? ['colour'] : []),
        ...(fill && fill !== color ? ['fill'] : []),
      ];
      const call = `guide_legend(${guide.join(', ')})`;
      lines.push(`  guides(${aesNames.map(a => `${a} = ${call}`).join(', ')})`);
    }
  }

  // labs(title =, subtitle =). A title with **bold** is markdown, which
  // ggtext's element_markdown() reads; its line breaks are <br>.
  const labsArgs: string[] = [];
  const markdownTitle = !!spec.title && /\*\*.+?\*\*/.test(spec.title);
  if (spec.title) {
    labsArgs.push(`title = ${rString(markdownTitle ? spec.title.replace(/\n/g, '<br>') : spec.title)}`);
  }
  if (typeof spec.subtitle === 'string' && spec.subtitle !== 'auto' && spec.subtitle !== 'always') {
    labsArgs.push(`subtitle = ${rString(spec.subtitle)}`);
  }
  if (labsArgs.length > 0) lines.push(`  labs(${labsArgs.join(', ')})`);
  if (markdownTitle) lines.push('  theme(plot.title = ggtext::element_markdown())');

  return lines.join(' +\n');
}

// ---------------------------------------------------------------------------
// Highlighting — R flavour
// ---------------------------------------------------------------------------

const R_CALL = /[a-zA-Z.][\w.]*(?=\()/y;
const R_STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/y;
const R_NUMBER = /-?\d+(?:\.\d+)?/y;
const R_KEYWORD = /\b(?:TRUE|FALSE|NULL|NA|Inf)\b/y;
const R_NAMED_ARG = /[a-zA-Z.][\w.]*(?=\s*=[^=])/y;
const R_IDENT = /`[^`]*`|[a-zA-Z.][\w.]*/y;
const R_COMMENT = /#[^\n]*/y;

/**
 * Tokenise ggplot2 code for colouring — the R sibling of `highlight`.
 * Same guarantee: a miss shows as uncoloured code, never as wrong code.
 */
export function highlightR(code: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let i = 0;

  const tryMatch = (re: RegExp, kind: TokenKind): boolean => {
    re.lastIndex = i;
    const m = re.exec(code);
    if (!m) return false;
    tokens.push({ text: m[0], kind });
    i += m[0].length;
    return true;
  };

  while (i < code.length) {
    if (
      tryMatch(R_COMMENT, 'plain') ||
      tryMatch(R_STRING, 'string') ||
      tryMatch(R_KEYWORD, 'keyword') ||
      tryMatch(R_CALL, 'call') ||
      tryMatch(R_NAMED_ARG, 'property') ||
      tryMatch(R_NUMBER, 'number') ||
      tryMatch(R_IDENT, 'plain')
    ) continue;

    const ch = code[i];
    const kind: TokenKind = '{}()[].,;+~='.includes(ch) ? 'punct' : 'plain';
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += ch;
    else tokens.push({ text: ch, kind });
    i += 1;
  }

  return tokens;
}
