/**
 * How a mark looks when it is not part of a selection — one look, wherever
 * the selection came from: a click in this visual (`Selection`) or a
 * selection in another visual (`CrossHighlightLook`).
 *
 * - `fade` multiplies the mark's own opacity by `alpha` (default 0.3);
 * - `grey` paints its fill and outline `SELECTION_GREY`.
 *
 * Both painters share one record of each mark's own look, taken the first
 * time either touches it. Neither can then mistake the other's faded look
 * for the mark's own and "restore" a mark to faded.
 */
import type { SelectionConfig, SelectionStyle } from './types';

/** Unselected marks in the grey style — the Highlight card's grey. */
export const SELECTION_GREY = '#BEBEBE';

/** Fade factor for unselected marks when none is configured. */
export const DEFAULT_SELECTION_ALPHA = 0.3;

/** The resolved look for "not part of the selection". */
export interface LookConfig {
  style: SelectionStyle;
  alpha: number;
}

/**
 * A mark's own look, recorded before a selection first touches it, so
 * clearing the selection gives it back exactly — its own alpha, fill and
 * outline included.
 */
export interface OwnLook {
  inlineOpacity: string;
  /** Effective opacity: inline style wins over the attribute, 1 when unset. */
  opacity: number;
  fill: string | null;
  stroke: string | null;
}

/** A paint value the grey style may replace (not unset, none or transparent). */
export const isPaint = (v: string | null): v is string =>
  v != null && v !== 'none' && v !== 'transparent';

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The `selection` card's style and alpha, with their defaults. */
export function resolveLook(config?: Pick<SelectionConfig, 'style' | 'alpha'>): LookConfig {
  const alpha = Number(config?.alpha ?? DEFAULT_SELECTION_ALPHA);
  return {
    style: config?.style === 'grey' ? 'grey' : 'fade',
    alpha: clamp01(Number.isFinite(alpha) ? alpha : DEFAULT_SELECTION_ALPHA),
  };
}

/** Own looks, shared by every painter. Marks are new elements per render. */
const ownLooks = new WeakMap<Element, OwnLook>();

/** The mark's own look, recorded on first touch, by whoever touches first. */
export function ownLookOf(el: Element): OwnLook {
  let own = ownLooks.get(el);
  if (!own) {
    const inlineOpacity = (el as SVGElement).style?.opacity ?? '';
    const opacity = Number(inlineOpacity || (el.getAttribute('opacity') ?? 1));
    own = {
      inlineOpacity,
      opacity: Number.isFinite(opacity) ? clamp01(opacity) : 1,
      fill: el.getAttribute('fill'),
      stroke: el.getAttribute('stroke'),
    };
    ownLooks.set(el, own);
  }
  return own;
}

/** The element and, for a group (a box), every part inside it. */
export function paintTargets(el: Element): Element[] {
  return el.tagName.toLowerCase() === 'g' ? [el, ...Array.from(el.querySelectorAll('*'))] : [el];
}

/** Set or remove a paint attribute. */
export function paint(el: Element, attr: 'fill' | 'stroke', value: string | null): void {
  if (value == null) el.removeAttribute(attr);
  else el.setAttribute(attr, value);
}

/** The mark's own opacity, exactly as drawn. */
export function restoreOpacity(el: Element): void {
  const own = ownLookOf(el);
  const style = (el as SVGElement).style;
  if (!style) return;
  if (own.inlineOpacity) style.opacity = own.inlineOpacity;
  else style.removeProperty('opacity');
}

/** Faded opacity of a mark: its own × alpha, rounded to 4 decimals. */
export function fadedOpacity(el: Element, alpha: number): string {
  return String(Math.round(ownLookOf(el).opacity * alpha * 1e4) / 1e4);
}

/** Paint a mark "not part of the selection": fade it, or turn it grey. */
export function paintOut(el: Element, look: LookConfig): void {
  if (look.style === 'grey') {
    for (const t of paintTargets(el)) {
      const own = ownLookOf(t);
      paint(t, 'fill', isPaint(own.fill) ? SELECTION_GREY : own.fill);
      paint(t, 'stroke', isPaint(own.stroke) ? SELECTION_GREY : own.stroke);
    }
  } else {
    (el as SVGElement).style.opacity = fadedOpacity(el, look.alpha);
  }
}

/** Give a mark its own look back: opacity, fill and outline. */
export function restoreOwn(el: Element): void {
  for (const t of paintTargets(el)) {
    const own = ownLookOf(t);
    paint(t, 'fill', own.fill);
    paint(t, 'stroke', own.stroke);
  }
  restoreOpacity(el);
}
