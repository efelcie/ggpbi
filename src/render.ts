import { writeValueLabels } from './value-labels';
import * as d3 from 'd3';
import { PlotSpec, DataPoint, AesMapping, GeomConfig, PlotOptions, ScaleType, AxisScaleConfig } from './types';
import { bindData, type BoundPoint } from './bind-data';
import { createScale, createSizeScale, type BandScaleOptions } from './scales';
import { extendedBreaks, formatBreaksAs } from './breaks';
import { layoutFacetGrid, facetDims, parseRowAxes } from './facet-layout';
import { Tooltip, attachTooltip, attachPbiTooltip } from './tooltip';
import { Selection } from './selection';
import { hasCrossHighlight } from './cross-highlight';
import { CrossHighlightLook } from './cross-highlight-look';
import { resolveLook } from './mark-look';
import { inferScaleLevel } from './auto-geom';
import { renderLegend, resolveJustification, legendContentSize, legendGridOf } from './legend';
import { renderPanel } from './panel';
import { renderCodeView } from './code-view';
import { markRows, RowIndex, sourceRowsOf, type SelectBy, type SeriesAes } from './mark-rows';
import {
  buildPlot,
  mergeAes,
  parseScaleConfig,
  applyExpandAndLimits,
  expandBandOptions,
  isFixedExpand,
  applyHighlightToBindings,
  applyLayerFilter,
  boundExtent,
  positionLayer,
  textPadSides,
  roomForNamesAbove,
  standsOnZero,
  isMissingValue,
  estimateTextWidth,
  AXIS_TICK_PADDING,
  isBlankLabel,
  titleLineHeight,
  captionLineHeight,
  titleRuns,
  type BuiltPlot,
  periodMonthRow,
} from './pipeline';

export interface Margin {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

// ---------------------------------------------------------------------------
// Interactivity (DOM-only — stays in render.ts)
// ---------------------------------------------------------------------------

/**
 * Make legend entries and categorical axis labels clickable: a click
 * toggle-selects every row of that group (shift-click adds it), a
 * re-click stably clears. Continuous/time axes stay non-interactive —
 * a numeric tick is a scale position, not a data group.
 */
function wireGroupToggles(
  svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
  spec: PlotSpec,
  data: DataPoint[],
  selection: Selection,
): void {
  const wire = (
    sel: d3.Selection<d3.BaseType, unknown, d3.BaseType, unknown>,
    rowsFor: (el: Element) => DataPoint[],
  ) => {
    sel
      .style('pointer-events', 'all')
      .style('cursor', 'pointer')
      .on('click.ggpbi-group', function (event: MouseEvent) {
        // Rows counted before the pipeline (counted bars in Power BI)
        // stand for the source rows they recorded.
        const rows = rowsFor(this as Element).flatMap(r => sourceRowsOf(r) ?? [r]);
        if (rows.length === 0) return;
        event.stopPropagation();
        selection.toggleValueGroup(rows, event.shiftKey);
      });
  };

  // Legend entries → all rows of that colour (or fill, or pattern) group
  for (const aes of ['color', 'fill', 'pattern'] as const) {
    const field = spec.aes[aes];
    if (!field) continue;
    wire(svg.selectAll(`.ggpbi-legend[data-aes="${aes}"] .ggpbi-legend-entry`), (el) => {
      const label = el.getAttribute('data-label');
      return label == null ? [] : data.filter(d => String(d[field]) === label);
    });
  }

  // Period labels on a time axis → all rows inside that period
  if (spec.aes.x) {
    const xField = spec.aes.x;
    wire(svg.selectAll('.ggpbi-axis-x .ggpbi-period-label'), (el) => {
      const lo = Number(el.getAttribute('data-period-start'));
      const hi = Number(el.getAttribute('data-period-end'));
      return data.filter(d => {
        const v = d[xField];
        const t = v instanceof Date ? v.getTime() : NaN;
        return t >= lo && t < hi;
      });
    });
  }

  // Categorical axis tick labels → all rows of that category
  for (const [axisClass, field] of [
    ['.ggpbi-axis-x', spec.aes.x],
    ['.ggpbi-axis-y', spec.aes.y],
  ] as const) {
    if (!field) continue;
    if (inferScaleLevel(data, field) !== 'categorical') continue;
    wire(svg.selectAll(`${axisClass} .tick text`), (el) => {
      // A wrapped or shortened name carries its level (panel.ts).
      const label = el.getAttribute('data-level') ?? (el.textContent ?? '').trim();
      return label === '' ? [] : data.filter(d => String(d[field]) === label);
    });
  }
}

/** The facet fields of a spec: a mark stands only for rows of its panel. */
function facetFieldsOf(spec: PlotSpec): string[] {
  const f = spec.facet;
  return [f?.wrap, f?.row, f?.col, spec.aes.facetRow, spec.aes.facetCol]
    .filter((v): v is string => typeof v === 'string' && v !== '');
}

/**
 * What a clicked mark stands for: its row, its series or its category
 * (`data-select`, written by the scene renderer), resolved against the
 * source rows with its own layer's aesthetics (`data-layer`).
 */
function markRowsResolver(spec: PlotSpec, sourceRows: DataPoint[]) {
  const facetFields = facetFieldsOf(spec);
  // One index for every mark of the chart: each field combination is
  // grouped once, not scanned per mark.
  const index = new RowIndex(sourceRows);
  return (el: Element, d: unknown): DataPoint[] => {
    const datum = (d && typeof d === 'object' && 'datum' in d) ? (d as { datum: DataPoint }).datum : undefined;
    if (!datum) return [];
    const select = (el.getAttribute('data-select') ?? 'row') as SelectBy;
    const by = el.getAttribute('data-select-aes')?.split(',') as SeriesAes[] | undefined;
    const li = Number(el.closest('[data-layer]')?.getAttribute('data-layer'));
    const layer = Number.isInteger(li) ? spec.layers[li] : undefined;
    const aes = layer ? mergeAes(spec.aes, layer.aes ?? layer.geom.aes ?? {}) : spec.aes;
    return markRows(select, datum, { rows: sourceRows, aes, facetFields, index }, by);
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Is this a paint value (not unset, none or transparent)? */
const isPaint = (v: string | null): boolean => v != null && v !== 'none' && v !== 'transparent';

/**
 * Points always win the pointer. Series marks (lines, areas, bands,
 * boxes, violins) may be drawn above points — a trend band over a
 * scatter, a box over its jitter — and would swallow their clicks and
 * tooltips. So their click targets move into one transparent layer at
 * the bottom of each panel: a line's hit path, and an unpainted twin of
 * each filled shape. The visible series marks let the pointer through;
 * their targets forward clicks and right-clicks to them, so selection
 * and styling still work on the marks you see.
 */
function sinkSeriesTargets(svg: d3.Selection<SVGSVGElement, unknown, null, undefined>): void {
  svg.selectAll<SVGGElement, unknown>('.ggpbi-geom-clip').each((_d, i, nodes) => {
    const clip = nodes[i];
    const series = Array.from(clip.querySelectorAll('[data-select]'))
      .filter((el) => el.getAttribute('data-select') !== 'row' && !el.classList.contains('ggpbi-hit'));
    if (series.length === 0) return;
    const hitLayer = clip.ownerDocument.createElementNS(SVG_NS, 'g');
    hitLayer.setAttribute('class', 'ggpbi-hit-layer');
    clip.insertBefore(hitLayer, clip.firstChild);

    for (const mark of series as SVGElement[]) {
      mark.style.pointerEvents = 'none';
      const targets: SVGElement[] = [];
      // A thin line: its hit path, drawn right after it.
      const next = mark.nextElementSibling as SVGElement | null;
      if (next?.classList.contains('ggpbi-hit')) {
        next.setAttribute('pointer-events', 'stroke');
        targets.push(next);
      }
      // A filled shape (area, band, violin, box): an unpainted twin.
      if (mark.tagName.toLowerCase() === 'g' || isPaint(mark.getAttribute('fill'))) {
        const twin = mark.cloneNode(true) as SVGElement;
        for (const el of [twin, ...Array.from(twin.querySelectorAll('*'))] as SVGElement[]) {
          // An unpainted copy, not a mark: no class (nothing counts or
          // styles it as one), no selection or accessibility attributes.
          el.removeAttribute('class');
          el.removeAttribute('data-select');
          el.removeAttribute('data-select-aes');
          el.removeAttribute('tabindex');
          el.removeAttribute('role');
          el.removeAttribute('aria-label');
          el.style.removeProperty('opacity');
          for (const paint of ['fill', 'stroke']) {
            if (isPaint(el.getAttribute(paint))) el.setAttribute(paint, 'transparent');
          }
        }
        twin.setAttribute('class', 'ggpbi-hit');
        twin.setAttribute('pointer-events', 'all');
        targets.push(twin);
      }
      for (const t of targets) {
        t.style.cursor = 'pointer';
        hitLayer.appendChild(t);
        for (const type of ['click', 'contextmenu'] as const) {
          t.addEventListener(type, (ev) => {
            ev.stopPropagation();
            ev.preventDefault();
            mark.dispatchEvent(new MouseEvent(type, {
              bubbles: true, cancelable: true,
              shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, altKey: ev.altKey,
              clientX: ev.clientX, clientY: ev.clientY,
            }));
          });
        }
      }
    }
  });
}

/** Wire up tooltips, selection, and drill-down handlers. */
function wireInteractivity(
  svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
  container: HTMLElement,
  spec: PlotSpec,
  data: DataPoint[],
  sourceRows: DataPoint[] = data,
): { tooltip?: Tooltip; selection?: Selection } {
  let tooltip: Tooltip | undefined;
  let selection: Selection | undefined;
  // What each mark stands for — one resolver (and one row index) for
  // clicks and for the cross-highlight look.
  const rowsOf = markRowsResolver(spec, sourceRows);

  if (spec.tooltip?.enabled !== false) {
    const interactive = svg.selectAll(
      '.ggpbi-point, .ggpbi-bar, .ggpbi-layer-text text'
    ).style('pointer-events', 'all');

    if (spec.tooltipService) {
      attachPbiTooltip(interactive as any, spec.tooltipService, spec.aes);
    } else {
      tooltip = new Tooltip(container, spec.tooltip, spec.aes);
      attachTooltip(interactive as any, data, tooltip);
    }
  }

  if (spec.selection?.enabled !== false) {
    selection = new Selection(spec.selection);
    // Every mark that names what it stands for is clickable: points,
    // bars, labels, lines, areas, boxes, violins, bins (#321). The SVG
    // root is pointer-events: none, so single-row marks opt back in on
    // their whole shape (a hollow point too); series marks get their
    // targets in a layer below every point (sinkSeriesTargets).
    svg.selectAll('[data-select="row"]').style('pointer-events', 'all');
    sinkSeriesTargets(svg);
    const interactiveElements = svg.selectAll('[data-select]:not(.ggpbi-hit)');
    selection.attach(interactiveElements as any, rowsOf);
    selection.attachKeyboard(svg as any);
    selection.attachBackgroundClear(container);
    // Right-clicking empty plot area opens the host menu for the visual.
    selection.attachBackgroundContextMenu(svg as any);
    // Legend entries and axis labels select source rows: on a stat chart
    // (histogram, counted bars) the drawn rows carry no selection ids.
    wireGroupToggles(svg, spec, sourceRows, selection);
  }

  // A selection made in another Power BI visual. On dashboards there is
  // no Selection object; the look is painted directly.
  if (hasCrossHighlight(sourceRows)) {
    const look = new CrossHighlightLook(svg.node()!, rowsOf, resolveLook(spec.selection));
    if (selection) selection.setCrossHighlight(look);
    else look.paint();
  }

  if (spec.drilldown?.enabled !== false && spec.drilldown?.onDrill) {
    svg.selectAll('.ggpbi-point, .ggpbi-bar, .ggpbi-layer-text text')
      .on('dblclick', (event: MouseEvent, d: unknown) => {
        event.stopPropagation();
        const datum = (d && typeof d === 'object' && 'datum' in d) ? (d as { datum: DataPoint }).datum : d;
        spec.drilldown!.onDrill!(datum as DataPoint);
      });
  }

  return { tooltip, selection };
}

// ---------------------------------------------------------------------------
// SVG creation (DOM-only)
// ---------------------------------------------------------------------------

function createSvg(
  container: HTMLElement,
  built: BuiltPlot,
) {
  container.replaceChildren();

  const computedPos = container.ownerDocument?.defaultView?.getComputedStyle(container).position;
  if (!computedPos || computedPos === 'static') {
    container.style.position = 'relative';
  }

  const { width, height, margin } = built.layout;
  const chartLabel = [built.spec.xLabel, built.spec.yLabel].filter(Boolean).join(' vs ') || 'Chart';

  const svg = d3.select(container)
    .append('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('class', 'ggpbi-visual')
    .attr('role', 'img')
    .attr('aria-label', chartLabel)
    .style('pointer-events', 'none')
    // Every text inherits the theme's family (ggplot2 base_family).
    .style('font-family', built.theme.fontFamily);

  const g = svg.append('g')
    .attr('transform', `translate(${margin.left},${margin.top})`);

  return { svg, g };
}

/** The axis options a panel takes from the scale configs. */
function axisOptions(xCfg: AxisScaleConfig, yCfg: AxisScaleConfig) {
  return {
    // Each axis takes only its own sides: 'top' on y or 'right' on x is
    // nothing ggplot2 offers, and draws the default side.
    yPosition: yCfg.position === 'right' ? 'right' as const : 'left' as const,
    xPosition: xCfg.position === 'top' ? 'top' as const : 'bottom' as const,
    xLabelUnit: xCfg.labelUnit,
    yLabelUnit: yCfg.labelUnit,
    xUnitSuffix: xCfg.unitSuffix,
    yUnitSuffix: yCfg.unitSuffix,
    xLabelDecimals: xCfg.labelDecimals,
    yLabelDecimals: yCfg.labelDecimals,
    xLabelColor: xCfg.labelColor,
    yLabelColor: yCfg.labelColor,
    xShowLabels: xCfg.showLabels,
    yShowLabels: yCfg.showLabels,
    xDateBreaks: xCfg.dateBreaks,
    xDateLabelPosition: xCfg.dateLabelPosition,
    yDateBreaks: yCfg.dateBreaks,
  };
}

// ---------------------------------------------------------------------------
// Faceting (DOM layout + per-cell scales)
// ---------------------------------------------------------------------------

function renderFaceted(
  g: d3.Selection<SVGGElement, unknown, null, undefined>,
  svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
  built: BuiltPlot,
): void {
  const { spec, data, theme, scales } = built;
  const { innerWidth, innerHeight } = built.layout;
  const facet = spec.facet!;
  const rowField = facet.row;
  const colField = facet.col;

  // facet_wrap: one variable wrapped row-major into a roughly square grid;
  // takes precedence over row/col. Levels sort like ggplot2 factor levels
  // and come from every row, so a level only one layer has values for
  // still gets its panel.
  const wrapField = facet.wrap;
  const { wrapLevels, rowLevels, colLevels, nRows, nCols } =
    facetDims(facet, data as Array<Record<string, unknown>>);
  const showStrips = facet.strips !== false;
  const yRight = parseScaleConfig(spec.scales?.y).position === 'right';

  // Parse scale configs for per-cell scale creation
  const xCfg = parseScaleConfig(spec.scales?.x);
  const yCfg = parseScaleConfig(spec.scales?.y);
  const { xType, yType } = scales;
  const geoms = spec.layers.map(l => l.geom);

  // Band scale options (reuse from global scale training)
  const xBandOpts = (xType === 'ordinal' || xType === 'category')
    ? expandBandOptions(xCfg)
    : undefined;

  // --- 1. Cells: the rows and per-layer bindings of every panel ------------
  interface Cell {
    r: number;
    c: number;
    label: { wrap?: string; row: string; col: string };
    rows: DataPoint[];
    layerData: BoundPoint[][];
  }
  const cells: Cell[] = [];
  for (let r = 0; r < nRows; r++) {
    for (let c = 0; c < nCols; c++) {
      const wrapVal = wrapField ? wrapLevels[r * nCols + c] : undefined;
      if (wrapField && wrapVal === undefined) continue; // trailing empty cell
      const rowVal = rowLevels[r];
      const colVal = colLevels[c];
      const rows = data.filter(d => {
        if (wrapField) return String((d as any)[wrapField]) === wrapVal;
        const okRow = !rowField || String((d as any)[rowField]) === rowVal;
        const okCol = !colField || String((d as any)[colField]) === colVal;
        return okRow && okCol;
      });
      // Each layer with its own aesthetics, row filter and position
      // adjustment — the same steps as the unfaceted pipeline.
      let layerData = spec.layers.map(layer => {
        if (rows.length === 0) return [];
        const mergedAes = mergeAes(spec.aes, layer.aes ?? layer.geom.aes);
        const cellRows = applyLayerFilter(rows, layer.geom, mergedAes, spec.scales);
        const bound = bindData(cellRows, mergedAes);
        if (spec.aes.size) {
          const facetSizeScale = createSizeScale(data, spec.aes.size);
          for (const bp of bound) {
            if (bp.size != null) bp.size = facetSizeScale(Number(bp.size));
          }
        }
        return positionLayer(bound, layer.geom, spec);
      });
      layerData = applyHighlightToBindings(layerData, spec);
      cells.push({ r, c, label: { wrap: wrapVal, row: rowVal, col: colVal }, rows, layerData });
    }
  }
  // Numbers at the marks written for reading, with the same decimals in
  // every panel (theme groupedLabels).
  if (theme.groupedLabels) {
    writeValueLabels(cells.map(cell => cell.layerData), geoms, spec.format)
      .forEach((layerData, i) => { cells[i].layerData = layerData; });
  }

  // --- 2. Scales ---------------------------------------------------------------
  // A continuous value axis trains on every layer's own values: the bars of
  // layer 2 and the dashed reference of layer 3 count, not just the global
  // y — and a panel where layer 1 is blank still gets a scale.
  const isContinuous = (t: ScaleType) => t === 'linear' || t === 'log' || t === 'sqrt';
  const freshContinuous = (t: ScaleType): any =>
    t === 'log' ? d3.scaleLog() : t === 'sqrt' ? d3.scaleSqrt() : d3.scaleLinear();

  const trainValueScale = (
    axis: 'x' | 'y',
    type: ScaleType,
    scope: Cell[],
    range: [number, number],
    cfg: ReturnType<typeof parseScaleConfig>,
    padPx: number,
  ): any => {
    const bindings = scope.flatMap(cell => cell.layerData);
    const layerGeoms = scope.flatMap(() => geoms);
    const ext = boundExtent(bindings, layerGeoms, axis, false, type)
      ?? boundExtent(cells.flatMap(cell => cell.layerData), cells.flatMap(() => geoms), axis, false, type)
      ?? [0, 1];
    // Bars and areas stand on zero: the baseline joins the domain before the
    // one expansion and stays on the panel edge, as in the unfaceted pipeline.
    const onZero = type !== 'log' && bindings.some((pts, i) => standsOnZero(layerGeoms[i], axis)
      && pts.some(p => !isMissingValue(p[axis]) && Number.isFinite(Number(p[axis]))));
    const trained: [number, number] = onZero ? [Math.min(ext[0], 0), Math.max(ext[1], 0)] : ext;
    // A single value widens in applyExpandAndLimits, the ggplot2 way
    // (± 0.05, the value in the middle of the panel).
    const scale = freshContinuous(type).domain(trained).range(range);
    // A fixed x expansion (halfStep, none) replaces the geoms' room. Text
    // labels reach out by their own size, measured in this panel's scale.
    const expand = axis === 'x' ? cfg.expand : undefined;
    const [textLo, textHi] = textPadSides(layerGeoms, bindings, axis, type,
      Math.abs(range[1] - range[0]), trained, theme.axisTextSize);
    const pads: [number, number] = [Math.max(padPx, textLo), Math.max(padPx, textHi)];
    applyExpandAndLimits(scale, type, cfg, pads, expand,
      isFixedExpand(expand) ? bindings.flatMap(pts => pts.map(p => p.x)) : undefined, onZero);
    if (axis === 'y') roomForNamesAbove(scale, type, layerGeoms, bindings, spec, theme);
    return scale;
  };

  // A discrete axis takes its levels from the plot's field; a panel where
  // that field is empty (a free scale over a layer that maps its own
  // field) takes them from what the layers bound there.
  const makeDiscreteScale = (
    axis: 'x' | 'y',
    rows: DataPoint[],
    type: ScaleType,
    range: [number, number],
    scope: Cell[],
    bandOpts?: BandScaleOptions,
  ): any => {
    const field = spec.aes[axis]!;
    if (rows.some(d => !isMissingValue(d[field]))) return createScale(rows, field, type, range, bandOpts);
    const bound = scope.flatMap(cell => cell.layerData.flat())
      .filter(p => !isMissingValue(p[axis]))
      .map(p => ({ [field]: p[axis] }) as DataPoint);
    return createScale(bound.length > 0 ? bound : rows, field, type, range, bandOpts);
  };

  // Both axes alike: a continuous one trains on every layer's bound values
  // (the layers' own x or y count, not just the plot's field), a discrete
  // one on its levels — per panel when the scale is free.
  const makeXScale = (cell: Cell, range: [number, number]): any => {
    const scope = facet.freeX ? [cell] : cells;
    if (isContinuous(xType)) {
      return trainValueScale('x', xType, scope, range, xCfg, built.geomPadPx.x);
    }
    const rows = facet.freeX ? cell.rows : data;
    const scale = makeDiscreteScale('x', rows, xType, range, scope, xBandOpts);
    applyExpandAndLimits(scale, xType, xCfg, built.geomPadPx.x, xCfg.expand,
      isFixedExpand(xCfg.expand) ? rows.map(d => d[spec.aes.x!]) : undefined);
    return scale;
  };
  const makeYScale = (cell: Cell, range: [number, number]): any => {
    const scope = facet.freeY ? [cell] : cells;
    if (isContinuous(yType)) {
      return trainValueScale('y', yType, scope, range, yCfg, built.geomPadPx.y);
    }
    const scale = makeDiscreteScale('y', facet.freeY ? cell.rows : data, yType, range, scope);
    applyExpandAndLimits(scale, yType, yCfg, built.geomPadPx.y);
    return scale;
  };

  // --- 3. Layout -------------------------------------------------------------
  // The y-axis room of a column is its widest tick label, estimated from
  // the same breaks and formatter the panel will draw.
  const yLabelWidth = (cell: Cell): number => {
    // element_blank(): no labels, no room.
    if (yCfg.showLabels === false) return 0;
    const scale = makeYScale(cell, [100, 0]);
    let labels: string[];
    if (typeof scale.bandwidth === 'function') {
      labels = (scale.domain() as unknown[]).map(String);
    } else if (yType === 'time') {
      labels = ['MMMMMM'];
    } else {
      const [lo, hi] = (scale.domain() as unknown[]).map(Number);
      const ticks = Number.isFinite(lo) && Number.isFinite(hi) && lo !== hi
        ? extendedBreaks(lo, hi, theme.nBreaks).filter(t => t >= lo && t <= hi)
        : [];
      labels = formatBreaksAs(ticks, yCfg.labels,
        { ...spec.format, unit: yCfg.labelUnit, unitSuffix: yCfg.unitSuffix, decimals: yCfg.labelDecimals });
    }
    return labels.reduce((w, l) => Math.max(w, estimateTextWidth(l, theme.axisTextSize)), 0);
  };
  const outerCol = yRight ? nCols - 1 : 0;
  const rowAxes = (facet.rowAxes ?? []).map(parseRowAxes);
  const colLabelWidth: number[] = Array.from({ length: nCols }, () => 0);
  for (const cell of cells) {
    if (cell.c === outerCol || facet.freeY || rowAxes[cell.r]?.y) {
      colLabelWidth[cell.c] = Math.max(colLabelWidth[cell.c], yLabelWidth(cell));
    }
  }
  const tickRoom = theme.tickLength + theme.axisTextPadding;
  const yTickRoom = yCfg.showLabels === false ? theme.tickLength : tickRoom;
  // What the outer margin already holds for column 0's tick labels: all of
  // it except the plot margin and the y-axis title strip.
  const reservedLeft = built.layout.yAxisRoom ?? 0;
  const present = new Set(cells.map(cell => `${cell.r},${cell.c}`));
  // ggplot2 strip: the strip text (rel(0.8)) with 0.8 × half_line above and below.
  const stripH = Math.round(theme.axisTextSize + 1.6 * theme.halfLine);
  const grid = layoutFacetGrid({
    nRows,
    nCols,
    present: (r, c) => present.has(`${r},${c}`),
    innerWidth,
    innerHeight,
    freeX: !!facet.freeX,
    freeY: !!facet.freeY,
    stripAbove: r => showStrips && (!!wrapField || (!!colField && r === 0)),
    stripRight: showStrips && !wrapField && !!rowField,
    yAxisSide: yRight ? 'right' : 'left',
    xAxisSide: xCfg.position === 'top' ? 'top' : 'bottom',
    rowAxes,
    heights: facet.heights,
    widths: facet.widths,
    yAxisWidth: c => colLabelWidth[c] + yTickRoom,
    reservedLeft,
    metrics: {
      strip: stripH,
      xAxis: xCfg.showLabels === false
        ? Math.round(theme.tickLength)
        : Math.round(tickRoom + theme.axisTextSize * 1.2),
      spacing: theme.halfLine,
      // Free x scales label both edges of every panel: leave room so the
      // last tick of one panel and the first of the next do not collide.
      ...(facet.freeX && { colSpacing: theme.halfLine + theme.axisTextSize * 2 }),
    },
  });
  const cellAt = new Map(cells.map(cell => [`${cell.r},${cell.c}`, cell]));

  // --- 4. Draw ---------------------------------------------------------------
  const stripText = (
    parent: d3.Selection<SVGGElement, unknown, null, undefined>,
    cls: string,
    x: number,
    y: number,
    text: string,
    rotate = false,
  ): void => {
    const t = parent.append('text')
      .attr('class', cls)
      .attr('x', x)
      .attr('y', y)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .style('font-size', `${theme.axisTextSize}px`)
      .style('fill', theme.axisTextColor)
      .text(text);
    if (rotate) t.attr('transform', `rotate(90,${x},${y})`);
  };

  for (const pos of grid) {
    const cell = cellAt.get(`${pos.r},${pos.c}`)!;
    const facetG = g.append('g')
      .attr('class', 'ggpbi-facet')
      .attr('transform', `translate(${pos.x},${pos.y})`);

    // Strips: above the panel for wrap and grid columns, right of the last
    // column for grid rows — where ggplot2 puts them.
    if (showStrips && wrapField) {
      stripText(facetG, 'ggpbi-facet-strip-wrap', pos.width / 2, -stripH / 2, cell.label.wrap!);
    }
    if (showStrips && !wrapField && colField && pos.r === 0) {
      stripText(facetG, 'ggpbi-facet-strip-col', pos.width / 2, -stripH / 2, cell.label.col);
    }
    if (showStrips && !wrapField && rowField && pos.c === nCols - 1) {
      stripText(facetG, 'ggpbi-facet-strip-row', pos.width + stripH / 2, pos.height / 2, cell.label.row, true);
    }

    const panelG = facetG.append('g').attr('class', 'ggpbi-facet-panel');
    renderPanel({
      panelG, svg, innerWidth: pos.width, innerHeight: pos.height,
      xScale: makeXScale(cell, [0, pos.width]),
      yScale: makeYScale(cell, [pos.height, 0]),
      theme, colorScale: scales.color, colorScaleBase: scales.colorBase, fillScale: scales.fill,
      patternScale: scales.pattern,
      geoms, layerData: cell.layerData, endNames: built.endNames,
      clipSuffix: `facet-${pos.r}-${pos.c}`,
      xLabelFormat: xCfg.labels,
      yLabelFormat: yCfg.labels,
      format: spec.format,
      xDateFormat: xCfg.dateLabels,
      yDateFormat: yCfg.dateLabels,
      ...axisOptions(xCfg, yCfg),
      xPeriodMonths: periodMonthRow(spec, theme),
      showXAxis: pos.showXAxis,
      showYAxis: pos.showYAxis,
      xAxisOffset: pos.xAxisOffset,
    });
  }
}

// ---------------------------------------------------------------------------
// Axis labels + legend (DOM-only)
// ---------------------------------------------------------------------------

function renderLabelsAndLegend(
  g: d3.Selection<SVGGElement, unknown, null, undefined>,
  built: BuiltPlot,
): void {
  const { spec, theme, layout, legend } = built;
  const { innerWidth, innerHeight } = layout;
  const legendRoom = layout.legendRoom ?? { top: 0, right: legend.width, bottom: 0, left: 0 };

  // Subtitle: what the plot actually does, above the panel. Resolved in
  // buildPlot (explicit string, or generated for 'auto'/'always').
  const subtitle = built.subtitleText;
  // An x axis at the top (ggplot2 position = "top") sits between the
  // subtitle and the panel: its labels, then its title above them.
  const xTopRoom = layout.xAxisRoomTop ?? 0;
  // Title: its lines at the very top, left-aligned with the panel
  // (ggplot2 labs(title =)); **bold** runs as ggtext's element_markdown().
  if (built.titleRuns && built.titleRuns.length > 0) {
    const lineHeight = titleLineHeight(theme);
    const top = -layout.margin.top + (layout.titleTop ?? 0);
    // plot.title.position = "plot": from the plot's left margin, past the
    // y axis labels; otherwise from the panel's left edge.
    const x = theme.config.titlePosition === 'plot'
      ? -layout.margin.left + (layout.titleTop ?? 0)
      : 0;
    const titleG = g.append('g').attr('class', 'ggpbi-title');
    built.titleRuns.forEach((runs, i) => {
      const text = titleG.append('text')
        .attr('class', 'ggpbi-title-line')
        .attr('x', x)
        .attr('y', top + lineHeight * i + theme.plotTitleSize)
        .attr('text-anchor', 'start')
        .attr('font-size', `${theme.plotTitleSize}px`)
        .attr('fill', theme.ink);
      for (const run of runs) {
        const span = text.append('tspan').text(run.text);
        if (run.bold) span.attr('font-weight', 'bold');
      }
    });
  }
  // Footnote: its lines at the very bottom, left-aligned like the title
  // (ggplot2 labs(caption =), IBCS UN 2.5), in the ink colour; **bold** runs.
  if (built.captionLines && built.captionLines.length > 0) {
    const lineHeight = captionLineHeight(theme);
    const top = innerHeight + layout.margin.bottom - (layout.captionRoom ?? 0) + theme.halfLine;
    const x = theme.config.titlePosition === 'plot'
      ? -layout.margin.left + (layout.titleTop ?? theme.margin.top)
      : 0;
    const captionG = g.append('g').attr('class', 'ggpbi-caption');
    built.captionLines.forEach((line, i) => {
      const text = captionG.append('text')
        .attr('class', 'ggpbi-caption-line')
        .attr('x', x)
        .attr('y', top + lineHeight * i + theme.plotCaptionSize)
        .attr('text-anchor', 'start')
        .attr('font-size', `${theme.plotCaptionSize}px`)
        .attr('fill', theme.ink);
      for (const run of titleRuns(line)) {
        const span = text.append('tspan').text(run.text);
        if (run.bold) span.attr('font-weight', 'bold');
      }
    });
  }
  if (subtitle) {
    g.append('text')
      .attr('class', 'ggpbi-subtitle')
      .attr('x', 0)
      .attr('y', xTopRoom > 0 ? -(xTopRoom + theme.halfLine * 3) : -theme.halfLine)
      .attr('text-anchor', 'start')
      .attr('font-size', `${theme.plotCaptionSize}px`)
      .attr('fill', theme.axisTextColor)
      .text(subtitle);
  }

  if (spec.xLabel && !isBlankLabel(spec.xLabel)) {
    const xTop = parseScaleConfig(spec.scales?.x).position === 'top';
    // At the top the title mirrors the bottom one: as far above the panel
    // as it would sit below it (axis.title.x.top).
    const y = xTop
      ? -(xTopRoom + theme.halfLine * 2 - theme.axisTitleMargin - theme.axisTitleSize * 0.75)
      : innerHeight + layout.margin.bottom - (layout.captionRoom ?? 0) - legendRoom.bottom - theme.axisTitleMargin;
    g.append('text')
      .attr('class', 'ggpbi-axis-label-x')
      .attr('x', innerWidth / 2)
      .attr('y', y)
      .attr('text-anchor', 'middle')
      .attr('font-size', `${theme.axisTitleSize}px`)
      .attr('fill', theme.ink)
      .text(spec.xLabel);
  }

  // A right-hand y axis (ggplot2 position = "right") puts its title on the
  // right, reading top to bottom like axis.title.y.right.
  const yRight = parseScaleConfig(spec.scales?.y).position === 'right';
  // The names at the line ends stand between the panel and the legend.
  const endRoom = layout.endRoom ?? 0;
  const rightAxisRoom = yRight ? layout.margin.right - legendRoom.right - endRoom - theme.halfLine * 2 : 0;
  if (spec.yLabel && !isBlankLabel(spec.yLabel)) {
    const title = g.append('text')
      .attr('class', 'ggpbi-axis-label-y')
      .attr('text-anchor', 'middle')
      .attr('font-size', `${theme.axisTitleSize}px`)
      .attr('fill', theme.ink)
      .text(spec.yLabel);
    if (yRight) {
      const x = innerWidth + rightAxisRoom - theme.axisTitleSize * 0.2;
      title.attr('transform', `translate(${x},${innerHeight / 2}) rotate(90)`)
        .attr('x', 0)
        .attr('y', 0);
    } else {
      title.attr('transform', 'rotate(-90)')
        .attr('x', -innerHeight / 2)
        .attr('y', -(layout.margin.left - legendRoom.left) + theme.axisTitleSize + theme.axisTitleMargin);
    }
  }

  // In the end room (no names there) the legend starts right at the panel.
  const legendX = innerWidth + rightAxisRoom + (layout.legendInEndRoom ? 0 : endRoom);
  const showLegend = spec.showLegend !== false;
  // A legend from layer labels has an empty title: drawn without one.
  const legendTitle = legend.title ?? spec.aes.color;
  if (showLegend && legend.entries.length > 0 && legendTitle !== undefined) {
    const title = legendTitle;
    const geoms = spec.layers.map(l => l.geom);
    const aes = legend.aes ?? 'color';
    const side = spec.legendPosition ?? 'right';
    // guide_legend(nrow, ncol, byrow): the same grid for every guide.
    const grid = legendGridOf(spec);
    if (side === 'right') {
      // Past the right-hand axis when there is one.
      const height = renderLegend(g, legend.entries, title, geoms, theme, legendX, { aes, grid });
      // A Fill guide for another field than Color goes underneath, then
      // a Pattern guide for a field of its own.
      let offsetY = height;
      if (legend.fill && legend.fill.entries.length > 0) {
        const top = offsetY + theme.legendTextSize;
        offsetY = top + renderLegend(g, legend.fill.entries, legend.fill.title, geoms, theme,
          legendX, { aes: 'fill', grid, offsetY: top });
      }
      if (legend.pattern && legend.pattern.entries.length > 0) {
        renderLegend(g, legend.pattern.entries, legend.pattern.title, geoms, theme, legendX,
          { aes: 'pattern', grid, offsetY: offsetY + theme.legendTextSize });
      }
    } else if (side === 'left') {
      renderLegend(g, legend.entries, title, geoms, theme, innerWidth,
        { aes, grid, at: { x: -layout.margin.left + theme.halfLine * 2, y: 0 } });
    } else if (side === 'top' || side === 'bottom') {
      // A row of keys (or nrow rows), left-aligned with the panel, in the
      // room the layout kept above the panel (and subtitle) or below the
      // x title.
      const y = side === 'top'
        ? -layout.margin.top + (layout.titleRoom ?? 0) + theme.halfLine * 2
        : innerHeight + layout.margin.bottom - (layout.captionRoom ?? 0) - legendRoom.bottom;
      renderLegend(g, legend.entries, title, geoms, theme, innerWidth,
        { aes, grid, direction: 'horizontal', at: { x: 0, y } });
    } else {
      // Inside the panel (ggplot2 legend.position = "inside"): the box's
      // justification point sits on the anchor, legend.position.inside or
      // the justification itself; legend.background keeps marks behind it.
      const [jx, jy] = resolveJustification(spec.legendJustification);
      const [ax, ay] = spec.legendPositionInside ?? [jx, jy];
      const size = legendContentSize(legend.entries, title, theme, 'vertical', grid);
      const pad = theme.halfLine;
      const boxW = size.width + pad * 2;
      const boxH = size.height + pad * 2;
      const left = ax * innerWidth - jx * boxW;
      const top = (1 - ay) * innerHeight - (1 - jy) * boxH;
      renderLegend(g, legend.entries, title, geoms, theme, innerWidth,
        { aes, grid, at: { x: left + pad, y: top + pad }, background: true });
    }
  }
}

// ---------------------------------------------------------------------------
// Main render — thin orchestrator
// ---------------------------------------------------------------------------

export interface PlotResult {
  svg: SVGSVGElement;
  tooltip?: Tooltip;
  selection?: Selection;
}

/**
 * Render a chart from a PlotSpec.
 *
 * Pipeline: PlotSpec → buildPlot() → DOM rendering
 */
export function renderWithState(
  container: HTMLElement,
  spec: PlotSpec,
  margin?: Margin
): PlotResult {
  // 1. Pure data pipeline (no DOM)
  const built = buildPlot(spec, margin);

  // 2. Create SVG
  const { svg, g } = createSvg(container, built);

  // 3. Empty data → return empty SVG
  if (built.data.length === 0) {
    return { svg: svg.node()! };
  }

  // 4. Render panels
  const facet = built.spec.facet;
  if (facet?.row || facet?.col || facet?.wrap) {
    renderFaceted(g, svg, built);
  } else {
    renderPanel({
      panelG: g, svg,
      innerWidth: built.layout.innerWidth,
      innerHeight: built.layout.innerHeight,
      xScale: built.scales.x,
      yScale: built.scales.y,
      theme: built.theme,
      colorScale: built.scales.color,
      colorScaleBase: built.scales.colorBase,
      fillScale: built.scales.fill,
      patternScale: built.scales.pattern,
      geoms: built.spec.layers.map(l => l.geom),
      layerData: built.layers.map(l => l.data),
      endNames: built.endNames,
      endRoom: built.layout.endRoom,
      // Room for the category names: left of the panel, and from edge to
      // edge of the plot under it.
      yLabelRoom: (built.layout.yAxisRoom ?? 0) > 0
        ? built.layout.yAxisRoom! - built.theme.tickLength - built.theme.axisTextPadding : undefined,
      xLabelBounds: [
        -built.layout.margin.left + (built.layout.legendRoom?.left ?? 0),
        built.layout.innerWidth + built.layout.margin.right - (built.layout.legendRoom?.right ?? 0),
      ],
      xLabelFormat: parseScaleConfig(built.spec.scales?.x).labels,
      yLabelFormat: parseScaleConfig(built.spec.scales?.y).labels,
      format: built.spec.format,
      xDateFormat: parseScaleConfig(built.spec.scales?.x).dateLabels,
      yDateFormat: parseScaleConfig(built.spec.scales?.y).dateLabels,
      ...axisOptions(parseScaleConfig(built.spec.scales?.x), parseScaleConfig(built.spec.scales?.y)),
      xPeriodMonths: periodMonthRow(built.spec, built.theme),
    });
  }

  // 5. Labels + Legend
  renderLabelsAndLegend(g, built);

  // 6. Interactivity
  const { tooltip, selection } = wireInteractivity(svg, container, built.spec, built.data, spec.data ?? built.data);

  // 7. Debug view: the code behind the chart, overlaid so the plot keeps
  // its size. Last, so it sits above the marks.
  if (built.codeText) {
    const dock = spec.codeEdit?.dockHost;
    if (dock) {
      // Advanced edit: the editor is a docked pane beside the chart, not
      // an overlay on top of it.
      dock.replaceChildren();
      renderCodeView(dock, built.codeText, built.theme, {
        ...(spec.codeEdit ?? {}),
        syntax: spec.codeSyntax ?? 'ggpbi',
        docked: true,
      });
    } else {
      renderCodeView(container, built.codeText, built.theme, {
        ...(spec.codeEdit ?? {}),
        syntax: spec.codeSyntax ?? 'ggpbi',
      });
    }
  }

  return { svg: svg.node()!, tooltip, selection };
}

// ---------------------------------------------------------------------------
// Public API overloads
// ---------------------------------------------------------------------------

/** Render with flat parameters (geoms auto-wrapped as layers) */
export function render(
  container: HTMLElement,
  data: DataPoint[],
  aes: AesMapping,
  geoms: GeomConfig[],
  options?: PlotOptions,
): SVGSVGElement;
/** Render with PlotSpec */
export function render(
  container: HTMLElement,
  spec: PlotSpec,
  margin?: Margin,
): SVGSVGElement;
export function render(
  container: HTMLElement,
  dataOrSpec: DataPoint[] | PlotSpec,
  aesOrMargin?: AesMapping | Margin,
  geoms?: GeomConfig[],
  options?: PlotOptions,
): SVGSVGElement {
  if (Array.isArray(dataOrSpec)) {
    const spec: PlotSpec = {
      data: dataOrSpec,
      aes: aesOrMargin as AesMapping,
      layers: geoms!.map(g => ({ geom: g })),
      ...options,
    };
    return renderWithState(container, spec).svg;
  }
  return renderWithState(container, dataOrSpec, aesOrMargin as Margin).svg;
}
