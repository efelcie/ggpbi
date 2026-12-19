/**
 * Legend rendering for ggpbi.
 *
 * Renders a ggplot2-style legend: a column of keys right or left of the
 * panel, a row above or below it, or a column inside it on a background.
 * The legend key shape matches the geom type: circles for point,
 * lines for line, squares for bar/area/text. A legend from layer labels
 * (`legendLabel`) gives every key its own layer's shape and line type.
 */

import * as d3 from 'd3';
import type { GeomConfig, LinetypeType } from './types';
import type { ResolvedTheme } from './theme';
import type { PatternFill } from './scene-types';
import { ensurePattern } from './scene-renderer';
import { linetypeToDasharray } from './geoms/util';

export interface LegendEntry {
  label: string;
  color: string;
  /** aes(pattern): the key draws this pattern over `color`. */
  pattern?: PatternFill;
  /** Key outline (square keys), the bar layer's outline — a white key needs it. */
  stroke?: string;
  /**
   * This entry's own key shape — a legend built from layer labels, where
   * every key follows its own layer's geom. Default: the guide's shape.
   */
  shape?: KeyShape;
  /** Line keys: the layer's line type (a dashed layer, a dashed key). */
  linetype?: LinetypeType;
}

/**
 * A legend label from the data: every `{field}` in `template` becomes
 * that field's value — the first non-blank one on the layer's own rows,
 * else on any row (a text measure in Power BI returns the same text on
 * every row; on rows where the layer has no value it may be blank).
 * `{field:.0%}` formats a number with d3-format.
 *
 * The field is named by its data key or, through `names` (data key →
 * display name), by the name the author sees in the field well. A name
 * that matches no field stays as typed, so a typo shows in the legend.
 * Returns `undefined` when a placeholder resolves blank: no key, as for
 * a layer without data.
 */
export function resolveLegendLabel(
  template: string,
  layerRows: ReadonlyArray<Record<string, unknown>>,
  allRows: ReadonlyArray<Record<string, unknown>>,
  names: Record<string, string> = {},
): string | undefined {
  let blank = false;
  const text = template.replace(/\{([^{}:]+)(?::([^{}]+))?\}/g, (match, rawName: string, spec?: string) => {
    const key = legendFieldKey(rawName.trim(), allRows, names);
    if (key === undefined) return match;
    const value = firstFilled(layerRows, key) ?? firstFilled(allRows, key);
    if (value === undefined) {
      blank = true;
      return '';
    }
    return formatLabelValue(value, spec);
  });
  return blank || text.trim() === '' ? undefined : text;
}

/** The data key a placeholder names: a key itself, else a display name. */
function legendFieldKey(
  name: string,
  rows: ReadonlyArray<Record<string, unknown>>,
  names: Record<string, string>,
): string | undefined {
  const present = (key: string) => rows.some(d => key in d);
  if (present(name)) return name;
  const byDisplay = Object.keys(names).find(k => names[k] === name && present(k));
  if (byDisplay) return byDisplay;
  // Case does not matter, as it does not in Power BI field names.
  const lower = name.toLowerCase();
  const loose = Object.keys(names).find(k => names[k].toLowerCase() === lower && present(k));
  if (loose) return loose;
  const keys = new Set(rows.flatMap(d => Object.keys(d)));
  return [...keys].find(k => k.toLowerCase() === lower);
}

function firstFilled(rows: ReadonlyArray<Record<string, unknown>>, key: string): unknown {
  for (const d of rows) {
    const v = d[key];
    if (v === null || v === undefined) continue;
    if (typeof v === 'number' && Number.isNaN(v)) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    return v;
  }
  return undefined;
}

function formatLabelValue(value: unknown, spec?: string): string {
  if (typeof value === 'number' && spec) {
    try {
      return d3.format(spec.trim())(value);
    } catch {
      return String(value);
    }
  }
  if (value instanceof Date) return spec ? d3.timeFormat(spec)(value) : value.toISOString().slice(0, 10);
  return String(value);
}

/** Geom type → legend key shape */
export type KeyShape = 'circle' | 'line' | 'square';

/** Geoms drawn as lines: their key is a line, like ggplot2's draw_key_path. */
const LINE_KEY_GEOMS = new Set(['line', 'smooth', 'segment', 'linerange', 'errorbar', 'hline', 'vline', 'abline']);

/** One layer's key shape: a line for lines, a dot for points, a square for areas and bars. */
export function keyShapeOf(type: string): KeyShape {
  if (type === 'point' || type === 'pointrange') return 'circle';
  if (LINE_KEY_GEOMS.has(type)) return 'line';
  return 'square';
}

function geomToKeyShape(geoms: GeomConfig[]): KeyShape {
  // Use the first geom's type for the legend key
  const primary = geoms[0]?.type;
  if (primary === 'point') return 'circle';
  if (primary === 'line') return 'line';
  return 'square';
}

/**
 * ggplot2's guide_legend(nrow =, ncol =, byrow =): how the keys of a
 * guide are laid out. Empty = ggplot2's default for the direction.
 */
export interface LegendGridOptions {
  nrow?: number;
  ncol?: number;
  byrow?: boolean;
}

/** The legend grid settings of a spec. */
export function legendGridOf(spec: { legendNrow?: number; legendNcol?: number; legendByrow?: boolean }): LegendGridOptions {
  return {
    ...(spec.legendNrow && spec.legendNrow > 0 && { nrow: Math.floor(spec.legendNrow) }),
    ...(spec.legendNcol && spec.legendNcol > 0 && { ncol: Math.floor(spec.legendNcol) }),
    ...(spec.legendByrow && { byrow: true }),
  };
}

/**
 * Rows and columns for `n` keys, as ggplot2's guide_legend() works them
 * out: neither given → one row for a horizontal legend, one column for a
 * vertical one; one given → the other from it. A grid too small for the
 * keys (ggplot2 stops with an error) grows rows; one with more rows or
 * columns than keys shrinks.
 */
export function resolveLegendGrid(
  n: number,
  direction: LegendDirection,
  grid: LegendGridOptions,
): { nrow: number; ncol: number; byrow: boolean } {
  const count = Math.max(1, n);
  let { nrow, ncol } = grid;
  if (!nrow && !ncol) {
    if (direction === 'horizontal') nrow = 1;
    else ncol = 1;
  }
  if (nrow && !ncol) {
    nrow = Math.min(nrow, count);
    ncol = Math.ceil(count / nrow);
  } else if (ncol && !nrow) {
    ncol = Math.min(ncol, count);
    nrow = Math.ceil(count / ncol);
  } else if (nrow! * ncol! < count) {
    nrow = Math.ceil(count / ncol!);
  }
  return { nrow: nrow!, ncol: ncol!, byrow: grid.byrow === true };
}

/** Distance between two rows of keys in a horizontal legend. */
function horizontalRowPitch(theme: ResolvedTheme): number {
  return theme.legendTextSize * 1.5;
}

/**
 * Where every key goes: the grid cell of each entry, columns as wide as
 * their widest key + label, and the size of the whole guide.
 */
function legendGridLayout(
  entries: LegendEntry[],
  title: string,
  theme: ResolvedTheme,
  direction: LegendDirection,
  options: LegendGridOptions,
): { positions: Array<{ x: number; y: number }>; width: number; height: number; nrow: number } {
  const keySize = theme.legendTextSize;
  const keyPad = keySize * 0.5;
  const charWidth = theme.legendTextSize * 0.55;
  const { nrow, ncol, byrow } = resolveLegendGrid(entries.length, direction, options);
  const cells = entries.map((_, i) => byrow
    ? { row: Math.floor(i / ncol), col: i % ncol }
    : { row: i % nrow, col: Math.floor(i / nrow) });
  const usedCols = Math.max(1, ...cells.map(c => c.col + 1));
  const usedRows = Math.max(1, ...cells.map(c => c.row + 1));
  // A column is as wide as its widest key + label; columns sit one key
  // gap apart (the space a row of keys always had between entries).
  const colWidths = Array.from({ length: usedCols }, () => 0);
  entries.forEach((e, i) => {
    const w = keySize + keyPad + e.label.length * charWidth;
    colWidths[cells[i].col] = Math.max(colWidths[cells[i].col], w);
  });
  const gap = keyPad * 2;
  const colX: number[] = [];
  // Horizontal: the title stands left of the keys; vertical: above them.
  let x = direction === 'horizontal' && title ? title.length * charWidth * 1.05 + keyPad * 2 : 0;
  for (const w of colWidths) {
    colX.push(x);
    x += w + gap;
  }
  const gridWidth = x - gap;
  const pitch = direction === 'horizontal' ? horizontalRowPitch(theme) : keySize * 1.8;
  const startY = direction === 'horizontal' ? 0 : keysTop(title, theme);
  const positions = cells.map(c => ({ x: colX[c.col], y: startY + c.row * pitch }));
  const width = direction === 'horizontal'
    ? gridWidth
    : Math.max(title.length * charWidth * 1.05, gridWidth);
  const height = direction === 'horizontal'
    ? horizontalLegendHeight(usedRows, theme)
    : keysTop(title, theme) + (usedRows - 1) * pitch + keySize;
  return { positions, width, height, nrow: usedRows };
}

/**
 * Height of a guide laid out as a top or bottom legend — its rows of
 * keys — unrounded, for the room the layout keeps for it.
 */
export function legendRowsHeight(
  entries: LegendEntry[],
  title: string,
  theme: ResolvedTheme,
  grid: LegendGridOptions = {},
): number {
  return legendGridLayout(entries, title, theme, 'horizontal', grid).height;
}

/**
 * Height of a top or bottom legend's keys: one row is a key and a bit,
 * every further row one row pitch more.
 */
export function horizontalLegendHeight(rows: number, theme: ResolvedTheme): number {
  return theme.legendTextSize * 1.2 + (Math.max(1, rows) - 1) * horizontalRowPitch(theme);
}

/**
 * Estimate the width needed for the legend (in px).
 * Uses character count × approximate char width; a guide in several
 * columns (`grid.ncol`) adds up its columns.
 */
export function estimateLegendWidth(
  entries: LegendEntry[],
  title: string,
  theme: ResolvedTheme,
  grid: LegendGridOptions = {},
): number {
  const charWidth = theme.legendTextSize * 0.55;
  const keyWidth = theme.legendTextSize * 1.2;
  const padding = theme.halfLine * 3;
  if (resolveLegendGrid(entries.length, 'vertical', grid).ncol > 1) {
    const { width } = legendGridLayout(entries, title, theme, 'vertical', grid);
    return Math.ceil(width + padding);
  }
  const maxLabelLen = Math.max(
    title.length,
    ...entries.map(e => e.label.length)
  );
  return Math.ceil(keyWidth + maxLabelLen * charWidth + padding);
}

/**
 * Where the first key starts in a column: below the title, or at the top
 * when the guide has none (a legend from layer labels names no field).
 */
function keysTop(title: string, theme: ResolvedTheme): number {
  const keySize = theme.legendTextSize;
  return title ? keySize + keySize * 1.8 * 0.6 : 0;
}

/** How the legend lays out its keys: a column (right/left/inside) or a row (top/bottom). */
export type LegendDirection = 'vertical' | 'horizontal';

/** Size of the legend's content (title and keys), without its margin. */
export function legendContentSize(
  entries: LegendEntry[],
  title: string,
  theme: ResolvedTheme,
  direction: LegendDirection = 'vertical',
  grid: LegendGridOptions = {},
): { width: number; height: number } {
  const { width, height } = legendGridLayout(entries, title, theme, direction, grid);
  return { width: Math.ceil(width), height: Math.ceil(height) };
}

/**
 * ggplot2's legend.justification as a relative [x, y] (0 = left/bottom,
 * 1 = right/top): a pair of numbers, or words such as "top right",
 * "bottom left", "right", "center". Unrecognised parts stay centred.
 */
export function resolveJustification(j: string | [number, number] | undefined): [number, number] {
  if (Array.isArray(j)) return [j[0], j[1]];
  let x = 0.5;
  let y = 0.5;
  for (const word of String(j ?? 'center').toLowerCase().split(/[\s,]+/)) {
    if (word === 'left') x = 0;
    else if (word === 'right') x = 1;
    else if (word === 'top') y = 1;
    else if (word === 'bottom') y = 0;
  }
  return [x, y];
}

/**
 * The legend settings of a spec that differ from the defaults (shown,
 * right of the panel): what the code views print. `false` = hidden.
 */
export function legendSettingsOf(spec: {
  showLegend?: boolean;
  legendPosition?: string;
  legendPositionInside?: [number, number];
  legendJustification?: string | [number, number];
  legendNrow?: number;
  legendNcol?: number;
  legendByrow?: boolean;
  legendReverse?: boolean;
  endLegendMode?: 'auto' | 'always';
}): false | LegendSettings | undefined {
  if (spec.showLegend === false) return false;
  const position = spec.legendPosition ?? 'right';
  const grid = legendGridOf(spec);
  const settings: LegendSettings = {
    ...(position !== 'right' && { position }),
    ...(position === 'inside' && spec.legendPositionInside && { positionInside: spec.legendPositionInside }),
    ...(position === 'inside' && spec.legendJustification !== undefined && { justification: spec.legendJustification }),
    ...grid,
    ...(spec.legendReverse && { reverse: true }),
    ...(spec.endLegendMode === 'always' && { endNames: 'always' as const }),
  };
  return Object.keys(settings).length > 0 ? settings : undefined;
}

/**
 * A legend's settings as the code views print them: placement
 * (ggplot2 `theme(legend.*)`, absent for the default right) and the
 * key layout (`guide_legend(nrow, ncol, byrow, reverse)`).
 */
export interface LegendSettings {
  position?: string;
  positionInside?: [number, number];
  justification?: string | [number, number];
  nrow?: number;
  ncol?: number;
  byrow?: boolean;
  reverse?: boolean;
  /** Names at the line ends kept there even when crowded. */
  endNames?: 'auto' | 'always';
}

export interface LegendRenderOptions {
  /** Column or row of keys. Default: column. */
  direction?: LegendDirection;
  /** Top-left corner of the content; default: right of the panel. */
  at?: { x: number; y: number };
  /** Draw ggplot2's legend.background (paper colour) behind the legend, margin included. */
  background?: boolean;
  /**
   * A further guide below an earlier one (right-hand legend only): where it
   * starts. Ignored when `at` is given.
   */
  offsetY?: number;
  /**
   * The aesthetic it explains; 'fill' and 'pattern' guides always use
   * square keys — a fill is an area. 'layer': keys from layer labels, each
   * with its own shape and line type, and no field behind them to select by.
   */
  aes?: 'color' | 'fill' | 'pattern' | 'layer';
  /** guide_legend(nrow, ncol, byrow): the keys in a grid. */
  grid?: LegendGridOptions;
}

/**
 * Render the legend into an SVG group.
 *
 * @param parent - The root <g> of the chart (margin-translated)
 * @param entries - Color → label pairs
 * @param title - Legend title (usually the aes field name)
 * @param geoms - Geom configs (determines key shape)
 * @param theme - Resolved theme
 * @param innerWidth - Width of the plot area (legend starts after this)
 * @param options - Direction, position and background (top/bottom/left/inside)
 */
export function renderLegend(
  parent: d3.Selection<SVGGElement, unknown, null, undefined>,
  entries: LegendEntry[],
  title: string,
  geoms: GeomConfig[],
  theme: ResolvedTheme,
  innerWidth: number,
  options: LegendRenderOptions = {},
): number {
  const keyShape: KeyShape = options.aes === 'fill' || options.aes === 'pattern'
    || entries.some(e => e.pattern)
    ? 'square'
    : geomToKeyShape(geoms);
  const keySize = theme.legendTextSize;
  const rowHeight = keySize * 1.8;
  const keyPad = keySize * 0.5;
  const direction = options.direction ?? 'vertical';
  const grid = legendGridLayout(entries, title, theme, direction, options.grid ?? {});
  const at = options.at ?? { x: innerWidth + theme.halfLine * 2, y: options.offsetY ?? 0 };

  const legendG = parent.append('g')
    .attr('class', 'ggpbi-legend')
    .attr('data-aes', options.aes ?? 'color')
    .attr('data-direction', direction)
    .attr('transform', `translate(${at.x}, ${at.y})`);

  if (options.background) {
    const size = legendContentSize(entries, title, theme, direction, options.grid);
    const pad = theme.halfLine;
    legendG.append('rect')
      .attr('class', 'ggpbi-legend-background')
      .attr('x', -pad)
      .attr('y', -pad)
      .attr('width', size.width + pad * 2)
      .attr('height', size.height + pad * 2)
      .attr('fill', theme.paper);
  }

  // Title: above the keys in a column, before them in a row (ggplot2's
  // legend.title.position "top" / "left"). None for an empty title.
  if (title) {
    legendG.append('text')
      .attr('class', 'ggpbi-legend-title')
      .attr('x', 0)
      .attr('y', direction === 'horizontal' ? keySize * 0.85 : keySize)
      .text(title)
      .style('font-size', `${theme.legendTextSize}px`)
      .style('font-weight', '600')
      .style('fill', theme.ink);
  }

  // Each entry's key position: a column of keys, a row of them, or the
  // grid guide_legend(nrow, ncol) asks for.
  const positions = grid.positions;

  entries.forEach((entry, i) => {
    const { x, y } = positions[i];

    // One group per entry so interactivity (click-to-filter) can target it.
    const entryG = legendG.append('g')
      .attr('class', 'ggpbi-legend-entry')
      .attr('data-label', entry.label);

    // Key shape: the entry's own (layer keys), else the guide's.
    const shape = entry.shape ?? keyShape;
    if (shape === 'circle') {
      entryG.append('circle')
        .attr('cx', x + keySize / 2)
        .attr('cy', y + keySize / 2)
        .attr('r', keySize * 0.35)
        .attr('fill', entry.color);
    } else if (shape === 'line') {
      const key = entryG.append('line')
        .attr('x1', x)
        .attr('y1', y + keySize / 2)
        .attr('x2', x + keySize)
        .attr('y2', y + keySize / 2)
        .attr('stroke', entry.color)
        .attr('stroke-width', 2);
      // A dashed layer's key is dashed, at half the line's dash length:
      // the full pattern would show a single dash on a key this short.
      const dash = linetypeToDasharray(entry.linetype);
      if (dash) key.attr('stroke-dasharray', dash.split(' ').map(v => Number(v) / 2).join(' '));
    } else {
      const key = entryG.append('rect')
        .attr('x', x)
        .attr('y', y)
        .attr('width', keySize)
        .attr('height', keySize)
        .attr('fill', entry.color)
        .attr('rx', 2);
      // The same <pattern> the marks use, so key and bar read alike.
      if (entry.pattern) {
        key.attr('fill', `url(#${ensurePattern(legendG, entry.pattern, entry.color)})`)
          .attr('data-pattern', entry.pattern.type);
      }
      if (entry.stroke) key.attr('stroke', entry.stroke).attr('stroke-width', 1);
    }

    // Label
    entryG.append('text')
      .attr('x', x + keySize + keyPad)
      .attr('y', y + keySize * 0.8)
      .text(entry.label)
      .style('font-size', `${theme.legendTextSize}px`)
      .style('fill', theme.axisTextColor);
  });

  // Height of this guide, for one stacked below it.
  return direction === 'vertical' ? keysTop(title, theme) + grid.nrow * rowHeight : grid.nrow * rowHeight;
}
