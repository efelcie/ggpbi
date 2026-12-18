import type { RangeGeomConfig } from '../types';
import type { BoundPoint } from '../bind-data';
import type { LineNode, RectNode, NodeStyle, MarkValueText, PanelSharedState } from '../scene-types';
import { patternFillFor } from '../pattern';
import { GEOM_DEFAULT_COLOR, PLAIN_VALUE_TEXT, continuousBandPx, linetypeToDasharray, markColour } from './util';

// ---------------------------------------------------------------------------
// Interval Scene Builder — geom_linerange / geom_errorbar / geom_crossbar
// ---------------------------------------------------------------------------

const isNum = (v: unknown): boolean => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/**
 * Compute interval geometry as SceneNodes.
 *
 * Orientation follows ggplot2: vertical when ymin/ymax are mapped,
 * horizontal when only xmin/xmax are. A row without both ends is skipped
 * (ggplot2 drops it with a warning).
 *
 * The thickness of caps and boxes is `width` of the category band on a
 * discrete axis — the same width a bar of that `width` has, so a crossbar
 * lies exactly over a bar — and of ggplot2's resolution() on a continuous
 * axis.
 */
export function rangeToScene(
  points: BoundPoint[],
  xScale: any,
  yScale: any,
  config: RangeGeomConfig,
  colorScale?: any,
  innerWidth?: number,
  fillScale?: (level: string) => string,
  valueText: MarkValueText = PLAIN_VALUE_TEXT,
  /** The pattern scale and default stripe colour (aes.pattern; crossbars only). */
  pattern?: Pick<PanelSharedState, 'patternScale' | 'patternInk'>,
): Array<LineNode | RectNode> {
  if (points.length === 0) return [];
  const kind = config.type;
  const horizontal = !points.some(d => d.ymin != null || d.ymax != null)
    && points.some(d => d.xmin != null || d.xmax != null);

  // The category axis carries the position; the value axis the interval.
  const catScale = horizontal ? yScale : xScale;
  const valScale = horizontal ? xScale : yScale;
  const lo = (d: BoundPoint) => (horizontal ? d.xmin : d.ymin);
  const hi = (d: BoundPoint) => (horizontal ? d.xmax : d.ymax);
  const mid = (d: BoundPoint) => (horizontal ? d.x : d.y);
  const cat = (d: BoundPoint) => (horizontal ? d.y : d.x);

  const rows = points.filter(d => isNum(lo(d)) && isNum(hi(d)));
  if (rows.length === 0) return [];

  const isBand = typeof catScale.bandwidth === 'function';
  const widthFraction = config.width ?? 0.9;
  // One position per distinct category value, as for bars.
  const firstOfCat = new Map<string, BoundPoint>();
  for (const d of rows) if (!firstOfCat.has(String(cat(d)))) firstOfCat.set(String(cat(d)), d);
  const catPositions = [...firstOfCat.values()]
    .map(d => Number(catScale(cat(d))))
    .filter(Number.isFinite);
  const fallbackPx = innerWidth ? (innerWidth / Math.max(1, catPositions.length)) * 0.8 : 20;
  const thickness = isBand
    ? catScale.bandwidth() * widthFraction
    : Math.max(1, continuousBandPx(catPositions, fallbackPx) * widthFraction);
  const centreOf = (d: BoundPoint): number => {
    const p = Number(catScale(cat(d)));
    return isBand ? p + catScale.bandwidth() / 2 : p;
  };

  const lineWidth = config.size ?? (kind === 'crossbar' ? 0.5 : 1);
  const fatten = config.fatten ?? 2.5;
  const defaultColor = config.color ?? GEOM_DEFAULT_COLOR;
  const defaultAlpha = config.alpha ?? 1;
  const dasharray = linetypeToDasharray(config.linetype);

  // A horizontal or vertical segment along the interval, at offset `t`
  // across it (t = 0 the centre line).
  const seg = (
    d: BoundPoint, cls: string, c: number, v1: number, v2: number, style: NodeStyle,
  ): LineNode => (horizontal
    ? { type: 'line', class: cls, select: 'row', x1: v1, y1: c, x2: v2, y2: c, style, data: d }
    : { type: 'line', class: cls, select: 'row', x1: c, y1: v1, x2: c, y2: v2, style, data: d });
  const across = (
    d: BoundPoint, cls: string, c: number, v: number, style: NodeStyle,
  ): LineNode => (horizontal
    ? { type: 'line', class: cls, select: 'row', x1: v, y1: c - thickness / 2, x2: v, y2: c + thickness / 2, style, data: d }
    : { type: 'line', class: cls, select: 'row', x1: c - thickness / 2, y1: v, x2: c + thickness / 2, y2: v, style, data: d });

  const nodes: Array<LineNode | RectNode> = [];
  for (const d of rows) {
    const c = centreOf(d);
    const v1 = Number(valScale(Number(lo(d))));
    const v2 = Number(valScale(Number(hi(d))));
    if (![c, v1, v2].every(Number.isFinite)) continue;

    const colour = markColour(config.color, d.color, colorScale, defaultColor);
    const opacity = d.alpha ?? defaultAlpha;
    const ariaLabel = `${valueText.x(cat(d) as never)}: ${horizontal ? valueText.x(lo(d) as never) : valueText.y(lo(d) as never)} – ${horizontal ? valueText.x(hi(d) as never) : valueText.y(hi(d) as never)}`;
    const stroke: NodeStyle = {
      stroke: colour, strokeWidth: lineWidth, opacity,
      ...(dasharray && { strokeDasharray: dasharray }),
    };

    if (kind === 'crossbar') {
      const hasFill = d.fill !== undefined && d.fill !== null && !!fillScale;
      const fill = hasFill ? fillScale!(String(d.fill)) : (config.fill ?? 'none');
      const box: NodeStyle = { fill, opacity };
      // aes(pattern): stripes over the box fill (over nothing for fill = NA).
      const hatch = patternFillFor(d, config, pattern?.patternScale, pattern?.patternInk);
      if (hatch) box.pattern = hatch;
      if (lineWidth > 0) {
        box.stroke = colour;
        box.strokeWidth = lineWidth;
        if (dasharray) box.strokeDasharray = dasharray;
      }
      const a = Math.min(v1, v2);
      const len = Math.abs(v2 - v1);
      nodes.push(horizontal
        ? { type: 'rect', class: 'ggpbi-crossbar', select: 'row', x: a, y: c - thickness / 2, width: len, height: thickness, style: box, aria: { role: 'listitem', tabindex: '0', label: ariaLabel }, data: d }
        : { type: 'rect', class: 'ggpbi-crossbar', select: 'row', x: c - thickness / 2, y: a, width: thickness, height: len, style: box, aria: { role: 'listitem', tabindex: '0', label: ariaLabel }, data: d });
      // The middle line at y: only where y is a number and fatten draws it.
      const m = mid(d);
      if (fatten > 0 && isNum(m)) {
        const vm = Number(valScale(Number(m)));
        if (Number.isFinite(vm)) {
          nodes.push(across(d, 'ggpbi-crossbar-middle', c, vm,
            { stroke: colour, strokeWidth: Math.max(lineWidth, 0.5) * fatten, opacity }));
        }
      }
      continue;
    }

    const line = seg(d, `ggpbi-${kind}`, c, v1, v2, stroke);
    line.aria = { role: 'listitem', tabindex: '0', label: ariaLabel };
    nodes.push(line);
    if (kind === 'errorbar') {
      nodes.push(across(d, 'ggpbi-errorbar-cap', c, v1, stroke));
      nodes.push(across(d, 'ggpbi-errorbar-cap', c, v2, stroke));
    }
  }
  return nodes;
}
