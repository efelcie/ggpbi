/**
 * SceneGraph renderer — converts SceneNode[] to SVG via D3.
 *
 * This is the single point where SceneGraph → DOM conversion happens.
 * All geom-specific logic lives in the scene builders, not here.
 */

import * as d3 from 'd3';
import type { BoundPoint } from './bind-data';
import type { SceneNode, PathNode, NodeStyle, AriaAttrs, MarkerSpec, PatternFill } from './scene-types';
import { patternKey } from './pattern';

// ---------------------------------------------------------------------------
// Style + accessibility helpers
// ---------------------------------------------------------------------------

/**
 * Apply shared style attributes to a D3 selection.
 */
export function applyNodeStyle(
  el: d3.Selection<SVGElement, unknown, null, undefined>,
  style: NodeStyle,
): void {
  if (style.fill != null) el.attr('fill', style.fill);
  if (style.stroke != null) el.attr('stroke', style.stroke);
  if (style.strokeWidth != null) el.attr('stroke-width', style.strokeWidth);
  if (style.strokeDasharray != null) el.attr('stroke-dasharray', style.strokeDasharray);
  if (style.strokeLinecap != null) el.attr('stroke-linecap', style.strokeLinecap);
  if (style.strokeLinejoin != null) el.attr('stroke-linejoin', style.strokeLinejoin);
  if (style.strokeMiterlimit != null) el.attr('stroke-miterlimit', style.strokeMiterlimit);
  if (style.opacity != null) el.attr('opacity', style.opacity);
}

/**
 * Apply accessibility attributes to a D3 selection.
 */
export function applyAria(
  el: d3.Selection<SVGElement, unknown, null, undefined>,
  aria?: AriaAttrs,
): void {
  if (!aria) return;
  if (aria.role) el.attr('role', aria.role);
  if (aria.tabindex) el.attr('tabindex', aria.tabindex);
  if (aria.label) el.attr('aria-label', aria.label);
}

/**
 * Bind the original data point as D3 datum on an element.
 * This enables tooltip and selection interactivity (they read `d3.select(el).datum()`).
 */
function bindDatum(
  el: d3.Selection<SVGElement, unknown, null, undefined>,
  data?: BoundPoint,
): void {
  if (data) el.datum(data);
}

/** Mark the element clickable: what a click on it selects (mark-rows.ts). */
function applySelect(
  el: d3.Selection<SVGElement, unknown, null, undefined>,
  node: SceneNode,
): void {
  if (node.select) el.attr('data-select', node.select);
  if (node.selectAes) el.attr('data-select-aes', node.selectAes.join(','));
}

/**
 * Mark the element's cross-highlight role. A share is drawn over its mark
 * and must never take the pointer: clicks and tooltips go to the mark.
 */
function applyCrossHighlight(
  el: d3.Selection<SVGElement, unknown, null, undefined>,
  node: SceneNode,
): void {
  if (!node.crossHighlight) return;
  el.attr('data-xhl', node.crossHighlight);
  if (node.crossHighlight === 'share') {
    el.attr('pointer-events', 'none').attr('aria-hidden', 'true');
  }
}

/**
 * An invisible, wider copy of a thin stroked path that catches clicks and
 * taps for it. Never painted: transparent stroke, no fill.
 */
function appendHitPath(
  parent: d3.Selection<SVGGElement, unknown, null, undefined>,
  node: PathNode,
): void {
  const hit = parent.append('path')
    .attr('class', 'ggpbi-hit')
    .attr('d', node.d)
    .attr('fill', 'none')
    .attr('stroke', 'transparent')
    .attr('stroke-width', node.hitWidth!)
    .attr('stroke-linecap', 'round')
    .attr('stroke-linejoin', 'round')
    // Inert until the interactivity step moves it below the points and
    // turns it on: on a dashboard (no selection) it must not swallow the
    // tooltips of points drawn underneath.
    .attr('pointer-events', 'none');
  if (node.transform) hit.attr('transform', node.transform);
  applySelect(hit as any, node);
  bindDatum(hit as any, node.data);
}

// ---------------------------------------------------------------------------
// Marker definitions (arrowheads)
// ---------------------------------------------------------------------------

/**
 * Ensure an SVG marker definition exists for a MarkerSpec.
 * Creates `<defs>` → `<marker>` → `<path>` in the parent SVG.
 * Idempotent: skips if a marker with the same ID already exists.
 */
function ensureMarker(
  parent: d3.Selection<SVGGElement, unknown, null, undefined>,
  marker: MarkerSpec,
): void {
  const svg = d3.select(parent.node()!.ownerSVGElement!);
  let defs = svg.select<SVGDefsElement>('defs');
  if (defs.empty()) {
    defs = svg.append('defs');
  }
  if (!defs.select(`#${marker.id}`).empty()) return;

  const halfAngleRad = (marker.angle / 2) * (Math.PI / 180);
  const dx = marker.length * Math.cos(halfAngleRad);
  const dy = marker.length * Math.sin(halfAngleRad);

  const m = defs.append('marker')
    .attr('id', marker.id)
    .attr('viewBox', `0 0 ${marker.length} ${marker.length}`)
    .attr('refX', marker.length)
    .attr('refY', marker.length / 2)
    .attr('markerWidth', marker.length)
    .attr('markerHeight', marker.length)
    .attr('orient', 'auto-start-reverse');

  const tipX = marker.length;
  const tipY = marker.length / 2;
  const pathData = marker.type === 'closed'
    ? `M${tipX - dx},${tipY - dy} L${tipX},${tipY} L${tipX - dx},${tipY + dy} Z`
    : `M${tipX - dx},${tipY - dy} L${tipX},${tipY} L${tipX - dx},${tipY + dy}`;

  m.append('path')
    .attr('d', pathData)
    .attr('fill', marker.fill)
    .attr('stroke', marker.color)
    .attr('stroke-width', 1);
}

// ---------------------------------------------------------------------------
// Pattern definitions (aes.pattern)
// ---------------------------------------------------------------------------

/**
 * Pattern ids: one monotonic counter for the whole page, like the panel
 * clip paths (no Math.random — Power BI compat). Several ggpbi visuals on
 * one page, and every re-render, get ids no other `<pattern>` has.
 */
let patternCounter = 0;

/** The `<pattern>` ids already in an SVG, by pattern + background. */
const patternRegistry = new WeakMap<Element, Map<string, string>>();

/**
 * Ensure the `<pattern>` for a pattern over a background fill exists in
 * the SVG that holds `parent`, and return its id. One element per
 * distinct combination per SVG, however many marks (and legend keys)
 * use it.
 *
 * The tile is `spacing` px square in user space (stripes line up across
 * neighbouring bars) and rotated by the angle. It paints the background
 * first, so a hatched bar keeps its own fill colour under the stripes;
 * a background of `none` leaves the gaps transparent.
 */
export function ensurePattern(
  parent: d3.Selection<any, unknown, any, any>,
  pattern: PatternFill,
  background: string | undefined,
): string {
  const host = parent.node() as Element;
  const svgEl = (host.tagName.toLowerCase() === 'svg' ? host : (host as SVGElement).ownerSVGElement) as SVGSVGElement;
  let ids = patternRegistry.get(svgEl);
  if (!ids) {
    ids = new Map();
    patternRegistry.set(svgEl, ids);
  }
  const key = patternKey(pattern, background);
  const known = ids.get(key);
  // A registry entry whose element is gone (the SVG was cleared) is redrawn.
  if (known && svgEl.querySelector(`pattern[id="${known}"]`)) return known;

  patternCounter += 1;
  const id = `ggpbi-pattern-${patternCounter}`;
  ids.set(key, id);

  const svg = d3.select(svgEl);
  let defs = svg.select<SVGDefsElement>('defs');
  if (defs.empty()) defs = svg.insert<SVGDefsElement>('defs', ':first-child');

  const s = pattern.spacing;
  const w = s * pattern.density;
  const p = defs.append('pattern')
    .attr('id', id)
    .attr('class', 'ggpbi-pattern')
    .attr('data-pattern', pattern.type)
    .attr('patternUnits', 'userSpaceOnUse')
    .attr('width', s)
    .attr('height', s)
    // SVG's y axis points down: a negative rotation turns the stripes
    // counter-clockwise, the way ggpattern's pattern_angle reads.
    .attr('patternTransform', `rotate(${-pattern.angle})`);
  if (background && background !== 'none' && background !== 'transparent') {
    p.append('rect').attr('class', 'ggpbi-pattern-bg')
      .attr('x', 0).attr('y', 0).attr('width', s).attr('height', s)
      .attr('fill', background);
  }
  // Horizontal stripes before the rotation; crosshatch adds vertical ones.
  p.append('rect').attr('class', 'ggpbi-pattern-stripe')
    .attr('x', 0).attr('y', (s - w) / 2).attr('width', s).attr('height', w)
    .attr('fill', pattern.colour);
  if (pattern.type === 'crosshatch') {
    p.append('rect').attr('class', 'ggpbi-pattern-stripe')
      .attr('x', (s - w) / 2).attr('y', 0).attr('width', w).attr('height', s)
      .attr('fill', pattern.colour);
  }
  return id;
}

/** Reset the pattern id counter (for tests). */
export function resetPatternCounter(): void {
  patternCounter = 0;
}

/** Point a mark's fill at its pattern, when it has one. */
function applyPattern(
  parent: d3.Selection<SVGGElement, unknown, null, undefined>,
  el: d3.Selection<SVGElement, unknown, null, undefined>,
  style: NodeStyle,
): void {
  if (!style.pattern) return;
  const id = ensurePattern(parent, style.pattern, style.fill);
  el.attr('fill', `url(#${id})`)
    .attr('data-pattern', style.pattern.type);
}

// ---------------------------------------------------------------------------
// renderSceneNodes — generic SVG renderer
// ---------------------------------------------------------------------------

/**
 * Render a single SceneNode to an SVG parent.
 * Returns the created SVG element.
 *
 * - Binds `node.data` as D3 datum (for tooltip/selection interactivity).
 * - Creates SVG marker definitions for PathNode arrow markers.
 */
function renderNode(
  parent: d3.Selection<SVGGElement, unknown, null, undefined>,
  node: SceneNode,
): SVGElement {
  switch (node.type) {
    case 'rect': {
      const el = parent.append('rect')
        .attr('class', node.class)
        .attr('x', node.x)
        .attr('y', node.y)
        .attr('width', node.width)
        .attr('height', node.height);
      applyNodeStyle(el as any, node.style);
      applyPattern(parent, el as any, node.style);
      applyAria(el as any, node.aria);
      bindDatum(el as any, node.data);
      applySelect(el as any, node);
      applyCrossHighlight(el as any, node);
      return el.node()!;
    }
    case 'path': {
      const el = parent.append('path')
        .attr('class', node.class)
        .attr('d', node.d);
      if (node.transform) el.attr('transform', node.transform);
      if (node.markerEnd) {
        ensureMarker(parent, node.markerEnd);
        el.attr('marker-end', `url(#${node.markerEnd.id})`);
      }
      if (node.markerStart) {
        ensureMarker(parent, node.markerStart);
        el.attr('marker-start', `url(#${node.markerStart.id})`);
      }
      applyNodeStyle(el as any, node.style);
      applyAria(el as any, node.aria);
      bindDatum(el as any, node.data);
      applySelect(el as any, node);
      applyCrossHighlight(el as any, node);
      // Thin series lines: an invisible wider twin catches clicks and taps.
      if (node.hitWidth) appendHitPath(parent, node);
      return el.node()!;
    }
    case 'line': {
      const el = parent.append('line')
        .attr('class', node.class)
        .attr('x1', node.x1)
        .attr('y1', node.y1)
        .attr('x2', node.x2)
        .attr('y2', node.y2);
      if (node.markerEnd) {
        ensureMarker(parent, node.markerEnd);
        el.attr('marker-end', `url(#${node.markerEnd.id})`);
      }
      if (node.markerStart) {
        ensureMarker(parent, node.markerStart);
        el.attr('marker-start', `url(#${node.markerStart.id})`);
      }
      applyNodeStyle(el as any, node.style);
      applyAria(el as any, node.aria);
      bindDatum(el as any, node.data);
      applySelect(el as any, node);
      applyCrossHighlight(el as any, node);
      return el.node()!;
    }
    case 'text': {
      const el = parent.append('text')
        .attr('class', node.class)
        .attr('x', node.x)
        .attr('y', node.y);
      if (node.textAnchor) el.attr('text-anchor', node.textAnchor);
      if (node.lineHeight && node.text.includes('\n')) {
        // One tspan per line, each back at x (plus dx), the next a line lower.
        node.text.split('\n').forEach((line, i) => {
          const span = el.append('tspan').attr('x', node.x)
            .attr('dy', i === 0 ? (node.dy ?? '0em') : `${node.lineHeight}em`)
            .text(line);
          if (node.dx) span.attr('dx', node.dx);
        });
      } else {
        el.text(node.text);
        if (node.dx) el.attr('dx', node.dx);
        if (node.dy) el.attr('dy', node.dy);
      }
      if (node.fontSize != null) el.attr('font-size', node.fontSize);
      if (node.fontFamily) el.attr('font-family', node.fontFamily);
      if (node.transform) el.attr('transform', node.transform);
      applyNodeStyle(el as any, node.style);
      applyAria(el as any, node.aria);
      bindDatum(el as any, node.data);
      applySelect(el as any, node);
      applyCrossHighlight(el as any, node);
      return el.node()!;
    }
    case 'group': {
      const el = parent.append('g')
        .attr('class', node.class);
      if (node.transform) el.attr('transform', node.transform);
      applyNodeStyle(el as any, node.style);
      applyAria(el as any, node.aria);
      bindDatum(el as any, node.data);
      applySelect(el as any, node);
      applyCrossHighlight(el as any, node);
      for (const child of node.children) {
        renderNode(el as any, child);
      }
      return el.node()!;
    }
  }
}

/**
 * Render an array of SceneNodes into an SVG group.
 *
 * This is the single point where SceneGraph → DOM conversion happens.
 * All geom-specific logic lives in the scene builders, not here.
 */
export function renderSceneNodes(
  g: d3.Selection<SVGGElement, unknown, null, undefined>,
  nodes: SceneNode[],
): void {
  for (const node of nodes) {
    renderNode(g, node);
  }
}
