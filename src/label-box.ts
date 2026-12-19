import { TICK_LINE_HEIGHT } from './geoms/util';
import { textWidthPx } from './text-width';

export interface LabelBox { left: number; right: number; top: number; bottom: number }

/**
 * The boxes of an axis's labels, for finding overlaps. Measured in the DOM
 * where there is a layout. A chart drawn while its report page is still
 * hidden has none (every rect is 0×0), and neither has a server-side
 * render: then all boxes are worked out from the label attributes. Never a
 * mix, the two have different origins. `undefined`: an empty label.
 */
export function labelBoxes(nodes: SVGTextElement[], axis: Element, fontSize: number): Array<LabelBox | undefined> {
  const rects = nodes.map(n => (typeof n.getBoundingClientRect === 'function' ? n.getBoundingClientRect() : undefined));
  const sized = (r: LabelBox | undefined) => r !== undefined && (r.right > r.left || r.bottom > r.top);
  if (rects.some(sized)) return rects.map(r => (sized(r) ? r : undefined));
  return nodes.map(n => estimatedBox(n, axis, fontSize));
}

/** A length attribute in px; `em` follows the font size. */
function lengthOf(el: Element, name: string, fontSize: number): number {
  const raw = el.getAttribute(name) ?? '';
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n * (raw.endsWith('em') ? fontSize : 1) : 0;
}

/** Box of a label relative to its axis group, from the attributes it is drawn with. */
function estimatedBox(node: SVGTextElement, axis: Element, fontSize: number): LabelBox | undefined {
  const spans = Array.from(node.querySelectorAll('tspan'));
  const lines = (spans.length > 0 ? spans : [node]).map(n => n.textContent ?? '');
  const width = Math.max(...lines.map(l => textWidthPx(l, fontSize)));
  if (!(width > 0)) return undefined;

  const first: Element = spans[0] ?? node;
  let x = lengthOf(first, 'x', fontSize) + lengthOf(first, 'dx', fontSize);
  let baseline = lengthOf(node, 'y', fontSize) + lengthOf(first, 'dy', fontSize);
  let anchor = '';
  for (let el: Element | null = node; el; el = el.parentElement) {
    if (!anchor) anchor = el.getAttribute('text-anchor') ?? '';
    if (el === axis) break;
    const t = /translate\(\s*(-?[\d.e+-]+)(?:[\s,]+(-?[\d.e+-]+))?/.exec(el.getAttribute('transform') ?? '');
    if (t) {
      x += Number(t[1]);
      baseline += Number(t[2] ?? 0);
    }
  }
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  // Ascent and descent of the usual sans-serif fonts.
  return {
    left,
    right: left + width,
    top: baseline - 0.9 * fontSize,
    bottom: baseline + ((lines.length - 1) * TICK_LINE_HEIGHT + 0.22) * fontSize,
  };
}
