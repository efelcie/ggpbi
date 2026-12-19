import * as d3 from 'd3';
import { TextGeomConfig } from '../types';
import { BoundPoint } from '../bind-data';
import type { TextNode, LineNode, NodeStyle, PanelSharedState } from '../scene-types';
import { bandOffset, continuousBandPx, filterNA, PLAIN_VALUE_TEXT, markColour } from './util';
import { VALUE_GAP_EM, LABEL_OUTSIDE_VJUST } from '../theme';
import type { PositionedPoint } from '../position';
import { plainLabel } from '../value-labels';

/**
 * Render a labelTemplate: '{label} {x:.1%}' → "Swift 8.5%". Placeholders
 * {label}, {x}, {y} take the row's bound values; an optional d3-format
 * spec after the colon formats numeric values.
 */
export function renderLabelTemplate(
  template: string,
  d: BoundPoint,
  /** A set group mark (`format.bigMark`) groups `,` with it, decimals as the locale writes them. */
  fmt?: { locale?: string; bigMark?: string },
): string {
  const format = fmt?.bigMark !== undefined ? markedFormat(fmt.bigMark, fmt.locale) : d3.format;
  return template.replace(/\{(label|x|y)(?::([^}]+))?\}/g, (_m, key, spec) => {
    const v = (d as any)[key];
    if (v == null) return '';
    if (spec && typeof v === 'number') {
      try {
        return format(spec)(v);
      } catch {
        return String(v);
      }
    }
    return String(v);
  });
}

/** d3-format with a given group mark and the locale's decimal mark. */
function markedFormat(bigMark: string, locale?: string): (spec: string) => (v: number) => string {
  let decimal = '.';
  try {
    decimal = new Intl.NumberFormat(locale).formatToParts(1.5).find(p => p.type === 'decimal')?.value ?? '.';
  } catch { /* unknown locale: keep the point */ }
  return d3.formatLocale({ decimal, thousands: bigMark, grouping: [3], currency: ['', ''], minus: '\u2212' }).format;
}

// ---------------------------------------------------------------------------
// Justification — ggplot2 hjust / vjust as SVG anchors
// ---------------------------------------------------------------------------

/** Line height of a label written over several lines, in em. */
export const TEXT_LINE_HEIGHT = 1.1;

/** Average glyph width in em, the estimate behind check_overlap and odd hjust values. */
const GLYPH_EM = 0.6;

/**
 * ggplot2's numeric `hjust` as an SVG text anchor plus a shift: 0, 0.5 and
 * 1 are the anchors start, middle and end, exactly. Any other value takes
 * the nearest of them and moves the text by the rest times its width —
 * an estimate (0.6 em per character), because a scene is built without
 * a DOM to measure in.
 */
export function hjustAnchor(
  hjust: number,
  estimatedWidth: number,
): { textAnchor: 'start' | 'middle' | 'end'; dx: number } {
  const nearest = hjust <= 0.25 ? 0 : hjust < 0.75 ? 0.5 : 1;
  const textAnchor = nearest === 0 ? 'start' : nearest === 0.5 ? 'middle' : 'end';
  const rest = hjust - nearest;
  return { textAnchor, dx: rest === 0 ? 0 : -rest * estimatedWidth };
}

/**
 * ggplot2's numeric `vjust` as a baseline shift: 0 puts the text's bottom
 * on the position, 0.5 its middle (the default 0.35 em), 1 its top.
 */
export function vjustDy(vjust: number): string {
  return `${Math.round(vjust * 0.7 * 1000) / 1000}em`;
}

/**
 * Gap between a value label and the end of its bar, in em, for `hjust` /
 * `vjust` `'outside'`: half the digit height (VALUE_GAP_EM; LABEL_OUTSIDE_VJUST).
 */
export const OUTSIDE_GAP_EM = VALUE_GAP_EM;

/**
 * `vjust = 'outside'` for one value: above a value of 0 or more, below a
 * negative one (IBCS UN 2.3), 0.3 em off its end. ggplot2 spells it
 * `aes(vjust = ifelse(value < 0, 1.43, -0.43))`.
 */
export function outsideVjust(value: unknown): number {
  return typeof value === 'number' && value < 0 ? LABEL_OUTSIDE_VJUST.business.below : LABEL_OUTSIDE_VJUST.business.above;
}

/** `hjust = 'outside'` for one value: right of a value of 0 or more (start anchor), left of a negative one. */
export function outsideHjust(value: unknown, fontSize: number): { textAnchor: 'start' | 'end'; dx: number } {
  const negative = typeof value === 'number' && value < 0;
  return { textAnchor: negative ? 'end' : 'start', dx: (negative ? -1 : 1) * OUTSIDE_GAP_EM * fontSize };
}

// ---------------------------------------------------------------------------
// Repel layout — ggrepel-style force placement (deterministic, no DOM)
// ---------------------------------------------------------------------------

interface RepelBox {
  x: number;       // box centre
  y: number;
  w: number;
  h: number;
  ax: number;      // anchor (the data point)
  ay: number;
  prefY: number;   // preferred resting y (above the point)
  d: BoundPoint;
  label: string;
  fontSize: number;
  /** No collision-free spot existed — label is dropped (ggrepel max.overlaps). */
  hidden?: boolean;
}

/** Above this many labels the O(n²) simulation gets expensive — bail out. */
const REPEL_MAX_LABELS = 250;

/**
 * Deterministic label placement, ggrepel-style results via greedy slot
 * search: each label tries candidate positions in growing rings around its
 * point (preferring above, then below, then the sides) and takes the first
 * spot that collides with no placed label, no data point, and stays inside
 * the panel. Guaranteed overlap-free while there is room; when the panel is
 * truly full, the least-overlapping candidate wins.
 */
function repelLayout(
  boxes: RepelBox[],
  anchors: Array<{ x: number; y: number }>,
  innerWidth: number,
  innerHeight: number,
  placed: Array<{ x: number; y: number; w: number; h: number }> = [],
): void {
  const PAD = 3;
  const POINT_R = 6;

  // Preferred directions: above, below, right, left, then diagonals.
  const DIRS: Array<[number, number]> = [
    [0, -1], [0, 1], [1, 0], [-1, 0],
    [0.7071, -0.7071], [-0.7071, -0.7071], [0.7071, 0.7071], [-0.7071, 0.7071],
  ];

  const overlapArea = (b: RepelBox, x: number, y: number): number => {
    let area = 0;
    for (const o of placed) {
      const ox = Math.max(0, (b.w + o.w) / 2 + PAD - Math.abs(x - o.x));
      const oy = Math.max(0, (b.h + o.h) / 2 + PAD - Math.abs(y - o.y));
      area += ox * oy;
    }
    for (const p of anchors) {
      const ox = Math.max(0, b.w / 2 + POINT_R - Math.abs(x - p.x));
      const oy = Math.max(0, b.h / 2 + POINT_R - Math.abs(y - p.y));
      area += ox * oy;
    }
    return area;
  };

  for (const b of boxes) {
    let best: { x: number; y: number; area: number } | null = null;

    outer:
    for (const ring of [1.4, 2.2, 3.2, 4.5, 6.5, 9, 12]) {
      for (const [dx, dy] of DIRS) {
        const r = ring * b.fontSize;
        // Offset sideways placements so the box sits beside the point,
        // not centred on it.
        let x = b.ax + dx * (r + (dx !== 0 ? b.w / 2 - b.fontSize : 0));
        let y = b.ay + dy * r;
        x = Math.min(Math.max(x, b.w / 2), innerWidth - b.w / 2);
        y = Math.min(Math.max(y, b.h / 2), innerHeight - b.h / 2);

        const area = overlapArea(b, x, y);
        if (area === 0) {
          best = { x, y, area };
          break outer;
        }
        if (!best || area < best.area) best = { x, y, area };
      }
    }

    if (best && best.area === 0) {
      b.x = best.x;
      b.y = best.y;
      placed.push(b);
    } else {
      // No free spot anywhere — hide the label instead of overlapping,
      // like ggrepel's max.overlaps ("unlabeled data points").
      b.hidden = true;
    }
  }
}

/** Point where the segment anchor→box centre enters the box border. */
function boxEntryPoint(b: RepelBox): { x: number; y: number } {
  const dx = b.x - b.ax;
  const dy = b.y - b.ay;
  const tx = dx !== 0 ? 1 - (b.w / 2 + 1) / Math.abs(dx) : 0;
  const ty = dy !== 0 ? 1 - (b.h / 2 + 1) / Math.abs(dy) : 0;
  const t = Math.max(0, Math.min(1, Math.max(tx, ty)));
  return { x: b.ax + t * dx, y: b.ay + t * dy };
}

// ---------------------------------------------------------------------------
// position_dodge — labels over their dodged bars
// ---------------------------------------------------------------------------

/**
 * The pixel shift of each label of a dodged text layer: the centre of its
 * group's slot, laid out exactly like dodged bars — `width` (default 0.9,
 * the bars' default) of the category step shared by the groups, dodge2
 * with the bars' gap between slots. ggplot2 `position_dodge(width = 0.9)`.
 * The categories are on the band axis (x unless only y is a band).
 */
function dodgeOffsetPx(
  points: BoundPoint[],
  xScale: any,
  yScale: any,
  config: TextGeomConfig,
): { axis?: 'x' | 'y'; offset: (d: BoundPoint) => number } {
  const none = { offset: () => 0 };
  if (config.position !== 'dodge' && config.position !== 'dodge2') return none;
  const sample = points[0] as PositionedPoint | undefined;
  const n = sample?._dodgeN ?? 1;
  const axis: 'x' | 'y' = typeof xScale.bandwidth !== 'function' && typeof yScale.bandwidth === 'function'
    ? 'y' : 'x';
  const scale = axis === 'x' ? xScale : yScale;
  const band = typeof scale.bandwidth === 'function'
    ? scale.bandwidth()
    : continuousBandPx(points.map(d => Number(scale(axis === 'x' ? d.x : d.y))), 20);
  const total = band * (config.width ?? 0.9);
  const gap = sample?._dodgePadded ? total / n * 0.1 : 0;
  const slot = (total - gap * (n - 1)) / n;
  return {
    axis,
    offset: (d) => -total / 2 + ((d as PositionedPoint)._dodgeIndex ?? 0) * (slot + gap) + slot / 2,
  };
}

// ---------------------------------------------------------------------------
// Text Scene Builder — pure geometry computation, no DOM
// ---------------------------------------------------------------------------

/**
 * Compute text geometry as SceneNodes.
 *
 * Pure function: BoundPoint[] + scales + config → TextNode[].
 * One TextNode per data point. No DOM. Testable without JSDOM.
 */
export function textToScene(
  points: BoundPoint[],
  xScale: any,
  yScale: any,
  config: TextGeomConfig,
  colorScale?: any,
  innerWidth = 0,
  innerHeight = 0,
  shared?: PanelSharedState,
): Array<TextNode | LineNode> {
  // NaN positions would place labels at translate(NaN,…) — filter like
  // the other geoms do.
  const textPoints = filterNA(points, config.naRm, 'geom_text');
  if (textPoints.length === 0) return [];

  const defaultColor = config.color ?? '#333333';
  // A colour set on the layer wins over a Color mapping, as a ggplot2
  // parameter (geom_text(colour = "grey20")) overrides the aesthetic —
  // series names in ink while the values in the segments map their colour.
  const colorOf = (d: BoundPoint): string => markColour(config.color, d.color, colorScale, defaultColor);
  const defaultSize = config.size ?? 12;
  const configAnchor = config.textAnchor ?? 'middle';
  const angle = config.angle ?? 0;
  const fontFamily = config.fontFamily ?? 'sans-serif';
  const configDy = config.dy ?? '0.35em';
  const valueText = shared?.valueText ?? PLAIN_VALUE_TEXT;

  const xBandOffset = bandOffset(xScale);
  const yBandOffset = bandOffset(yScale);
  const hasExplicitLabel = textPoints.some(p => Object.prototype.hasOwnProperty.call(p, 'label'));
  // A stacked label stands at its segment; without a label aesthetic it
  // still reads the value it stacked (ggplot2 needs aes(label =) anyway).
  const unstacked = (d: BoundPoint): BoundPoint => {
    const axis = (d as PositionedPoint)._stackAxis;
    return axis ? { ...d, [axis]: (d as PositionedPoint)._value } : d;
  };
  const labelOf = (d: BoundPoint): string => config.labelTemplate
    ? renderLabelTemplate(config.labelTemplate, unstacked(d), shared?.format)
    : plainLabel(d.label ?? unstacked(d).y);
  const dodge = dodgeOffsetPx(textPoints, xScale, yScale, config);

  // check_overlap bookkeeping: estimated label boxes already drawn.
  // Text measurement is estimation-based (like the axis-label logic) —
  // ~0.6em average glyph width.
  const occupied: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  const emOf = (dy: string): number => {
    const m = /^(-?[\d.]+)em$/.exec(dy.trim());
    return m ? Number(m[1]) : 0;
  };

  // --- Repel mode: ggrepel-style force placement -------------------------
  if (config.repel) {
    const anchors: Array<{ x: number; y: number }> = [];
    const boxes: RepelBox[] = [];

    for (const d of textPoints) {
      const ax = xScale(d.x) + xBandOffset;
      const ay = yScale(d.y) + yBandOffset;
      if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
      anchors.push({ x: ax, y: ay });

      if (hasExplicitLabel && (d.label == null || d.label === '')) continue;
      const fontSize = d.size ?? defaultSize;
      const label = labelOf(d);
      boxes.push({
        x: ax,
        y: ay - fontSize * 1.2,
        w: label.length * fontSize * 0.62 + 6,
        h: fontSize * 1.3,
        ax, ay,
        prefY: ay - fontSize * 1.2,
        d, label, fontSize,
      });
    }

    if (boxes.length > REPEL_MAX_LABELS) {
      // Too many for the ring search — degrade to first-wins hiding so the
      // chart stays readable instead of stacking hundreds of labels.
      console.warn(`ggpbi: repel — ${boxes.length} labels exceed ${REPEL_MAX_LABELS}, showing only non-overlapping ones.`);
      const kept: RepelBox[] = [];
      for (const b of boxes) {
        const collides = kept.some(o =>
          Math.abs(b.x - o.x) < (b.w + o.w) / 2 + 2 &&
          Math.abs(b.y - o.y) < (b.h + o.h) / 2 + 2);
        if (collides) b.hidden = true;
        else kept.push(b);
      }
    } else {
      // Cross-layer coordination: avoid points and label boxes earlier
      // layers registered, and register our own for later text layers.
      const avoidAnchors = shared ? [...shared.repelAnchors, ...anchors] : anchors;
      repelLayout(boxes, avoidAnchors, innerWidth, innerHeight, shared?.repelPlaced ?? []);
      shared?.repelAnchors.push(...anchors);
      const dropped = boxes.filter(b => b.hidden).length;
      if (dropped > 0) {
        console.warn(`ggpbi: repel — ${dropped} unlabeled data points (no room). Enlarge the visual or filter the data.`);
      }
    }

    const out: Array<TextNode | LineNode> = [];
    for (const b of boxes) {
      if (b.hidden) continue;
      // Connector for labels that had to move away from their point.
      const dist = Math.hypot(b.x - b.ax, b.y - b.ay);
      if (dist > b.fontSize * 1.8) {
        const entry = boxEntryPoint(b);
        out.push({
          type: 'line',
          class: 'ggpbi-text-segment',
          x1: b.ax, y1: b.ay, x2: entry.x, y2: entry.y,
          style: { stroke: '#999999', strokeWidth: 0.5, opacity: 0.8 },
        });
      }
    }
    for (const b of boxes) {
      if (b.hidden) continue;
      const fill = colorOf(b.d);
      out.push({
        type: 'text',
        class: 'ggpbi-text',
        select: 'row',
        x: b.x,
        y: b.y,
        text: b.label,
        textAnchor: 'middle',
        dy: '0.35em',
        fontSize: b.fontSize,
        fontFamily,
        style: { fill },
        aria: { role: 'listitem', tabindex: '0', label: b.label },
        data: b.d,
      });
    }
    return out;
  }

  const nodes: TextNode[] = [];

  for (const d of textPoints) {
    if (hasExplicitLabel && (d.label == null || d.label === '')) continue;

    const xPos = xScale(d.x) + xBandOffset + (dodge.axis === 'x' ? dodge.offset(d) : 0);
    const yPos = yScale(d.y) + yBandOffset + (dodge.axis === 'y' ? dodge.offset(d) : 0);

    const fontSize = d.size ?? defaultSize;
    const label = labelOf(d);
    // A label with line breaks is as wide as its longest line.
    const lines = label.split('\n');
    const estimatedWidth = Math.max(...lines.map(l => l.length)) * fontSize * GLYPH_EM;

    // Inward justification (ggplot2 hjust/vjust = "inward"): edge labels
    // extend toward the panel centre, so text never leaves the panel.
    // A numeric hjust (ggplot2 hjust = 1) anchors the text's start, centre
    // or end on the position.
    // A stacked label reads the value it stacked, not its stack position.
    const raw = unstacked(d);
    let textAnchor: string = configAnchor;
    let dx = 0;
    if (config.hjust === 'inward') {
      textAnchor = xPos < innerWidth / 2 ? 'start' : 'end';
    } else if (config.hjust === 'outside') {
      // Right of a positive bar, left of a negative one (IBCS UN 2.3).
      ({ textAnchor, dx } = outsideHjust(raw.x, fontSize));
    } else if (typeof config.hjust === 'number' && Number.isFinite(config.hjust)) {
      ({ textAnchor, dx } = hjustAnchor(config.hjust, estimatedWidth));
    }
    // Outside: above a positive column, below a negative one (IBCS UN 2.3).
    const vjust = config.vjust === 'outside' ? outsideVjust(raw.y) : config.vjust;
    const oneLineDy = vjust === 'inward'
      ? (yPos < innerHeight / 2 ? '1.1em' : '-0.5em')
      : typeof vjust === 'number' && Number.isFinite(vjust)
        ? vjustDy(vjust)
        : configDy;
    // Several lines ("Jan\n2026", ggplot2 geom_text): vjust places the
    // whole block — 0 its last line on the position, 1 its first, 0.5
    // its middle — so the first line moves up by its share of the rest.
    const vjustOfBlock = typeof vjust === 'number' && Number.isFinite(vjust) ? vjust
      : vjust === 'inward' ? (yPos < innerHeight / 2 ? 1 : 0)
      : 0.5;
    const dy = lines.length > 1
      ? `${Math.round((emOf(oneLineDy) - (1 - vjustOfBlock) * (lines.length - 1) * TEXT_LINE_HEIGHT) * 1000) / 1000}em`
      : oneLineDy;

    if (config.checkOverlap) {
      const w = estimatedWidth;
      const anchorX = xPos + dx;
      const x0 = textAnchor === 'start' ? anchorX : textAnchor === 'end' ? anchorX - w : anchorX - w / 2;
      const cy = yPos + emOf(dy) * fontSize;
      const box = { x0, x1: x0 + w, y0: cy - fontSize * 0.8, y1: cy + fontSize * 0.2 };
      const pad = 1;
      const collides = occupied.some(o =>
        box.x0 - pad < o.x1 && box.x1 + pad > o.x0 &&
        box.y0 - pad < o.y1 && box.y1 + pad > o.y0);
      if (collides) continue; // like ggplot2: first label in data order wins
      occupied.push(box);
    }

    const fill = colorOf(d);

    const style: NodeStyle = { fill };

    const xVal = valueText.x(raw.x);
    const yVal = valueText.y(raw.y);

    const node: TextNode = {
      type: 'text',
      class: 'ggpbi-text',
      select: 'row',
      x: xPos,
      y: yPos,
      text: label,
      textAnchor,
      ...(dx !== 0 && { dx }),
      dy,
      ...(lines.length > 1 && { lineHeight: TEXT_LINE_HEIGHT }),
      fontSize,
      fontFamily,
      style,
      aria: { role: 'listitem', tabindex: '0', label: `${xVal}: ${yVal}` },
      data: d,
    };

    if (angle !== 0) {
      node.transform = `rotate(${angle}, ${xPos}, ${yPos})`;
    }

    nodes.push(node);
  }

  return nodes;
}
