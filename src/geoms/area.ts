import * as d3 from 'd3';
import { AreaGeomConfig } from '../types';
import { BoundPoint } from '../bind-data';
import type { PathNode, NodeStyle } from '../scene-types';
import { sortByX, groupByColor, bandOffset, filterNA, GEOM_DEFAULT_COLOR, linetypeToDasharray, markColour } from './util';
import { HIT_WIDTH } from '../scene-types';
import { highlightRuns, sharePath, shareDot } from './shares';

// ---------------------------------------------------------------------------
// Area Scene Builder — pure geometry computation, no DOM
// ---------------------------------------------------------------------------

/**
 * Compute area geometry as SceneNodes.
 *
 * Pure function: BoundPoint[] + scales + config → PathNode[].
 * One PathNode per color group. No DOM. Testable without JSDOM.
 */
export function areaToScene(
  points: BoundPoint[],
  xScale: any,
  yScale: any,
  config: AreaGeomConfig,
  colorScale?: any,
): PathNode[] {
  // One NaN coordinate makes the browser drop the entire <path>, so the
  // whole area would silently vanish — filter like the other geoms do.
  const areaPoints = filterNA(points, config.naRm, 'geom_area');
  if (areaPoints.length === 0) return [];

  const defaultAlpha = config.alpha ?? 0.3;
  const defaultColor = config.color ?? GEOM_DEFAULT_COLOR;

  const bw = bandOffset(xScale);

  const area = d3.area<BoundPoint>()
    .x(d => xScale(d.x) + bw)
    .y0(yScale(0))
    .y1(d => yScale(d.y));

  // An outline along the top edge — ggplot2's geom_area(colour =,
  // linewidth =, outline.type = "upper"). It appears when the layer has a
  // size, in the layer's colour at full opacity: alpha thins the fill
  // only, as in ggplot2. A filled LTM line is one layer, not two.
  const outlineWidth = config.size;
  const upper = d3.line<BoundPoint>()
    .x(d => xScale(d.x) + bw)
    .y(d => yScale(d.y));
  const dasharray = linetypeToDasharray(config.linetype, outlineWidth);

  // Cross-highlight: the same area (and outline) through the selected share.
  const shareArea = d3.area<BoundPoint>()
    .x(d => xScale(d.x) + bw)
    .y0(yScale(0))
    .y1(d => yScale(d.hl!.y!));
  const shareUpper = d3.line<BoundPoint>()
    .x(d => xScale(d.x) + bw)
    .y(d => yScale(d.hl!.y!));
  const finite = (p: BoundPoint) => Number.isFinite(xScale(p.x)) && Number.isFinite(yScale(p.y));
  const shareNodes: PathNode[] = [];

  const buildNodes = (pts: BoundPoint[], color: string): PathNode[] => {
    const sorted = sortByX(pts);
    const pathD = area(sorted) ?? '';
    if (!pathD) return [];

    const style: NodeStyle = {
      fill: color,
      opacity: defaultAlpha,
    };

    const nodes: PathNode[] = [{
      type: 'path',
      class: 'ggpbi-area',
      select: 'group',
      d: pathD,
      style,
      data: sorted[0], // first point as representative
    }];
    const outlineStyle: NodeStyle = {
      fill: 'none',
      stroke: color,
      strokeWidth: outlineWidth,
      strokeLinejoin: 'round',
      ...(dasharray && { strokeDasharray: dasharray }),
    };
    const hasOutline = outlineWidth !== undefined && outlineWidth > 0;
    if (hasOutline) {
      nodes.push({
        type: 'path',
        class: 'ggpbi-area-outline',
        select: 'group',
        hitWidth: HIT_WIDTH,
        d: upper(sorted) ?? '',
        style: outlineStyle,
        data: sorted[0],
      });
    }

    // Cross-highlight: the base fades; the selected runs are drawn solid
    // from 0 to their share values, a lone selected row as a dot.
    if (sorted.some(p => p.hl)) {
      for (const n of nodes) n.crossHighlight = 'out';
      for (const run of highlightRuns(sorted, finite)) {
        if (run.length >= 2) {
          const d = shareArea(run);
          if (d) shareNodes.push(sharePath(d, { ...style }));
          const o = hasOutline ? shareUpper(run) : null;
          if (o) shareNodes.push(sharePath(o, { ...outlineStyle }));
        } else {
          const p = run[0];
          shareNodes.push(shareDot(
            xScale(p.x) + bw, yScale(p.hl!.y!), outlineWidth ?? 0,
            { fill: color, opacity: defaultAlpha },
          ));
        }
      }
    }
    return nodes;
  };

  const result: PathNode[] = [];
  const groups = groupByColor(areaPoints);
  if (groups) {
    groups.forEach((groupPoints, key) => {
      const color = markColour(config.color, key, colorScale, defaultColor);
      result.push(...buildNodes(groupPoints, color));
    });
  } else {
    result.push(...buildNodes(areaPoints, defaultColor));
  }

  // Shares after every base, so no series area covers a share.
  return shareNodes.length > 0 ? [...result, ...shareNodes] : result;
}

