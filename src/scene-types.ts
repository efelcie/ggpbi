/**
 * SceneGraph types — intermediate representation between data pipeline and SVG.
 *
 * Geom scene builders produce SceneNode[] (pure data, no DOM).
 * scene-renderer.ts converts them to SVG via D3.
 *
 * Benefits:
 * - Testable without JSDOM (assert on node arrays)
 * - Separation of "what to draw" from "how to draw"
 * - Future: render to Canvas, SSR, etc.
 */

import type { BoundPoint } from './bind-data';
import type { SelectBy, SeriesAes } from './mark-rows';
import type { PatternType } from './types';

/**
 * Width of the invisible hit path drawn along thin series lines, in px:
 * the WCAG 2.2 minimum target size (SC 2.5.8, 24 × 24 CSS px), so a
 * 1 px line can be tapped on a phone.
 */
export const HIT_WIDTH = 24;

/**
 * Class of a cross-highlight share node: the part of a mark selected in
 * another visual, drawn solid over the faded mark. Deliberately not
 * `ggpbi-bar`, which drives tooltips, focus, high contrast and drilldown.
 */
export const CROSS_HIGHLIGHT_SHARE_CLASS = 'ggpbi-xhl-share';

// ---------------------------------------------------------------------------
// Style — shared visual properties for all nodes
// ---------------------------------------------------------------------------

export interface NodeStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  strokeLinecap?: string;
  strokeLinejoin?: string;
  strokeMiterlimit?: number;
  opacity?: number;
  /**
   * A fill pattern over `fill` (aes.pattern). The renderer turns it into
   * an SVG `<pattern>` in `<defs>` — `fill` stays the background colour
   * under the stripes — and points the mark's fill at it.
   */
  pattern?: PatternFill;
}

/**
 * A resolved fill pattern: what to draw, not where it lives. The renderer
 * keeps one `<pattern>` per distinct combination of these values and the
 * mark's fill colour.
 */
export interface PatternFill {
  type: 'stripe' | 'crosshatch';
  /** Degrees, counter-clockwise from horizontal. */
  angle: number;
  /** Distance between stripe centres, px. */
  spacing: number;
  /** Stripe width as a fraction of the spacing (0–1). */
  density: number;
  /** Stripe colour. */
  colour: string;
}

// ---------------------------------------------------------------------------
// Accessibility metadata
// ---------------------------------------------------------------------------

export interface AriaAttrs {
  role?: string;
  tabindex?: string;
  label?: string;
}

// ---------------------------------------------------------------------------
// Node types
// ---------------------------------------------------------------------------

interface BaseNode {
  /** CSS class name(s). */
  class: string;
  /** Visual style properties. */
  style: NodeStyle;
  /** Original data point (for tooltips, selection, cross-filtering). */
  data?: BoundPoint;
  /**
   * What a click on this mark selects (see mark-rows.ts). Unset: the
   * mark is not clickable (reference lines, label connectors).
   */
  select?: SelectBy;
  /** The aesthetics a `group` mark's geom splits series by (default: colour). */
  selectAes?: SeriesAes[];
  /** Accessibility attributes. */
  aria?: AriaAttrs;
  /**
   * Cross-highlight role (a selection made in another visual):
   * - `out`   — a mark whose full extent takes the faded look;
   * - `share` — the selected part drawn solid over it. Never takes the
   *             pointer, carries no `data-select` and no aria.
   * Unset when no cross-highlight is active.
   */
  crossHighlight?: 'out' | 'share';
}

export interface RectNode extends BaseNode {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

/** SVG marker definition (arrowheads, etc.). */
export interface MarkerSpec {
  /** Unique marker ID. */
  id: string;
  /** Arrowhead angle in degrees. */
  angle: number;
  /** Arrowhead length in px. */
  length: number;
  /** Stroke/outline color. */
  color: string;
  /** Fill color ('none' for open arrows). */
  fill: string;
  /** Arrow type: 'open' or 'closed'. */
  type: 'open' | 'closed';
}

export interface PathNode extends BaseNode {
  type: 'path';
  /** SVG path data string (d attribute). */
  d: string;
  /** SVG transform (e.g. translate). */
  transform?: string;
  /** Marker at the end of the path (ggplot2: arrow). */
  markerEnd?: MarkerSpec;
  /** Marker at the start of the path. */
  markerStart?: MarkerSpec;
  /** Draw an invisible hit path this wide along the stroke (thin lines). */
  hitWidth?: number;
}

export interface LineNode extends BaseNode {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Marker at the end of the line (ggplot2: arrow on geom_segment). */
  markerEnd?: MarkerSpec;
  /** Marker at the start of the line. */
  markerStart?: MarkerSpec;
}

export interface TextNode extends BaseNode {
  type: 'text';
  x: number;
  y: number;
  text: string;
  textAnchor?: string;
  /** Horizontal shift in px along the text direction (SVG `dx`). */
  dx?: number;
  /** Shift of the (first) line, in em. */
  dy?: string;
  /**
   * Set when the text has line breaks: one tspan per line, the next
   * `lineHeight` em below the last.
   */
  lineHeight?: number;
  fontSize?: number;
  fontFamily?: string;
  transform?: string;
}

export interface GroupNode extends BaseNode {
  type: 'group';
  children: SceneNode[];
  transform?: string;
}

export type SceneNode = RectNode | PathNode | LineNode | TextNode | GroupNode;

/**
 * Cross-layer coordination state for one panel render. Repel-mode text
 * layers avoid label boxes placed by earlier text layers and the data
 * points of earlier point layers — without this, two text layers would
 * repel independently and could overlap each other.
 */
export interface PanelSharedState {
  /** Centres of label boxes already placed by earlier repel text layers. */
  repelPlaced: Array<{ x: number; y: number; w: number; h: number }>;
  /** Data-point positions labels must not cover. */
  repelAnchors: Array<{ x: number; y: number }>;
  /** How marks write their values into their accessible names. */
  valueText?: MarkValueText;
  /** The fill scale (aes.fill): bars fill by it when the fill aesthetic is mapped. */
  fillScale?: (level: string) => string;
  /** The pattern scale (aes.pattern): bars and crossbars hatch by it. */
  patternScale?: (level: string) => PatternType;
  /** Default stripe colour, the theme's ink. */
  patternInk?: string;
  /** Locale and group mark for label templates (`{y:,}`). */
  format?: { locale?: string; bigMark?: string };
}

/** One axis's value as a mark's accessible name reads it. */
export type ValueText = (
  value: unknown,
  /** Keep a number unrounded (a bin edge), not at the axis's precision. */
  exact?: boolean,
) => string;

/**
 * Value text for both axes, built once per panel from its scales: dates
 * in the report language, numbers the way the axis prints them.
 */
export interface MarkValueText {
  x: ValueText;
  y: ValueText;
}
