/**
 * The category axis on the zero line (theme `axisLineAtZero`): where the
 * category names go, and the room they need above it.
 */
import type { BoundPoint } from './bind-data';
import type { GeomConfig } from './types';

/** How far the columns of one category reach: [down, up], 0 included. */
export type Reach = [number, number];

export const categoryKey = (v: unknown): string => (v instanceof Date ? `d${v.getTime()}` : String(v));

/** The furthest a column reaches down and up at each category. */
export function columnReach(geoms: GeomConfig[], layerData: BoundPoint[][]): Map<string, Reach> {
  const reach = new Map<string, Reach>();
  geoms.forEach((geom, li) => {
    if (geom?.type !== 'bar' && geom?.type !== 'col') return;
    for (const p of (layerData[li] ?? []) as Array<BoundPoint & { _v0?: number; _v1?: number }>) {
      const k = categoryKey(p.x);
      const r = reach.get(k) ?? [0, 0];
      for (const v of [p.y, p._v0, p._v1]) {
        if (typeof v === 'number' && Number.isFinite(v)) { r[0] = Math.min(r[0], v); r[1] = Math.max(r[1], v); }
      }
      reach.set(k, r);
    }
  });
  return reach;
}

/** The category's columns point down only: its name goes above the line. */
export const pointsDown = (r: Reach | undefined): boolean => r !== undefined && r[0] < 0 && r[1] <= 0;

/**
 * A category with columns on both sides of zero leaves no free spot at the
 * line: then all names go below the panel.
 */
export const namesBelowPanel = (reach: Map<string, Reach>): boolean =>
  [...reach.values()].some(([down, up]) => down < 0 && up > 0);

/**
 * Widen a linear value scale so that `roomPx` lie above its zero: the line
 * of names over columns that all point down. A scale that ends below zero
 * is left alone.
 */
export function keepRoomAboveZero(
  scale: { domain(): unknown[]; domain(d: [number, number]): unknown; range(): unknown[] },
  roomPx: number,
): void {
  const [lo, hi] = scale.domain().map(Number);
  const size = Math.abs(Number(scale.range()[1]) - Number(scale.range()[0]));
  if (!(lo < 0 && hi >= 0) || !(size > 2 * roomPx)) return;
  if (hi / (hi - lo) * size >= roomPx) return;
  scale.domain([lo, roomPx * -lo / (size - roomPx)]);
}
