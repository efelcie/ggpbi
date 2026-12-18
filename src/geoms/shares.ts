/**
 * Cross-highlight shares: the part of a mark selected in another Power BI
 * visual, drawn solid with the same geometry over the faded full mark —
 * the way Power BI's own visuals show it (approach B).
 *
 * Share nodes come after all base nodes of a layer, so a stacked segment
 * never covers the share of the segment beneath it. They carry no
 * `select` and no aria: clicks, tooltips and focus go to the mark.
 */
import * as d3 from 'd3';
import type { PositionType } from '../types';
import type { BoundPoint } from '../bind-data';
import type { PositionedPoint } from '../position';
import { CROSS_HIGHLIGHT_SHARE_CLASS, type NodeStyle, type PathNode, type RectNode } from '../scene-types';

/** Pixel position of value 0, with the fallback the bar builders use. */
function zeroPx(valScale: (v: number) => number, isHorizontal: boolean): number {
  try { return valScale(0); }
  catch { return isHorizontal ? 0 : (valScale as unknown as { range(): number[] }).range()[0]; }
}

/**
 * Mark every base that belongs to an active cross-highlight as `out`
 * (it takes the faded look) and return one solid rect per base with a
 * non-null, non-zero share: same band, value extent replaced.
 *
 * - stack / fill: `[_s0, _s1]`, the consolidated share of the series block;
 * - identity / dodge: `[0, share]`. A non-additive measure (an average)
 *   can exceed its bar; the share is drawn as it is, the axis stays.
 *
 * The share keeps the base's own look. On a layer that shows selection
 * by colour (`selectedFill`) it takes that colour instead.
 */
export function barShares(
  bases: RectNode[],
  valScale: (v: number) => number,
  isHorizontal: boolean,
  position: PositionType,
  selectedFill?: string,
): RectNode[] {
  const stacked = position === 'stack' || position === 'fill';
  let zero: number | undefined;
  const shares: RectNode[] = [];

  for (const base of bases) {
    const d = base.data as PositionedPoint | undefined;
    if (!d?.hl) continue;
    base.crossHighlight = 'out';

    let a: number;
    let b: number;
    if (stacked) {
      if (d._s0 == null || d._s1 == null) continue;
      a = valScale(d._s0);
      b = valScale(d._s1);
    } else {
      const share = isHorizontal ? d.hl.x : d.hl.y;
      if (share == null || !Number.isFinite(share) || share === 0) continue;
      zero ??= zeroPx(valScale, isHorizontal);
      a = zero;
      b = valScale(share);
    }
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;

    const lo = Math.min(a, b);
    const extent = Math.abs(a - b);
    shares.push({
      type: 'rect',
      class: CROSS_HIGHLIGHT_SHARE_CLASS,
      crossHighlight: 'share',
      x: isHorizontal ? lo : base.x,
      y: isHorizontal ? base.y : lo,
      width: isHorizontal ? extent : base.width,
      height: isHorizontal ? base.height : extent,
      style: { ...base.style, ...(selectedFill && { fill: selectedFill }) },
    });
  }

  return shares;
}

// ---------------------------------------------------------------------------
// Lines and areas
// ---------------------------------------------------------------------------

/**
 * The maximal runs of consecutive points whose share is set (`hl.y` not
 * null) and that `valid` accepts. A NA point or an un-selected row ends a
 * run, so the share line has gaps where the selection has them.
 */
export function highlightRuns(sorted: BoundPoint[], valid: (p: BoundPoint) => boolean): BoundPoint[][] {
  const runs: BoundPoint[][] = [];
  let run: BoundPoint[] = [];
  for (const p of sorted) {
    const share = p.hl?.y;
    if (share != null && Number.isFinite(share) && valid(p)) {
      run.push(p);
    } else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 0) runs.push(run);
  return runs;
}

/** A share path (line, area or outline) in the series' own style. */
export function sharePath(d: string, style: NodeStyle): PathNode {
  return { type: 'path', class: CROSS_HIGHLIGHT_SHARE_CLASS, crossHighlight: 'share', d, style };
}

/**
 * A dot for a run of one highlighted row: a path through one point draws
 * nothing, and a single selected month would otherwise look like "nothing
 * matches" (design, *my call*). Radius `max(3, line width)`.
 */
export function shareDot(x: number, y: number, lineWidth: number, style: NodeStyle): PathNode {
  const r = Math.max(3, lineWidth);
  return {
    ...sharePath(d3.symbol(d3.symbolCircle, Math.PI * r * r)() ?? '', style),
    transform: `translate(${x},${y})`,
  };
}
