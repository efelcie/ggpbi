/**
 * The look of a selection made in another Power BI visual.
 *
 * The scene builders draw the selected share of bars, bins, lines and
 * areas as extra nodes (`ggpbi-xhl-share`) and mark their base `out`. This
 * painter gives every mark that is not (or not wholly) selected the
 * selection look after rendering: the base marks, and every clickable
 * mark whose rows are all un-selected (points, labels, segments, and the
 * v1 fallback geoms: boxplot, violin, density, smooth).
 *
 * It paints the DOM, not the scene styles, so the own-look record shared
 * with `Selection` (mark-look.ts) always holds the mark's real own look.
 * It needs no `Selection` object: dashboards have none.
 */
import * as d3 from 'd3';
import type { DataPoint } from './types';
import { isRowHighlighted } from './cross-highlight';
import { CROSS_HIGHLIGHT_SHARE_CLASS } from './scene-types';
import { ownLookOf, paintTargets, paintOut, restoreOwn, type LookConfig } from './mark-look';

export class CrossHighlightLook {
  /** Marks this painter painted out, so suspend() gives exactly them back. */
  private painted = new Set<Element>();
  private rowsByEl = new WeakMap<Element, DataPoint[]>();

  constructor(
    private readonly root: Element,
    private readonly rowsOf: (el: Element, d: unknown) => DataPoint[],
    private readonly look: LookConfig,
  ) {}

  /**
   * Shares visible. Marks with `data-xhl="out"`, or whose rows are all
   * un-selected, take the selection look; the others keep their own.
   */
  paint(): void {
    for (const s of this.shares()) s.style.removeProperty('display');
    for (const el of this.marks()) {
      // Selection by colour (selectedFill): the mark keeps its own look at
      // full strength, and its share carries the colour. Also when the
      // selection matches nothing here (no share at all): decided
      // 2026-12-02, same as a click in the visual itself.
      if (el.hasAttribute('data-selected-fill')) continue;
      for (const t of paintTargets(el)) ownLookOf(t);
      if (this.isOut(el)) {
        paintOut(el, this.look);
        this.painted.add(el);
      } else if (this.painted.delete(el)) {
        restoreOwn(el);
      }
    }
  }

  /**
   * An own selection decides the look alone (plan decision 5): shares
   * hidden, every mark this painter painted gets its own look back.
   */
  suspend(): void {
    for (const s of this.shares()) s.style.display = 'none';
    for (const el of this.painted) restoreOwn(el);
    this.painted.clear();
  }

  /** Clickable marks and base marks; not hit twins, not shares. */
  private marks(): Element[] {
    return Array.from(this.root.querySelectorAll('[data-select], [data-xhl="out"]'))
      .filter(el => !el.classList.contains('ggpbi-hit') && !el.closest('.ggpbi-hit-layer'));
  }

  private shares(): SVGElement[] {
    return Array.from(this.root.querySelectorAll<SVGElement>(`.${CROSS_HIGHLIGHT_SHARE_CLASS}`));
  }

  /** A base mark, or a mark none of whose rows is selected. */
  private isOut(el: Element): boolean {
    if (el.getAttribute('data-xhl') === 'out') return true;
    let rows = this.rowsByEl.get(el);
    if (!rows) {
      rows = this.rowsOf(el, d3.select(el).datum());
      this.rowsByEl.set(el, rows);
    }
    return !rows.some(isRowHighlighted);
  }
}
