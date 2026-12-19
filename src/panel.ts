/**
 * Panel rendering — like ggplot2's draw_panel().
 *
 * A panel is the rectangular data area inside a chart (or one cell in a faceted chart).
 * This module renders: background, clip-path, grid lines, axes, and geom layers.
 * Axis labels, legend, and interactivity are handled by the caller (render.ts).
 */

import * as d3 from 'd3';
import type { BoundPoint } from './bind-data';
import type { GeomConfig } from './types';
import { type ResolvedTheme, axisLabelPriority } from './theme';
import { sceneBuilders } from './geoms';
import { bandOffset, END_LABEL_GAP, GEOM_DEFAULT_COLOR, markColour, TICK_LINE_HEIGHT } from './geoms/util';
import { renderLabelTemplate } from './geoms/text';
import { CROSS_HIGHLIGHT_SHARE_CLASS, type PanelSharedState, type SceneNode, type ValueText } from './scene-types';
import { renderSceneNodes } from './scene-renderer';
import { placeOutsideLabels, obstaclesOf } from './label-avoid';
import { categoryKey, columnReach, namesBelowPanel, pointsDown, type Reach } from './zero-axis';
import { textWidthPx } from './text-width';
import { labelBoxes } from './label-box';
import { nudgeOffsetPx, layerNudge } from './position';
import type { LabelFormat, PatternType } from './types';
import { extendedBreaks, formatBreaksAs, minorBreaks } from './breaks';
import {
  formatDates, autoDateFormat, markDateFormatter,
  type FormatOptions, type DateFormat, type LabelUnit, type UnitSuffix,
} from './format';

/**
 * ggplot2's `date_breaks` ("6 months", "1 year", "2 weeks") as a d3
 * interval. Undefined for anything it cannot read — d3 picks then.
 */
export function parseDateBreaks(text: string | undefined): d3.TimeInterval | undefined {
  if (!text) return undefined;
  const m = /^\s*(\d+)?\s*(day|week|month|quarter|year)s?\s*$/i.exec(text);
  if (!m) return undefined;
  const n = Math.max(1, Number(m[1] ?? 1));
  switch (m[2].toLowerCase()) {
    case 'day': return d3.timeDay.every(n) ?? undefined;
    case 'week': return d3.timeWeek.every(n) ?? undefined;
    case 'month': return d3.timeMonth.every(n) ?? undefined;
    case 'quarter': return d3.timeMonth.every(3 * n) ?? undefined;
    case 'year': return d3.timeYear.every(n) ?? undefined;
  }
  return undefined;
}

/**
 * The step between consecutive time breaks as a calendar offset: whole
 * years or months when every break starts one (d3 picks those), else the
 * fixed gap. Undefined from fewer than two breaks — no step to read.
 */
export function breakOffset(
  breaks: Date[],
  explicit?: d3.TimeInterval,
): ((d: Date, k: number) => Date) | undefined {
  if (explicit) return (d, k) => explicit.offset(d, k);
  if (breaks.length < 2) return undefined;
  const [a, b] = breaks;
  if (breaks.every(t => +d3.timeYear.floor(t) === +t)) {
    const years = b.getFullYear() - a.getFullYear();
    return (d, k) => d3.timeYear.offset(d, k * years);
  }
  if (breaks.every(t => +d3.timeMonth.floor(t) === +t)) {
    const n = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
    return (d, k) => d3.timeMonth.offset(d, k * n);
  }
  const gap = +b - +a;
  return (d, k) => new Date(+d + k * gap);
}

/**
 * Move a time axis's labels from the breaks to the middle of each period
 * between them — over the first and last data point it holds, the way a
 * Power BI hierarchy axis centres its years. The period before the first
 * break gets a label too when it holds data ("2023" over Nov–Dec). Tick
 * marks stay on the breaks. Each label carries its period's bounds
 * (data-period-start/end, epoch ms) for the tap-to-select wiring.
 */
function placePeriodLabels(
  axisGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  xScale: any,
  breaks: Date[],
  layerData: BoundPoint[][],
  fmt: FormatOptions & { dateFormat?: DateFormat; dateBreaks?: string },
  /** An axis at the top: labels above the ticks (d3's axisTop places them so). */
  top = false,
  /** Set with `axisGroupLines`: a line between two neighbouring periods. */
  groupLines?: ResolvedTheme,
  /**
   * Set (the axis text size) when a line of month names goes between the
   * axis and the period labels: 'periodMonths' with room for every month.
   */
  monthRow?: number,
): void {
  const step = breakOffset(breaks, parseDateBreaks(fmt.dateBreaks));
  if (!step || breaks.length === 0) return;
  const xs = layerData.flat()
    .map(p => (p.x instanceof Date ? +p.x : NaN))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (xs.length === 0) return;

  const starts = [step(breaks[0], -1), ...breaks];
  const labels = formatDates(starts, fmt.dateFormat, fmt);
  // d3's own tick label offset: tick length plus its padding of 3.
  const tickText = axisGroup.select<SVGTextElement>('.tick text');
  const y = tickText.empty() ? (top ? -9 : 9) : Number(tickText.attr('y'));
  axisGroup.selectAll('.tick text').remove();
  // One line further from the axis when the month names take the first.
  const rowShift = monthRow ? (top ? -1 : 1) * TICK_LINE_HEIGHT * monthRow : 0;
  if (monthRow) {
    let monthName: Intl.DateTimeFormat;
    try { monthName = new Intl.DateTimeFormat(fmt.locale, { month: 'short' }); }
    catch { monthName = new Intl.DateTimeFormat(undefined, { month: 'short' }); }
    const byMonth = new Map<number, number[]>();
    for (const v of xs) {
      const m = +d3.timeMonth.floor(new Date(v));
      const list = byMonth.get(m);
      if (list) list.push(v); else byMonth.set(m, [v]);
    }
    for (const [m, inside] of byMonth) {
      const monthStart = new Date(m);
      axisGroup.append('text')
        .attr('class', 'ggpbi-period-label ggpbi-period-month')
        .attr('x', (xScale(new Date(inside[0])) + xScale(new Date(inside[inside.length - 1]))) / 2)
        .attr('y', y)
        .attr('dy', top ? '0em' : '0.71em')
        .attr('text-anchor', 'middle')
        .attr('fill', 'currentColor')
        .attr('data-period-start', m)
        .attr('data-period-end', +d3.timeMonth.offset(monthStart, 1))
        .text(monthName.format(monthStart));
    }
  }

  // The periods that hold data, each with its first and last data point.
  const periods = starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : step(start, 1);
    const inside = xs.filter(v => v >= +start && v < +end);
    return { start, end, label: labels[i], first: inside[0], last: inside[inside.length - 1] };
  }).filter(p => p.first !== undefined);
  // Halfway between two periods' neighbouring data points — the gap between
  // December's and January's columns on a month axis.
  const boundary = (a: { last: number }, b: { first: number }) =>
    (xScale(new Date(a.last)) + xScale(new Date(b.first))) / 2;
  const [rangeLo, rangeHi] = (xScale.range() as number[]).slice().sort((a, b) => a - b);

  periods.forEach((period, i) => {
    const { start, end } = period;
    const inside = [period.first, period.last];
    const previousLast = i > 0 ? periods[i - 1].last : undefined;
    if (groupLines && previousLast !== undefined) {
      const lineX = boundary(periods[i - 1], period);
      const length = groupLines.tickLength + groupLines.axisTextPadding + (monthRow ? 2 : 1) * TICK_LINE_HEIGHT * groupLines.axisTextSize;
      const rise = groupLineRise(groupLines);
      axisGroup.append('line')
        .attr('class', 'ggpbi-axis-group-line')
        .attr('x1', lineX).attr('x2', lineX)
        .attr('y1', top ? rise : -rise).attr('y2', top ? -length : length)
        .style('stroke', groupLines.ink)
        .style('stroke-width', `${Math.max(1, groupLines.baseLineSize)}px`);
    }
    let x = (xScale(new Date(inside[0])) + xScale(new Date(inside[inside.length - 1]))) / 2;
    let anchor = 'middle';
    if (groupLines && periods.length > 1) {
      // With group lines the year stands where it begins: just right of
      // its line, as in IBCS Figure EX 1.1-2 ("2026" under January). The
      // period before the first line has no line and no label. A label
      // without room up to the next line or the end stays off. Width
      // estimated from the text size (no DOM measuring).
      if (i === 0) return;
      const w = period.label.length * 0.6 * groupLines.axisTextSize;
      x = boundary(periods[i - 1], period) + groupLines.axisTextPadding;
      anchor = 'start';
      const right = i + 1 < periods.length ? boundary(period, periods[i + 1]) : rangeHi;
      if (right - x < w + 0.25 * groupLines.axisTextSize) return;
    } else if (groupLines) {
      // One period alone has no line: centred over its data, if it fits.
      const half = (period.label.length * 0.6 / 2 + 0.25) * groupLines.axisTextSize;
      if (x - rangeLo < half || rangeHi - x < half) return;
    }
    axisGroup.append('text')
      .attr('class', 'ggpbi-period-label')
      .attr('x', x)
      .attr('y', y + rowShift)
      .attr('dy', top ? '0em' : '0.71em')
      .attr('text-anchor', anchor)
      .attr('fill', 'currentColor')
      .attr('data-period-start', +start)
      .attr('data-period-end', +end)
      .text(period.label);
  });
}

// Shared clip-path counter (monotonic, no Math.random for Power BI compat)
let clipCounter = 0;
/**
 * A layer's `position_nudge()` shift in pixels — one constant offset for
 * all its marks (see nudgeOffsetPx). Zero unless the layer nudges (layerNudge).
 */
/** Pixel position of 0 on a continuous scale whose domain runs through it (not at an end), else undefined. */
export function zeroInside(scale: any): number | undefined {
  if (typeof scale?.bandwidth === 'function' || typeof scale?.domain !== 'function') return undefined;
  const [a, b] = scale.domain() as unknown[];
  if (typeof a !== 'number' || typeof b !== 'number') return undefined;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  // Zero at the top edge counts: columns that all point down hang from it.
  if (!(lo < 0 && hi >= 0)) return undefined;
  const px = scale(0);
  return Number.isFinite(px) ? px : undefined;
}

export function layerNudgePx(geom: GeomConfig, xScale: any, yScale: any): { x: number; y: number } {
  const nudge = layerNudge(geom);
  return { x: nudgeOffsetPx(xScale, nudge.x), y: nudgeOffsetPx(yScale, nudge.y) };
}

function nextClipId(suffix: string): string {
  clipCounter += 1;
  return `ggpbi-clip-${suffix}-${clipCounter}`;
}

/** Reset clip counter (for testing) */
export function resetClipCounter(): void {
  clipCounter = 0;
}

/** Compute ggplot2-style breaks (Wilkinson Extended algorithm) for a scale. */
function ggBreaks(
  scale: any,
  nBreaks: number,
  labelFormat?: LabelFormat,
  fmt: FormatOptions & { dateFormat?: DateFormat; dateBreaks?: string; unit?: LabelUnit } = {},
): { ticks: Array<number | Date>; labels: string[] } | undefined {
  // Band/ordinal scales should use their domain values directly.
  // Running the continuous break algorithm on band domains can produce
  // incorrect intermediate ticks (e.g. 3.25, 3.50) when categories are numeric.
  if (typeof scale.bandwidth === 'function') return undefined;
  if (typeof scale.domain !== 'function') return undefined;
  const dom = scale.domain();
  if (dom.length < 2) return undefined;

  // Time scales: d3 picks the ticks (calendar-aware — months, quarters,
  // years; Wilkinson breaks on epoch milliseconds would label raw
  // numbers), but the LABELS go through Intl so month names follow the
  // locale. d3's own default is English whatever the report language is.
  if (dom[0] instanceof Date || dom[1] instanceof Date) {
    if (typeof scale.ticks !== 'function') return undefined;
    const interval = parseDateBreaks(fmt.dateBreaks);
    const dateTicks = (interval ? scale.ticks(interval) : scale.ticks(nBreaks)) as Date[];
    if (dateTicks.length === 0) return undefined;
    return { ticks: dateTicks, labels: formatDates(dateTicks, fmt.dateFormat, fmt) };
  }

  const lo = Number(dom[0]);
  const hi = Number(dom[1]);
  if (!isFinite(lo) || !isFinite(hi) || lo === hi) return undefined;

  const allTicks = extendedBreaks(lo, hi, nBreaks);
  const ticks = allTicks.filter(t => t >= lo && t <= hi);
  const labels = formatBreaksAs(ticks, labelFormat, fmt);
  return { ticks, labels };
}


/** Hide overlapping axis labels using priority-based visibility. */
function applyOverlapCheck(
  axisGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  direction: 'x' | 'y',
  fontSize: number,
): void {
  const texts = axisGroup.selectAll<SVGTextElement, unknown>('text');
  const nodes = texts.nodes();
  const axis = axisGroup.node();
  if (nodes.length <= 1 || !axis) return;

  const priority = axisLabelPriority(nodes.length);
  // Each kept label's span along the axis and across it: labels on
  // different lines (month names over year labels) do not collide.
  const occupied: Array<[number, number, number, number]> = [];

  nodes.forEach(n => (n.style.display = ''));
  const boxes = labelBoxes(nodes, axis, fontSize);

  for (const idx of priority) {
    const node = nodes[idx];
    if (!node) continue;

    const rect = boxes[idx];
    if (!rect) continue;

    let lo: number, hi: number, cLo: number, cHi: number;
    if (direction === 'x') {
      lo = rect.left;
      hi = rect.right;
      cLo = rect.top;
      cHi = rect.bottom;
    } else {
      lo = rect.top;
      hi = rect.bottom;
      cLo = rect.left;
      cHi = rect.right;
    }

    const pad = 2;
    const overlaps = occupied.some(([oLo, oHi, ocLo, ocHi]) =>
      (lo - pad) < oHi && (hi + pad) > oLo
      // Neighbouring lines' boxes touch by a hair; a real clash shares
      // more than half a label's extent across the axis.
      && Math.min(cHi, ocHi) - Math.max(cLo, ocLo) > Math.min(cHi - cLo, ocHi - ocLo) / 2);
    if (overlaps) {
      node.style.display = 'none';
    } else {
      occupied.push([lo, hi, cLo, cHi]);
    }
  }
}

/**
 * A value as the y axis would print it, one digit finer than the axis: an
 * end label must not round the very number it is there to show. On an axis
 * of 4M … 7M (whole millions) the line ending at 7.62M reads "7.6M", on an
 * axis of 95 % … 100 % an end at 96.5 % reads "96.5 %". Same format, unit
 * and suffix as the axis labels.
 */
export function formatLikeAxis(
  value: number,
  ticks: number[],
  labelFormat: LabelFormat | undefined,
  fmt: FormatOptions & { unit?: LabelUnit },
  /** Values labelled alongside (year ends): all share one precision. */
  peers: number[] = [],
): string {
  return likeAxis(ticks, labelFormat, fmt, peers)(value);
}

/**
 * `formatLikeAxis` for many values on one axis: the precision is worked
 * out once, and each rounded value is formatted once. Formatting builds
 * an `Intl.NumberFormat`, far too slow to repeat for every mark of a
 * large scatter plot; the rounded values of one axis are few.
 */
function likeAxis(
  ticks: number[],
  labelFormat: LabelFormat | undefined,
  fmt: FormatOptions & { unit?: LabelUnit },
  peers: number[] = [],
): (value: number) => string {
  const finite = [...new Set(ticks.filter(Number.isFinite))].sort((a, b) => a - b);
  let p = 0;
  if (finite.length >= 2) {
    let diff = Infinity;
    for (let i = 1; i < finite.length; i++) diff = Math.min(diff, finite[i] - finite[i - 1]);
    if (diff > 0 && Number.isFinite(diff)) {
      // The axis precision (scales::precision on the breaks), then one
      // digit finer.
      p = Math.pow(10, Math.floor(Math.log10(diff) + 1e-9) - 1);
      if (finite.every(t => Math.round(t / p) % 10 === 0)) p *= 10;
      p /= 10;
    }
  }
  const round = (v: number) => (p > 0 ? Math.round(v / p) * p : v);
  const alongside = [...finite, ...peers.map(round)];
  const seen = new Map<number, string>();
  return (value: number): string => {
    const rounded = round(value);
    let text = seen.get(rounded);
    if (text === undefined) {
      const labels = formatBreaksAs([...alongside, rounded], labelFormat, fmt);
      text = labels[labels.length - 1];
      seen.set(rounded, text);
    }
    return text;
  };
}

/**
 * A number in a mark's accessible name: like the axis, one digit finer
 * (`likeAxis`), but read on its own rather than in a column of labels.
 *
 * - A whole number carries no padding: a count of 10 reads "10" although
 *   the axis steps by 2.5 (an end label would print "10.0" to line up
 *   with its peers). Decimals the author pinned stay.
 * - `exact` keeps the value unrounded: a bin edge at 7.5 on an axis of
 *   10, 20, 30 reads "7.5", not "8".
 */
function markNumberText(
  ticks: number[],
  labelFormat: LabelFormat | undefined,
  fmt: FormatOptions & { unit?: LabelUnit },
): (value: number, exact?: boolean) => string {
  const rounded = likeAxis(ticks, labelFormat, fmt);
  const wholeTicks = ticks.filter(Number.isInteger);
  const pinned = fmt.decimals != null;
  const seen = new Map<number, string>();
  const alone = (value: number, alongside: number[]): string => {
    let text = seen.get(value);
    if (text === undefined) {
      const labels = formatBreaksAs([...alongside, value], labelFormat, fmt);
      text = labels[labels.length - 1];
      seen.set(value, text);
    }
    return text;
  };
  return (value: number, exact = false): string => {
    // Binning leaves float noise (7.500000000000001): twelve digits are exact enough.
    const v = exact ? Number(value.toPrecision(12)) : value;
    if (!pinned && Number.isInteger(v)) return alone(v, wholeTicks);
    return exact ? alone(v, [Math.trunc(v)]) : rounded(value);
  };
}

/**
 * How the marks on one axis write its values into their accessible names,
 * so a screen reader hears what the axis shows instead of
 * `Date.toString()` and a long float:
 *
 * - dates in the report language at the axis's granularity, never coarser
 *   than the data are spaced (`markDateFormatter`): "Dez. 2025";
 * - numbers the way the axis prints them, one digit finer, like an end
 *   label (`formatLikeAxis`): "5,1" on an axis of whole numbers;
 * - categories as the axis shows them.
 *
 * `values` (the axis's data values) is read only when the axis carries
 * dates.
 */
export function axisValueText(
  scale: any,
  ticks: Array<number | Date>,
  values: () => unknown[],
  labelFormat: LabelFormat | undefined,
  fmt: FormatOptions & { dateFormat?: DateFormat; unit?: LabelUnit },
): ValueText {
  const isBand = typeof scale?.bandwidth === 'function';
  const dom: unknown[] = typeof scale?.domain === 'function' ? scale.domain() : [];
  const isTime = !isBand && dom.some(v => v instanceof Date);
  const numericTicks = ticks.filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  const numberText = numericTicks.length >= 2 ? markNumberText(numericTicks, labelFormat, fmt) : undefined;
  let plainNumber: Intl.NumberFormat | undefined;

  let readDate: ((d: Date) => string) | undefined;
  const dateText = (d: Date): string => {
    if (!Number.isFinite(d.getTime())) return String(d);
    if (!readDate) {
      const dateTicks = ticks.filter((t): t is Date => t instanceof Date);
      // Without ticks to go by (a band axis of dates) the data decide,
      // starting from the full date.
      const axisFormat = fmt.dateFormat && fmt.dateFormat !== 'auto'
        ? fmt.dateFormat
        : dateTicks.length >= 2 ? autoDateFormat(dateTicks) : 'monthDay';
      const dates = values().filter((v): v is Date => v instanceof Date);
      readDate = markDateFormatter(axisFormat, dates, fmt);
    }
    return readDate(d);
  };

  return (v: unknown, exact?: boolean): string => {
    if (v instanceof Date) return dateText(v);
    if (typeof v === 'number' && Number.isFinite(v)) {
      // Bin edges on a time axis are epoch milliseconds.
      if (isTime) return dateText(new Date(v));
      if (isBand) return String(v);
      if (numberText) return numberText(v, exact);
      // No breaks to take the precision from: the report locale's plain
      // number, as toLocaleString() would write it.
      if (!plainNumber) {
        try {
          plainNumber = new Intl.NumberFormat(fmt.locale);
        } catch {
          plainNumber = new Intl.NumberFormat();
        }
      }
      return plainNumber.format(v);
    }
    return String(v);
  };
}

interface Box { x0: number; x1: number; y0: number; y1: number }

/** Does the segment (ax, ay)–(bx, by) cross the box? Liang–Barsky clipping. */
function segmentHitsBox(ax: number, ay: number, bx: number, by: number, b: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const edges: Array<[number, number]> = [
    [-dx, ax - b.x0], [dx, b.x1 - ax], [-dy, ay - b.y0], [dy, b.y1 - ay],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return t0 <= t1;
}

/**
 * Direct labels at the end of line and area layers: a dot at the last
 * point and/or its value (or a template text such as "Prior year") in the
 * layer colour — ggplot2's geom_point()/geom_text() on slice_max(.x, x).
 *
 * The label takes the first free spot around its point — above or below,
 * beside it on the left, or one line further out — where "free" means no
 * line of the panel runs through it and no other end label sits there,
 * like ggrepel's search for a spot that keeps the label off the data. The
 * order follows the line: a rising line looks above first, a falling one
 * below, a steep drop finds the room beside it. When another line crosses
 * every spot at the end, the label slides left along its line. Labels stay
 * inside the panel (they may reach into the plot margin above it) — except
 * a line's name (`endLegend`) when the layout keeps room for it on the
 * right: it stands there, level with its last point.
 */
function drawEndMarks(ctx: PanelInput, yTicks: Array<number | Date>): void {
  const { panelG, xScale, yScale, theme, geoms, layerData, colorScale, innerHeight, endNames } = ctx;
  // With room reserved right of the panel, a line's name stands there,
  // beside its last point (IBCS UN 2.3), clear of every line.
  const outside = (ctx.endRoom ?? 0) > 0;
  const besideEnd: Array<{
    g: d3.Selection<SVGGElement, unknown, null, undefined>;
    x: number; y: number; name: string; text: string; color: string; weight: number;
  }> = [];
  const xo = bandOffset(xScale);
  const yo = bandOffset(yScale);
  const fontSize = theme.axisTextSize;
  const numericTicks = yTicks.filter((t): t is number => typeof t === 'number');
  // A nudged layer's marks sit where its line was drawn: shifted.
  const nudges = geoms.map(g => layerNudgePx(g, xScale, yScale));
  const pxIn = (li: number) => (p: BoundPoint) => Number(xScale(p.x)) + xo + nudges[li].x;
  const pyIn = (li: number) => (p: BoundPoint) => Number(yScale(p.y)) + yo + nudges[li].y;
  let px = pxIn(0);
  let py = pyIn(0);
  const isLineLike = (t: string) => t === 'line' || t === 'area' || t === 'smooth';

  // Obstacles: every line of the panel, as pixel polylines per colour group.
  const polylines: Array<Array<[number, number]>> = [];
  // groupsOf(li) also points px/py at layer li: every caller reads the
  // layer's pixels right after asking for its groups.
  const groupsOf = (li: number) => {
    px = pxIn(li);
    py = pyIn(li);
    const pts = (layerData[li] ?? []).filter(p =>
      p.x != null && p.y != null && Number.isFinite(px(p)) && Number.isFinite(py(p)));
    return d3.group(pts, p => (p.color === undefined ? '' : String(p.color)));
  };
  geoms.forEach((geom, li) => {
    if (!isLineLike(geom.type)) return;
    for (const groupPts of groupsOf(li).values()) {
      polylines.push([...groupPts].sort((a, b) => px(a) - px(b)).map(p => [px(p), py(p)]));
    }
  });
  const placed: Box[] = [];
  const collisions = (b: Box): number => {
    const pad = { x0: b.x0 - 1, x1: b.x1 + 1, y0: b.y0 - 1, y1: b.y1 + 1 };
    let n = 0;
    for (const line of polylines) {
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1];
        const [bx, by] = line[i];
        if (segmentHitsBox(ax, ay, bx, by, pad)) n++;
      }
    }
    for (const q of placed) {
      if (b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0) n += 10;
    }
    return n;
  };

  let group: d3.Selection<SVGGElement, unknown, null, undefined> | undefined;
  geoms.forEach((geom, li) => {
    if (geom.type !== 'line' && geom.type !== 'area') return;
    // endLegend: the layer's name at its last point (IBCS UN 2.3).
    const name = endNames?.[li];
    if (!geom.endPoint && !geom.endLabel && !name) return;

    for (const [key, groupPts] of groupsOf(li)) {
      const sorted = [...groupPts].sort((a, b) => px(a) - px(b));
      const last = sorted[sorted.length - 1];
      if (!last) continue;
      const color = markColour(geom.color, key, colorScale, GEOM_DEFAULT_COLOR);
      group ??= panelG.append('g').attr('class', 'ggpbi-end-marks');

      // Where the marks go: the last point, the last point of every
      // completed calendar year (the one before the line crosses into a
      // new year), or both.
      const at = geom.endMarksAt ?? 'last';
      const targets: Array<{ i: number; final: boolean }> = [];
      if (at !== 'last') {
        for (let i = 0; i + 1 < sorted.length; i++) {
          const a = sorted[i].x;
          const b = sorted[i + 1].x;
          if (a instanceof Date && b instanceof Date && a.getFullYear() !== b.getFullYear()) {
            targets.push({ i, final: false });
          }
        }
      }
      if (at !== 'yearEnds' || name) targets.push({ i: sorted.length - 1, final: true });
      // With 'yearEnds' the line's own end carries the name and nothing else.
      const nameOnlyAtEnd = at === 'yearEnds';

      // The values of one line share one precision: 6.6M, 7.8M, 9.0M.
      const peers = targets.map(t => sorted[t.i].y).filter((v): v is number => typeof v === 'number');
      for (const { i, final } of targets) {
        const own = final ? name : undefined;
        markPoint(group, geom, color, sorted[i], sorted[i - 1], final, peers, own, own !== undefined && nameOnlyAtEnd);
      }
    }
  });
  drawBesideEnd();

  /**
   * The names right of the panel: each at the height of its last point,
   * pushed apart where two ends lie closer than a line of text, and kept
   * within the panel's height.
   */
  function drawBesideEnd(): void {
    if (besideEnd.length === 0) return;
    const step = fontSize * 1.15;
    const items = [...besideEnd].sort((a, b) => a.y - b.y);
    const ys = items.map(it => it.y);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + step);
    const top = -theme.halfLine * 2 + fontSize / 2;
    const bottom = innerHeight - fontSize / 2;
    const over = ys[ys.length - 1] - bottom;
    if (over > 0) for (let i = 0; i < ys.length; i++) ys[i] -= over;
    for (let i = ys.length - 1; i >= 0; i--) {
      const floor = i === 0 ? top : top + i * step;
      ys[i] = Math.max(ys[i], floor);
    }
    items.forEach((it, i) => {
      const label = it.g.append('text')
        .attr('class', 'ggpbi-end-label ggpbi-end-label-outside')
        .attr('x', it.x)
        .attr('y', ys[i] + fontSize * 0.35)
        .attr('text-anchor', 'start')
        .attr('font-size', `${fontSize}px`)
        .attr('font-weight', 400)
        .attr('fill', it.color);
      label.append('tspan').attr('class', 'ggpbi-end-name').text(it.text ? `${it.name} ` : it.name);
      if (it.text) label.append('tspan').attr('class', 'ggpbi-end-value').attr('font-weight', it.weight).text(it.text);
    });
  }

  /**
   * The nearest empty place for a label of w x h around (x, y): rings a
   * half line of text apart, each searched from straight above clockwise.
   * Inside the panel (up to the outer plot margin above it), clear of the
   * lines, the dots and the labels placed so far.
   */
  function nearestFree(x: number, y: number, w: number, h: number): (Box & { name: string }) | undefined {
    const top = -theme.halfLine * 2;
    // At least 2 px a ring and at most 80 rings: a tiny or broken font
    // size never turns the search into an endless loop.
    const step = Math.max(2, Number.isFinite(fontSize) ? fontSize * 0.5 : 0);
    const reach = Math.min(Math.hypot(ctx.innerWidth, innerHeight), step * 80);
    if (!Number.isFinite(reach)) return undefined;
    for (let d = step; d <= reach; d += step) {
      const n = Math.max(8, Math.round((2 * Math.PI * d) / step));
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
        const cx = x + d * Math.cos(a);
        const cy = y + d * Math.sin(a);
        const b = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2, name: 'free' };
        if (b.x0 < 0 || b.x1 > ctx.innerWidth || b.y0 < top || b.y1 > innerHeight) continue;
        if (collisions(b) === 0) return b;
      }
    }
    return undefined;
  }

  /** A thin leader from a point to its label placed away from it. */
  function drawLeader(
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    x: number, y: number, b: Box, r: number,
  ): void {
    // The leader ends at the label's edge nearest to the point.
    const ex = Math.max(b.x0, Math.min(x, b.x1));
    const ey = Math.max(b.y0, Math.min(y, b.y1));
    const len = Math.hypot(ex - x, ey - y);
    if (len <= r + fontSize * 0.5) return;
    const sx = x + ((ex - x) / len) * r;
    const sy = y + ((ey - y) / len) * r;
    g.append('line')
      .attr('class', 'ggpbi-end-leader')
      .attr('x1', sx).attr('y1', sy).attr('x2', ex).attr('y2', ey)
      .attr('stroke', theme.axisTextColor ?? '#A6A6A6')
      .attr('stroke-width', 0.5);
  }

  /** Draw one end mark: the dot and/or the value label beside it. */
  function markPoint(
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    geom: GeomConfig,
    color: string,
    point: BoundPoint,
    prev: BoundPoint | undefined,
    final: boolean,
    peers: number[],
    /** endLegend: the layer's name, written before the value. */
    name?: string,
    /** The name alone: no dot, no value (the end of a 'yearEnds' line). */
    nameOnly = false,
  ): void {
    const x = px(point);
    const y = py(point);
    const lineWidth = geom.size ?? 2;
    const r = Math.max(2.5, lineWidth * 1.4);
    if (geom.endPoint && !nameOnly) {
      g.append('circle')
        .attr('class', 'ggpbi-end-point')
        .attr('cx', x).attr('cy', y).attr('r', r)
        .attr('fill', color);
      // A dot is an obstacle for the labels that follow.
      placed.push({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    }
    if (!geom.endLabel && !name) return;

    const text = nameOnly || !geom.endLabel ? ''
      : geom.labelTemplate
        ? renderLabelTemplate(geom.labelTemplate, point, ctx.format)
        : typeof point.y === 'number'
          ? formatLikeAxis(point.y, numericTicks, ctx.yLabelFormat,
            { ...ctx.format, unit: ctx.yLabelUnit, unitSuffix: ctx.yUnitSuffix, decimals: ctx.yLabelDecimals }, peers)
          : String(point.y);
    if (!text && !name) return;

    const valueW = geom.labelTemplate || !final ? 400 : 600;
    if (outside && final && name) {
      // The name right of the line end, the value at its point as
      // everywhere else on the line.
      const gap = (geom.endPoint && !nameOnly ? r : lineWidth / 2) + fontSize * END_LABEL_GAP;
      besideEnd.push({ g, x: x + gap, y, name, text: '', color, weight: valueW });
      if (!text) return;
      name = undefined;
    }

    // The name reads in regular weight, like a legend key's text.
    const nameW = name ? name.length * fontSize * 0.58 + (text ? fontSize * 0.3 : 0) : 0;
    const w = nameW + text.length * fontSize * (geom.labelTemplate ? 0.58 : 0.62);
    const h = fontSize;
    const gap = (geom.endPoint ? r : lineWidth / 2) + fontSize * 0.35;
    // Centred over the point it stands a little higher, clear of the
    // line running into and out of the point.
    const lift = gap + fontSize * 0.25;
    const spots: Record<string, Box> = {
      centred: { x0: x - w / 2, x1: x + w / 2, y0: y - lift - h, y1: y - lift },
      above: { x0: x - w, x1: x, y0: y - gap - h, y1: y - gap },
      below: { x0: x - w, x1: x, y0: y + gap, y1: y + gap + h },
      beside: { x0: x - gap - w, x1: x - gap, y0: y - h / 2, y1: y + h / 2 },
      higher: { x0: x - w, x1: x, y0: y - gap - 2 * h, y1: y - gap - h },
      lower: { x0: x - w, x1: x, y0: y + gap + h, y1: y + gap + 2 * h },
      // Starting at the point: for a point at the left edge, where the
      // spots ending at it would run out of the panel.
      aboveRight: { x0: x, x1: x + w, y0: y - gap - h, y1: y - gap },
      belowRight: { x0: x, x1: x + w, y0: y + gap, y1: y + gap + h },
    };
    // Screen y grows downwards: dy < 0 means the line rises into the point.
    const dy = prev ? y - py(prev) : 0;
    const order = !prev || Math.abs(dy) < 0.5
      ? ['above', 'below', 'beside', 'higher', 'lower']
      : dy < 0
        ? ['above', 'beside', 'below', 'higher', 'lower']
        : ['below', 'beside', 'above', 'lower', 'higher'];
    // A year-end value is read over its point, like a column header; the
    // line's own end stays right-aligned so it never runs past the end.
    if (!final) order.unshift('centred');
    // When every spot at the end is taken (another line crosses there),
    // slide along the line to the left, above and below it — a label
    // on a reference line can stand wherever the line is free.
    const candidates: Array<Box & { name: string }> = order.map(name => ({ ...spots[name], name }));
    const [first, , third] = order.filter(n => n !== 'centred');
    for (const k of [0.5, 1, 1.5, 2, 3]) {
      const sft = w * k;
      for (const name of [first, third]) {
        const b = spots[name];
        candidates.push({ x0: b.x0 - sft, x1: b.x1 - sft, y0: b.y0, y1: b.y1, name });
      }
    }
    for (const name of ['aboveRight', 'belowRight']) candidates.push({ ...spots[name], name });
    const top = -theme.halfLine * 2;
    const inside = (b: Box) => b.x0 >= 0 && b.y0 >= top && b.y1 <= innerHeight;
    const clampInto = (b: Box & { name: string }): Box & { name: string } => {
      const dx = Math.max(0, -b.x0);
      const dy = b.y0 < top ? top - b.y0 : b.y1 > innerHeight ? Math.max(top - b.y0, innerHeight - b.y1) : 0;
      return { ...b, x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy };
    };
    let best: (Box & { name: string }) | undefined;
    let bestScore = Infinity;
    for (const b of candidates) {
      if (!inside(b)) continue;
      const score = collisions(b);
      if (score < bestScore) {
        best = b;
        bestScore = score;
        if (score === 0) break;
      }
    }
    // No free spot beside the point: the label looks for the nearest empty
    // place around it, ring by ring, and a thin leader ties it to its
    // point. Only when the panel is full it takes the first spot, moved
    // into the panel. A label never reaches up into the title or out of
    // the panel on the left.
    let free: (Box & { name: string }) | undefined;
    if (!best || bestScore > 0) free = nearestFree(x, y, w, h);
    const b = free ?? best ?? clampInto(candidates[0]);
    placed.push(b);
    if (free) drawLeader(g, x, y, free, geom.endPoint ? r : lineWidth / 2);

    const centred = b.name === 'centred' || b.name === 'free';
    const label = g.append('text')
      .attr('class', 'ggpbi-end-label')
      .attr('x', centred ? (b.x0 + b.x1) / 2 : b.x1)
      .attr('y', b.y1 - fontSize * 0.2)
      .attr('text-anchor', centred ? 'middle' : 'end')
      .attr('font-size', `${fontSize}px`)
      .attr('fill', color);
    // The chart's own end value reads as its number; a name or a
    // year-end value for context stays quiet.
    const valueWeight = valueW;
    if (!name) {
      label.attr('font-weight', valueWeight).text(text);
      return;
    }
    label.attr('font-weight', 400);
    label.append('tspan').attr('class', 'ggpbi-end-name').text(text ? `${name} ` : name);
    if (text) label.append('tspan').attr('class', 'ggpbi-end-value').attr('font-weight', valueWeight).text(text);
  }
}

/** Everything needed to render a single panel. */
export interface PanelInput {
  /** The <g> element for this panel (already translated to position). */
  panelG: d3.Selection<SVGGElement, unknown, null, undefined>;
  /** The parent <svg> (for clip-path defs). */
  svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  /** Panel dimensions (excluding margins). */
  innerWidth: number;
  innerHeight: number;
  /** Scales for this panel. */
  xScale: any;
  yScale: any;
  /** Resolved theme. */
  theme: ResolvedTheme;
  /** Color scale (ordinal). */
  colorScale?: any;
  /** Unwrapped colour scale for layers exempted from highlighting. */
  colorScaleBase?: any;
  /** Fill scale for aes.fill (bars fill by it). */
  fillScale?: (level: string) => string;
  /** Pattern scale for aes.pattern (bars and crossbars hatch by it). */
  patternScale?: (level: string) => PatternType;
  /** Geom configurations. */
  geoms: GeomConfig[];
  /** Pre-bound data per layer (same length as geoms). */
  layerData: BoundPoint[][];
  /** Per layer, the name written at its line end (`endLegend`). */
  endNames?: Array<string | undefined>;
  /**
   * Room right of the panel for those names (layout.endRoom): when set,
   * a name stands right of its last point, outside the panel.
   */
  endRoom?: number;
  /** Width left of the panel for the y tick labels; longer category names wrap. */
  yLabelRoom?: number;
  /** Left and right edge the x tick labels must stay within, from the panel's left. */
  xLabelBounds?: [number, number];
  /** Clip-path suffix for unique IDs. */
  clipSuffix?: string;
  /** Tick label format for the x axis (continuous scales only). */
  xLabelFormat?: LabelFormat;
  /** Tick label format for the y axis (continuous scales only). */
  yLabelFormat?: LabelFormat;
  /** Locale and currency for tick labels (Power BI host locale). */
  format?: FormatOptions;
  /** Date granularity for time axes; 'auto' follows the tick spacing. */
  xDateFormat?: DateFormat;
  /** Date granularity for a time y axis. */
  yDateFormat?: DateFormat;
  /**
   * Draw the x axis (ticks and labels). Facets draw it only on the outer
   * panels unless the x scale is free, like ggplot2. Default true.
   */
  showXAxis?: boolean;
  /** Draw the y axis. Default true. */
  showYAxis?: boolean;
  /** Which side the y axis sits on (ggplot2 position = "right"). */
  yPosition?: 'left' | 'right';
  /** Which side the x axis sits on (ggplot2 position = "top"). */
  xPosition?: 'bottom' | 'top';
  /**
   * Distance between the panel edge and its x axis, in px: a facet strip
   * between the top panel row and a top axis (ggplot2 strip.placement =
   * "inside"). Default 0.
   */
  xAxisOffset?: number;
  /** Fixed display units for the tick labels (Power BI display units). */
  xLabelUnit?: LabelUnit;
  yLabelUnit?: LabelUnit;
  /** Unit naming for compact labels and display units (K/M, "7,6 M", "Mio."). */
  xUnitSuffix?: UnitSuffix;
  yUnitSuffix?: UnitSuffix;
  /** Fixed decimals on every tick label (Power BI value decimal places). */
  xLabelDecimals?: number;
  yLabelDecimals?: number;
  /** Tick label colours; default the theme's axis text colour. */
  xLabelColor?: string;
  yLabelColor?: string;
  /** false = no tick labels (ggplot2 axis.text = element_blank()); ticks stay. */
  xShowLabels?: boolean;
  yShowLabels?: boolean;
  /** Fixed spacing of time-axis breaks, ggplot2's date_breaks ("6 months"). */
  xDateBreaks?: string;
  /** 'period' centres time labels over the data between two breaks. */
  xDateLabelPosition?: 'break' | 'period' | 'periodMonths';
  /** With 'periodMonths': the months have room, draw their names (periodMonthRow). */
  xPeriodMonths?: boolean;
  yDateBreaks?: string;
}

/**
 * Render a single panel: background, clip-path, grid lines, axes, and geom layers.
 *
 * Like ggplot2's draw_panel: handles one rectangular data area.
 * Axis labels, legend, and interactivity are NOT rendered here.
 */
export function renderPanel(ctx: PanelInput): void {
  const { panelG, svg, innerWidth, innerHeight, xScale, yScale, theme, colorScale, geoms, layerData } = ctx;

  // Panel background (ggplot2 grey rect behind data area)
  panelG.insert('rect', ':first-child')
    .attr('class', 'ggpbi-panel')
    .attr('width', innerWidth)
    .attr('height', innerHeight)
    .attr('fill', theme.panelFill);

  // Breaks via Wilkinson Extended algorithm (like ggplot2)
  const xBreaks = ggBreaks(xScale, theme.nBreaks, ctx.xLabelFormat,
    { ...ctx.format, dateFormat: ctx.xDateFormat, dateBreaks: ctx.xDateBreaks, unit: ctx.xLabelUnit, unitSuffix: ctx.xUnitSuffix, decimals: ctx.xLabelDecimals });
  const yBreaks = ggBreaks(yScale, theme.nBreaks, ctx.yLabelFormat,
    { ...ctx.format, dateFormat: ctx.yDateFormat, dateBreaks: ctx.yDateBreaks, unit: ctx.yLabelUnit, unitSuffix: ctx.yUnitSuffix, decimals: ctx.yLabelDecimals });

  const isBandX = typeof (xScale as any).bandwidth === 'function';
  const xTicks = isBandX ? [] : (xBreaks?.ticks ?? ((xScale as any).ticks ? (xScale as any).ticks(theme.nBreaks) : []));
  const yTicks = yBreaks?.ticks ?? ((yScale as any).ticks ? (yScale as any).ticks(theme.nBreaks) : []);

  // Minor grid lines (ggplot2 panel.grid.minor: rel(0.5) linewidth)
  const yDom = (yScale as any).domain?.() as [number, number] | undefined;
  const xDom = (xScale as any).domain?.() as [number, number] | undefined;
  // Grid switches (ggplot2 panel.grid.major.x / .y, panel.grid.minor):
  // a direction switched off loses its major and minor lines.
  const yMinor = theme.gridY && theme.gridMinor && yDom ? minorBreaks(yTicks, yDom[0], yDom[1]) : [];
  const xMinor = isBandX || !theme.gridX || !theme.gridMinor
    ? [] : (xDom ? minorBreaks(xTicks, xDom[0], xDom[1]) : []);

  for (const tick of yMinor) {
    panelG.append('line')
      .attr('class', 'ggpbi-grid-minor')
      .attr('x1', 0).attr('x2', innerWidth)
      .attr('y1', (yScale as any)(tick)).attr('y2', (yScale as any)(tick))
      .attr('stroke', theme.gridColor).attr('stroke-width', theme.baseLineSize * 0.5);
  }
  for (const tick of xMinor) {
    panelG.append('line')
      .attr('class', 'ggpbi-grid-minor')
      .attr('y1', 0).attr('y2', innerHeight)
      .attr('x1', (xScale as any)(tick)).attr('x2', (xScale as any)(tick))
      .attr('stroke', theme.gridColor).attr('stroke-width', theme.baseLineSize * 0.5);
  }

  // Major grid lines (ggplot2 panel.grid.major)
  for (const tick of theme.gridY ? yTicks : []) {
    panelG.append('line')
      .attr('class', 'ggpbi-grid')
      .attr('x1', 0).attr('x2', innerWidth)
      .attr('y1', (yScale as any)(tick)).attr('y2', (yScale as any)(tick))
      .attr('stroke', theme.gridColor).attr('stroke-width', theme.baseLineSize);
  }
  for (const tick of theme.gridX ? xTicks : []) {
    panelG.append('line')
      .attr('class', 'ggpbi-grid')
      .attr('y1', 0).attr('y2', innerHeight)
      .attr('x1', (xScale as any)(tick)).attr('x2', (xScale as any)(tick))
      .attr('stroke', theme.gridColor).attr('stroke-width', theme.baseLineSize);
  }

  // Panel clipping (ggplot2: panel.clip = TRUE — geoms don't overflow the panel)
  const clipId = nextClipId(ctx.clipSuffix ?? 'panel');
  svg.insert('defs', ':first-child').append('clipPath')
    .attr('id', clipId)
    .append('rect')
    .attr('x', 0).attr('y', 0)
    .attr('width', innerWidth)
    .attr('height', innerHeight);

  const geomClipGroup = panelG.append('g')
    .attr('class', 'ggpbi-geom-clip')
    .attr('clip-path', `url(#${clipId})`);

  // Axes (ggplot2 style: no axis line, outward ticks). An x axis at the
  // top (ggplot2 position = "top") points its ticks and labels upwards.
  const xTop = ctx.xPosition === 'top';
  const xAxis = (xTop ? d3.axisTop : d3.axisBottom)(xScale as d3.AxisScale<d3.AxisDomain>)
    .tickSize(theme.tickLength)
    .tickPadding(theme.axisTextPadding)
    .tickSizeOuter(0);
  if (xBreaks) {
    xAxis.tickValues(xBreaks.ticks as any)
      .tickFormat((_d: any, i: number) => xBreaks.labels[i] ?? '');
  } else {
    xAxis.ticks(theme.nBreaks);
  }

  const yRight = ctx.yPosition === 'right';
  const yAxis = (yRight ? d3.axisRight : d3.axisLeft)(yScale as d3.AxisScale<d3.AxisDomain>)
    .tickSize(theme.tickLength)
    .tickPadding(theme.axisTextPadding)
    .tickSizeOuter(0);
  if (yBreaks) {
    yAxis.tickValues(yBreaks.ticks as any)
      .tickFormat((_d: any, i: number) => yBreaks.labels[i] ?? '');
  } else {
    yAxis.ticks(theme.nBreaks);
  }

  // A hidden axis still contributes its breaks to the grid above; only
  // the ticks and labels stay off (facet panels that share the axis).
  const xAxisOffset = ctx.xAxisOffset ?? 0;
  const xAxisGroup = panelG.append('g')
    .attr('class', 'ggpbi-axis-x')
    .attr('transform', `translate(0,${xTop ? -xAxisOffset : innerHeight + xAxisOffset})`)
    .call(xAxis);
  if (ctx.showXAxis === false) xAxisGroup.remove();
  else if ((ctx.xDateLabelPosition === 'period' || ctx.xDateLabelPosition === 'periodMonths') && xBreaks && xBreaks.ticks[0] instanceof Date) {
    placePeriodLabels(xAxisGroup, xScale, xBreaks.ticks as Date[], ctx.layerData,
      { ...ctx.format, dateFormat: ctx.xDateFormat, dateBreaks: ctx.xDateBreaks }, xTop,
      theme.axisGroupLines ? theme : undefined,
      ctx.xDateLabelPosition === 'periodMonths' && ctx.xPeriodMonths === true ? theme.axisTextSize : undefined);
  }

  // d3 stamps font-family="sans-serif" on every axis; the theme's family wins.
  xAxisGroup.attr('font-family', theme.fontFamily);
  xAxisGroup.selectAll('text')
    .style('font-size', `${theme.axisTextSize}px`)
    .style('fill', ctx.xLabelColor ?? theme.axisTextColor);
  xAxisGroup.selectAll('.tick line')
    .style('stroke', theme.axisTickColor);
  // ggplot2 draws no axis line unless the theme asks (axis.line.x).
  if (theme.axisLineX) {
    xAxisGroup.select('.domain')
      .style('stroke', theme.ink)
      .style('stroke-width', `${Math.max(1, theme.baseLineSize * 2)}px`);
  } else {
    xAxisGroup.select('.domain').style('display', 'none');
  }
  // IBCS: the category axis is the zero line. With values on both sides
  // of zero the line leaves the panel bottom for y = 0, and the tick
  // labels go with it (theme axisLineAtZero; EX 1.1-2).
  let zeroAxisY: number | undefined;
  if (theme.axisLineX && theme.axisLineAtZero && !xTop && ctx.showXAxis !== false) {
    const zeroY = zeroInside(yScale);
    zeroAxisY = zeroY;
    if (zeroY !== undefined) {
      xAxisGroup.select('.domain').style('display', 'none');
      panelG.append('line')
        .attr('class', 'ggpbi-axis-x-zero')
        .attr('x1', 0).attr('x2', innerWidth)
        .attr('y1', zeroY).attr('y2', zeroY)
        .style('stroke', theme.ink)
        .style('stroke-width', `${Math.max(1, theme.baseLineSize * 2)}px`);
    }
  }
  // Bars (categories down y, values along x): the category axis is the
  // upright line at zero, so the line under the panel goes.
  if (theme.axisLineX && theme.axisLineAtZero) {
    const zeroX = barsZeroX(ctx);
    if (zeroX !== undefined) {
      xAxisGroup.select('.domain').style('display', 'none');
      panelG.append('line')
        .attr('class', 'ggpbi-axis-y-zero')
        .attr('x1', zeroX).attr('x2', zeroX)
        .attr('y1', 0).attr('y2', innerHeight)
        .style('stroke', theme.ink)
        .style('stroke-width', `${Math.max(1, theme.baseLineSize * 2)}px`);
    }
  }
  // Labels off: the period labels and their group lines go with the tick labels.
  if (ctx.xShowLabels === false) xAxisGroup.selectAll('.tick text, .ggpbi-period-label, .ggpbi-axis-group-line').remove();

  const yAxisGroup = panelG.append('g')
    .attr('class', 'ggpbi-axis-y')
    .attr('font-family', theme.fontFamily)
    .call(yAxis);
  if (yRight) yAxisGroup.attr('transform', `translate(${innerWidth},0)`);
  if (ctx.showYAxis === false) yAxisGroup.remove();

  yAxisGroup.selectAll('text')
    .style('font-size', `${theme.axisTextSize}px`)
    .style('fill', ctx.yLabelColor ?? theme.axisTextColor);
  yAxisGroup.selectAll('.tick line')
    .style('stroke', theme.axisTickColor);
  if (theme.axisLineY) {
    yAxisGroup.select('.domain')
      .style('stroke', theme.ink)
      .style('stroke-width', `${Math.max(1, theme.baseLineSize * 2)}px`);
  } else {
    yAxisGroup.select('.domain').style('display', 'none');
  }
  if (ctx.yShowLabels === false) yAxisGroup.selectAll('.tick text').remove();

  // Group separators read the unbroken labels, so they come first.
  if (theme.axisGroupLines && ctx.showXAxis !== false && ctx.xShowLabels !== false) {
    drawGroupLines(xAxisGroup, xScale, theme, xTop);
  }
  fitCategoryNames(yAxisGroup, ctx, theme);
  // A tick label with a line break ("Jan\n2026") draws as stacked lines.
  breakTickLines(xAxisGroup, xTop ? 'top' : 'bottom');
  if (zeroAxisY !== undefined) labelsAtZero(xAxisGroup, zeroAxisY, ctx, theme);
  breakTickLines(yAxisGroup, 'side');

  if (isBandX && theme.axisTextOverlap !== 'rotate') keepNamesInside(xAxisGroup, ctx, theme);

  // Label overlap handling (ggplot2 strategy)
  if (theme.axisTextOverlap === 'hide') {
    applyOverlapCheck(xAxisGroup, 'x', theme.axisTextSize);
    applyOverlapCheck(yAxisGroup, 'y', theme.axisTextSize);
  } else if (theme.axisTextOverlap === 'rotate') {
    // Rotated labels run away from the panel: down-left under it, up-right
    // above a top axis.
    xAxisGroup.selectAll('text')
      .attr('transform', 'rotate(-45)')
      .style('text-anchor', xTop ? 'start' : 'end')
      .attr('dx', xTop ? '0.5em' : '-0.5em')
      .attr('dy', xTop ? '0em' : '0.25em');
  }

  // Render each geom layer inside clipped group (via scene builders)
  // Layer-level error recovery: a failing layer is skipped instead of crashing the whole chart
  // Repel text layers coordinate through shared per-panel state: labels
  // avoid earlier layers' labels and the positions of point-layer marks.
  const valuesOf = (key: 'x' | 'y') => () => layerData.flatMap(pts => pts.map(p => p[key]));
  const repelShared: PanelSharedState = {
    repelPlaced: [],
    repelAnchors: [],
    fillScale: ctx.fillScale,
    patternScale: ctx.patternScale,
    patternInk: theme.ink,
    format: ctx.format,
    valueText: {
      x: axisValueText(xScale, xTicks, valuesOf('x'), ctx.xLabelFormat, {
        ...ctx.format, dateFormat: ctx.xDateFormat, unit: ctx.xLabelUnit, unitSuffix: ctx.xUnitSuffix,
        decimals: ctx.xLabelDecimals,
      }),
      y: axisValueText(yScale, yTicks, valuesOf('y'), ctx.yLabelFormat, {
        ...ctx.format, dateFormat: ctx.yDateFormat, unit: ctx.yLabelUnit, unitSuffix: ctx.yUnitSuffix,
        decimals: ctx.yLabelDecimals,
      }),
    },
  };
  // Every layer builds its scene first; outside labels then make way for
  // the marks of the other layers (label-avoid.ts), and only then is
  // anything drawn.
  const built: Array<{
    li: number; geom: GeomConfig; nudge: { x: number; y: number };
    layerGroup: d3.Selection<SVGGElement, unknown, null, undefined>; nodes: SceneNode[];
  }> = [];
  for (let li = 0; li < geoms.length; li++) {
    const geom = geoms[li];
    const layerBound = layerData[li] ?? [];
    const layerGroup = geomClipGroup.append('g')
      .attr('class', `ggpbi-layer-${geom.type}`)
      .attr('data-layer', li)
      .attr('role', 'list')
      .attr('aria-label', 'Data points');
    // position_nudge: the whole layer moves by one constant offset.
    const nudge = layerNudgePx(geom, xScale, yScale);
    if (nudge.x !== 0 || nudge.y !== 0) layerGroup.attr('transform', `translate(${nudge.x},${nudge.y})`);

    try {
      const sceneBuilder = sceneBuilders[geom.type];
      // Layers exempted from highlighting use the unwrapped colour scale.
      const layerColorScale = (geom as any).highlight === false
        ? (ctx.colorScaleBase ?? colorScale)
        : colorScale;
      if (geom.type === 'point') {
        const xo = bandOffset(xScale);
        const yo = bandOffset(yScale);
        for (const bp of layerBound) {
          const px = xScale(bp.x) + xo + nudge.x;
          const py = yScale(bp.y) + yo + nudge.y;
          if (Number.isFinite(px) && Number.isFinite(py)) {
            repelShared.repelAnchors.push({ x: px, y: py });
          }
        }
      }
      const nodes = sceneBuilder(layerBound, xScale, yScale, geom, layerColorScale, innerWidth, innerHeight, repelShared);
      built.push({ li, geom, layerGroup, nodes, nudge });
    } catch (err) {
      console.warn(`ggpbi: layer ${li} (${geom.type}) failed to render, skipping.`, err);
      layerGroup.append('text')
        .attr('class', 'ggpbi-layer-error')
        .attr('x', innerWidth / 2)
        .attr('y', innerHeight / 2)
        .attr('text-anchor', 'middle')
        .attr('fill', theme.axisTextColor)
        .attr('font-size', `${theme.axisTextSize}px`)
        .attr('opacity', 0.6)
        .text(`Layer "${geom.type}" failed`);
    }
  }

  makeWayForOutsideLabels(built, innerWidth, innerHeight);
  for (const { geom, layerGroup, nodes, li } of built) {
    try {
      renderSceneNodes(layerGroup, nodes);
      // Bars that show their selection by colour carry it for Selection.
      const selectedFill = (geom as { selectedFill?: string }).selectedFill;
      if (selectedFill) layerGroup.selectAll('.ggpbi-bar').attr('data-selected-fill', selectedFill);
    } catch (err) {
      console.warn(`ggpbi: layer ${li} (${geom.type}) failed to render, skipping.`, err);
    }
  }

  drawEndMarks(ctx, yTicks);

  // High contrast: add visible strokes on bars and points, and on the
  // solid share a selection in another visual draws over a bar or bin.
  if (theme.isHighContrast) {
    panelG.selectAll(`.ggpbi-bar, rect.${CROSS_HIGHLIGHT_SHARE_CLASS}`)
      .attr('stroke', theme.ink)
      .attr('stroke-width', theme.highContrastStrokeWidth);
    panelG.selectAll('.ggpbi-point')
      .attr('stroke', theme.ink)
      .attr('stroke-width', theme.highContrastStrokeWidth);
  }
}

/**
 * Outside value labels (vjust / hjust 'outside') move further out, away
 * from their own column or bar, where another layer draws: a line, a
 * point, a second series' bars or labels. Layers run in drawing order;
 * a label that moved is an obstacle for the labels of later layers.
 */
function makeWayForOutsideLabels(
  built: Array<{ li: number; geom: GeomConfig; nodes: SceneNode[]; nudge: { x: number; y: number } }>,
  innerWidth: number,
  innerHeight: number,
): void {
  const outsideLayers = built.filter(b => b.geom.type === 'text'
    && ((b.geom as { vjust?: unknown }).vjust === 'outside' || (b.geom as { hjust?: unknown }).hjust === 'outside'));
  if (outsideLayers.length === 0) return;
  const bounds = { x0: -0.5, x1: innerWidth + 0.5, y0: -0.5, y1: innerHeight + 0.5 };
  const obstaclesBy = new Map(built.map(b => [b.li, obstaclesOf(b.nodes, b.nudge)]));
  for (const layer of outsideLayers) {
    const others = built.filter(b => b.li !== layer.li).flatMap(b => obstaclesBy.get(b.li) ?? []);
    const vertical = (layer.geom as { vjust?: unknown }).vjust === 'outside';
    layer.nodes = placeOutsideLabels(layer.nodes, vertical, others, bounds, layer.nudge);
    // Moved labels are what later layers see.
    obstaclesBy.set(layer.li, obstaclesOf(layer.nodes, layer.nudge));
  }
}

/**
 * How far a group line reaches past the axis into the panel: as high as
 * a label standing above the axis (IBCS Figure EX 1.1-2).
 */
function groupLineRise(theme: Pick<ResolvedTheme, 'axisTextPadding' | 'axisTextSize'>): number {
  return theme.axisTextPadding + 0.71 * theme.axisTextSize;
}

/**
 * A short line beside every tick label that starts a group — one with a
 * second line ("Jan\n2026") — on a category axis: from the axis through
 * both label lines, halfway between this band and the one before it. The
 * first band needs none: nothing precedes it. This is the separator
 * between two years on a month axis.
 */
function drawGroupLines(
  axis: d3.Selection<SVGGElement, unknown, null, undefined>,
  xScale: any,
  theme: ResolvedTheme,
  top: boolean,
): void {
  if (typeof xScale.bandwidth !== 'function' || typeof xScale.step !== 'function') return;
  const domain = xScale.domain() as unknown[];
  const gap = (xScale.step() - xScale.bandwidth()) / 2;
  const lines = Math.max(2, ...domain.map(v => String(v).split('\n').length));
  const length = theme.tickLength + theme.axisTextPadding + lines * TICK_LINE_HEIGHT * theme.axisTextSize;
  domain.forEach((value, i) => {
    if (i === 0 || !String(value).includes('\n')) return;
    const x = (xScale(value) as number) - gap;
    axis.append('line')
      .attr('class', 'ggpbi-axis-group-line')
      .attr('x1', x).attr('x2', x)
      .attr('y1', top ? groupLineRise(theme) : -groupLineRise(theme)).attr('y2', top ? -length : length)
      .style('stroke', theme.ink)
      .style('stroke-width', `${Math.max(1, theme.baseLineSize)}px`);
  });
}

/**
 * The category labels at the zero line (IBCS EX 1.1-2): the x axis moves
 * up to y = 0, and a category whose columns point down has its label
 * above the axis, the same gap off it, so no label stands on a column.
 */
function labelsAtZero(
  axis: d3.Selection<SVGGElement, unknown, null, undefined>,
  zeroY: number,
  ctx: PanelInput,
  theme: PanelInput['theme'],
): void {
  const reach = columnReach(ctx.geoms, ctx.layerData);
  // Columns on both sides of zero at one category: no free spot at the
  // line, the names stay below the panel.
  if (namesBelowPanel(reach)) return;
  axis.attr('transform', `translate(0,${zeroY})`);
  const fs = theme.axisTextSize;
  const pad = theme.axisTextPadding;
  yearsBelowPanel(axis, zeroY, reach, ctx, fs);
  // Month names over period labels (periodMonths): one per month, the
  // columns of that month decide; the year row stays below the axis.
  axis.selectAll<SVGTextElement, unknown>('.ggpbi-period-month').each(function () {
    const el = d3.select(this);
    const start = Number(el.attr('data-period-start'));
    const end = Number(el.attr('data-period-end'));
    let r: Reach | undefined;
    for (const [k, v] of reach) {
      const t = Number(k.slice(1));
      if (k[0] !== 'd' || !(t >= start && t < end)) continue;
      r = r ? [Math.min(r[0], v[0]), Math.max(r[1], v[1])] : [...v];
    }
    if (!pointsDown(r)) return;
    const lastBaseline = Number(el.attr('y') ?? 0) + 0.71 * fs;
    el.classed('ggpbi-axis-label-above', true)
      .attr('transform', `translate(0,${-(pad + lastBaseline)})`);
  });
  axis.selectAll<SVGGElement, unknown>('.tick').each(function (d) {
    if (!pointsDown(reach.get(categoryKey(d)))) return;
    const text = d3.select(this).select<SVGTextElement>('text');
    if (text.empty()) return;
    const lines = Math.max(1, text.selectAll('tspan').size());
    // Below the axis the first baseline sits at tick + gap + 0.71 em; the
    // last line's baseline goes the gap above it.
    const lastBaseline = theme.tickLength + pad + 0.71 * fs + (lines - 1) * TICK_LINE_HEIGHT * fs;
    text.attr('class', 'ggpbi-axis-label-above')
      .attr('transform', `translate(0,${-(pad + lastBaseline)})`);
    d3.select(this).select('line').style('display', 'none');
  });
}

/**
 * Tick labels written over several lines ("Jan\n2026", the month with the
 * year under it): one tspan per line. A bottom axis reads downwards from
 * the tick, a top axis grows upwards towards it, a y axis centres the
 * block on its tick.
 */
function breakTickLines(axis: d3.Selection<SVGGElement, unknown, null, undefined>, side: 'bottom' | 'top' | 'side'): void {
  axis.selectAll<SVGTextElement, unknown>('.tick text').each(function () {
    const text = this.textContent ?? '';
    if (!text.includes('\n')) return;
    const lines = text.split('\n');
    const el = d3.select(this);
    if (el.attr('data-level') === null) el.attr('data-level', text);
    const x = el.attr('x') ?? '0';
    const first = side === 'bottom' ? 0.71
      : side === 'top' ? -(lines.length - 1) * TICK_LINE_HEIGHT
      : 0.32 - ((lines.length - 1) * TICK_LINE_HEIGHT) / 2;
    el.text(null).attr('dy', null);
    lines.forEach((line, i) => {
      el.append('tspan')
        .attr('x', x)
        .attr('dy', `${i === 0 ? first : TICK_LINE_HEIGHT}em`)
        .text(line);
    });
  });
}

/**
 * Years at the zero line would lie on a column that points down: then the
 * year row goes below the panel, and the lines between the years with it.
 */
function yearsBelowPanel(
  axis: d3.Selection<SVGGElement, unknown, null, undefined>,
  zeroY: number,
  reach: Map<string, Reach>,
  ctx: PanelInput,
  fontSize: number,
): void {
  const years = axis.selectAll<SVGTextElement, unknown>('.ggpbi-period-label:not(.ggpbi-period-month)');
  const at = [...reach]
    .filter(([k]) => k[0] === 'd')
    .map(([k, r]) => ({ px: Number(ctx.xScale(new Date(Number(k.slice(1))))), down: r[0] < 0 }))
    .filter(c => Number.isFinite(c.px))
    .sort((a, b) => a.px - b.px);
  let step = Infinity;
  for (let i = 1; i < at.length; i++) if (at[i].px > at[i - 1].px) step = Math.min(step, at[i].px - at[i - 1].px);
  const half = Number.isFinite(step) ? step / 2 : 0;
  const covered = years.nodes().some(el => {
    const w = textWidthPx(el.textContent ?? '', fontSize);
    const x = Number(el.getAttribute('x'));
    const x0 = el.getAttribute('text-anchor') === 'start' ? x : x - w / 2;
    return at.some(c => c.down && c.px + half > x0 && c.px - half < x0 + w);
  });
  if (!covered) return;
  // The month names stay at the line, so the years take the first row.
  const month = axis.select<SVGTextElement>('.ggpbi-period-month');
  const firstRow = month.empty() ? undefined : Number(month.attr('y'));
  years.each(function () {
    const shift = ctx.innerHeight - zeroY - (firstRow === undefined ? 0 : Number(this.getAttribute('y')) - firstRow);
    d3.select(this).attr('transform', `translate(0,${shift})`);
  });
  axis.selectAll('.ggpbi-axis-group-line').attr('y2', ctx.innerHeight - zeroY + TICK_LINE_HEIGHT * fontSize);
}

/** Where bars (values along x) have their zero line; undefined without bars or zero. */
function barsZeroX(ctx: PanelInput): number | undefined {
  if (typeof ctx.yScale?.bandwidth !== 'function' || typeof ctx.xScale?.bandwidth === 'function') return undefined;
  const hasBars = ctx.geoms.some((g, i) => (g.type === 'bar' || g.type === 'col') && (ctx.layerData[i]?.length ?? 0) > 0);
  if (!hasBars) return undefined;
  const [a, b] = ctx.xScale.domain() as unknown[];
  if (typeof a !== 'number' || typeof b !== 'number' || Math.min(a, b) > 0 || Math.max(a, b) < 0) return undefined;
  const px = ctx.xScale(0);
  return Number.isFinite(px) ? px : undefined;
}

/**
 * Category names wider than the room left of the panel wrap at spaces, as
 * many lines as their band holds; what still does not fit ends in "…", with
 * the full name as tooltip. `data-level` keeps the name for clicks.
 */
function fitCategoryNames(
  axis: d3.Selection<SVGGElement, unknown, null, undefined>,
  ctx: PanelInput,
  theme: ResolvedTheme,
): void {
  const room = ctx.yLabelRoom;
  if (room === undefined || !(room > 0) || typeof ctx.yScale?.bandwidth !== 'function') return;
  const fs = theme.axisTextSize;
  const maxLines = Math.max(1, Math.floor(Number(ctx.yScale.step?.() ?? ctx.yScale.bandwidth()) / (TICK_LINE_HEIGHT * fs)));
  const fits = (t: string) => textWidthPx(t, fs) <= room;
  axis.selectAll<SVGGElement, unknown>('.tick').each(function () {
    const text = d3.select(this).select<SVGTextElement>('text');
    const name = text.empty() ? '' : text.text();
    if (name.split('\n').every(fits)) return;
    const lines: string[] = [];
    for (const part of name.split('\n')) {
      let cur = '';
      for (const word of part.split(/ +/)) {
        const next = cur ? `${cur} ${word}` : word;
        if (cur && !fits(next)) { lines.push(cur); cur = word; } else cur = next;
      }
      lines.push(cur);
    }
    const shown = lines.length > maxLines
      ? [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ')]
      : lines;
    const cut = shown.map(line => {
      if (fits(line)) return line;
      let n = line.length;
      while (n > 1 && !fits(`${line.slice(0, n)}…`)) n--;
      return `${line.slice(0, n).trimEnd()}…`;
    });
    text.text(cut.join('\n')).attr('data-level', name);
    if (cut.some((l, i) => l !== shown[i])) d3.select(this).append('title').text(name);
  });
}

/** The outer category names under the panel move in where they would leave the chart. */
function keepNamesInside(
  axis: d3.Selection<SVGGElement, unknown, null, undefined>,
  ctx: PanelInput,
  theme: ResolvedTheme,
): void {
  const bounds = ctx.xLabelBounds;
  if (!bounds) return;
  axis.selectAll<SVGGElement, unknown>('.tick').each(function (d) {
    const text = d3.select(this).select<SVGTextElement>('text');
    if (text.empty()) return;
    const spans = text.selectAll<SVGTSpanElement, unknown>('tspan');
    const lines = spans.empty() ? [text.text()] : spans.nodes().map(n => n.textContent ?? '');
    const half = Math.max(...lines.map(l => textWidthPx(l, theme.axisTextSize))) / 2;
    const px = Number(ctx.xScale(d)) + bandOffset(ctx.xScale);
    // 2 px of air: the width is an estimate.
    const dx = Math.max(0, bounds[0] + 2 - (px - half)) - Math.max(0, px + half - (bounds[1] - 2));
    if (!Number.isFinite(dx) || dx === 0 || 2 * half > bounds[1] - bounds[0]) return;
    if (spans.empty()) text.attr('dx', dx); else spans.attr('dx', dx);
  });
}
