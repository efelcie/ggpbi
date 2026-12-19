import * as d3 from 'd3';
import { LineGeomConfig } from '../types';
import { BoundPoint } from '../bind-data';
import type { PathNode, MarkerSpec, NodeStyle } from '../scene-types';
import { sortByX, bandOffset, linetypeToDasharray, GEOM_DEFAULT_COLOR, filterNA, markColour } from './util';
import { HIT_WIDTH } from '../scene-types';
import { highlightRuns, sharePath, shareDot } from './shares';

/** A point whose x or y is missing (null, undefined, NaN). */
function isNAPoint(p: BoundPoint): boolean {
  return p.x == null || p.y == null
    || (typeof p.x === 'number' && isNaN(p.x))
    || (typeof p.y === 'number' && isNaN(p.y));
}

/**
 * Split an array of points into segments at NA/null boundaries.
 * NAs in the middle create gaps; NAs at edges are trimmed.
 */
function splitAtNA(points: BoundPoint[]): BoundPoint[][] {
  const segments: BoundPoint[][] = [];
  let current: BoundPoint[] = [];

  for (const p of points) {
    if (isNAPoint(p)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    } else {
      current.push(p);
    }
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

// ---------------------------------------------------------------------------
// Line Scene Builder — pure geometry computation, no DOM
// ---------------------------------------------------------------------------

/**
 * Compute line geometry as SceneNodes.
 *
 * Pure function: BoundPoint[] + scales + config → PathNode[].
 * One PathNode per line segment (color group × NA gap).
 * No DOM, no D3 selections. Testable without JSDOM.
 */
export function linesToScene(
  points: BoundPoint[],
  xScale: any,
  yScale: any,
  config: LineGeomConfig,
  colorScale?: any,
): PathNode[] {
  if (points.length === 0) return [];

  const defaultAlpha = config.alpha ?? 1;
  const defaultColor = config.color ?? GEOM_DEFAULT_COLOR;
  const strokeWidth = config.size ?? 2;
  const dasharray = linetypeToDasharray(config.linetype, config.size ?? 2);
  const lineend = config.lineend ?? 'butt';
  const linejoin = config.linejoin ?? 'round';
  const linemitre = config.linemitre ?? 10;

  const xBandOffset = bandOffset(xScale);
  const yBandOffset = bandOffset(yScale);
  const isBandY = typeof yScale.bandwidth === 'function';

  // geom_step: hv = d3's step-after, vh = step-before, mid = step.
  const curve = config.step === 'hv' ? d3.curveStepAfter
    : config.step === 'vh' ? d3.curveStepBefore
    : config.step === 'mid' ? d3.curveStep
    : d3.curveLinear;
  const line = d3.line<BoundPoint>()
    .x(d => xScale(d.x) + xBandOffset)
    .y(d => yScale(d.y) + yBandOffset)
    .curve(curve);
  // Cross-highlight: the same line through the selected share.
  const shareLine = d3.line<BoundPoint>()
    .x(d => xScale(d.x) + xBandOffset)
    .y(d => yScale(d.hl!.y!) + yBandOffset)
    .curve(curve);
  const shareNodes: PathNode[] = [];

  const buildStyle = (color: string): NodeStyle => {
    const style: NodeStyle = {
      fill: 'none',
      stroke: color,
      strokeWidth,
      opacity: defaultAlpha,
      strokeLinecap: lineend,
      strokeLinejoin: linejoin,
    };
    if (linejoin === 'miter') {
      style.strokeMiterlimit = linemitre;
    }
    if (dasharray) {
      style.strokeDasharray = dasharray;
    }
    return style;
  };

  // Arrow config
  const showArrow = config.arrowShow ?? false;
  const arrowEnds = config.arrowEnds ?? 'last';
  const arrowAngle = config.arrowAngle ?? 30;
  const arrowLength = config.arrowLength ?? 8;
  const arrowType = config.arrowType ?? 'open';
  let arrowCounter = 0;

  const buildMarker = (color: string, end: 'start' | 'end'): MarkerSpec => {
    const safeColor = color.replace(/[^a-zA-Z0-9]/g, '');
    const fillColor = config.arrowFill ?? (arrowType === 'closed' ? color : 'none');
    return {
      id: `ggpbi-arrow-${end}-${safeColor}-${arrowCounter}`,
      angle: arrowAngle,
      length: arrowLength,
      color,
      fill: fillColor,
      type: arrowType,
    };
  };

  const buildSegments = (pts: BoundPoint[], color: string): PathNode[] => {
    const sorted = sortByX(pts);
    const segments = config.naRm
      ? [filterNA(sorted, true, 'geom_line')]
      : splitAtNA(sorted);

    const nodes: PathNode[] = [];
    for (const segment of segments) {
      if (segment.length < 2) continue;
      const pathD = line(segment) ?? '';
      if (!pathD) continue;

      const pathNode: PathNode = {
        type: 'path',
        class: 'ggpbi-line',
        select: 'group',
        // geom_line splits series by group and colour (see groupKey below).
        selectAes: ['group', 'color'],
        hitWidth: HIT_WIDTH,
        d: pathD,
        style: buildStyle(color),
        data: segment[0], // first point as representative
      };

      nodes.push(pathNode);
    }

    // Apply arrow markers to first/last segments of this color group
    if (showArrow && nodes.length > 0) {
      if (arrowEnds === 'last' || arrowEnds === 'both') {
        nodes[nodes.length - 1].markerEnd = buildMarker(color, 'end');
      }
      if (arrowEnds === 'first' || arrowEnds === 'both') {
        nodes[0].markerStart = buildMarker(color, 'start');
      }
      arrowCounter++;
    }

    // Cross-highlight: the base fades; the selected runs are drawn solid
    // through their share values, a lone selected row as a dot.
    if (pts.some(p => p.hl)) {
      for (const n of nodes) n.crossHighlight = 'out';
      const runSource = config.naRm ? (segments[0] ?? []) : sorted;
      // A share the scale cannot place (0 on a log scale) ends the run,
      // like a NA value: one NaN would void the whole path.
      const drawable = (p: BoundPoint) => !isNAPoint(p) && Number.isFinite(yScale(p.hl!.y!));
      for (const run of highlightRuns(runSource, drawable)) {
        if (run.length >= 2) {
          const d = shareLine(run);
          if (d) shareNodes.push(sharePath(d, buildStyle(color)));
        } else {
          const p = run[0];
          shareNodes.push(shareDot(
            xScale(p.x) + xBandOffset, yScale(p.hl!.y!) + yBandOffset, strokeWidth,
            { fill: color, opacity: defaultAlpha },
          ));
        }
      }
    }

    return nodes;
  };

  const hasColor = points.some(p => p.color !== undefined);
  const hasGroup = points.some(p => p.group !== undefined);
  const groupKey = (p: BoundPoint): string => {
    const parts: string[] = [];
    if (hasGroup) parts.push(`group:${String(p.group)}`);
    if (hasColor) parts.push(`color:${String(p.color)}`);
    if (isBandY) parts.push(`y:${String(p.y)}`);
    return parts.join('|') || '__all';
  };

  const result: PathNode[] = [];
  const groups = d3.group(points, groupKey);
  for (const groupPoints of groups.values()) {
    const first = groupPoints[0];
    const color = markColour(config.color, hasColor ? first.color : undefined, colorScale, defaultColor);
    result.push(...buildSegments(groupPoints, color));
  }

  // Shares after every base, so no series line covers a share.
  return shareNodes.length > 0 ? [...result, ...shareNodes] : result;
}
