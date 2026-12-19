import { VlineGeomConfig } from '../types';
import { BoundPoint } from '../bind-data';
import type { LineNode } from '../scene-types';
import { linetypeToDasharray, referenceLinePositions, REFLINE_DEFAULT_COLOR } from './util';

// ---------------------------------------------------------------------------
// Vline Scene Builder — pure geometry computation, no DOM
// ---------------------------------------------------------------------------

/**
 * Compute vertical reference lines as SceneNodes (ggplot2 geom_vline).
 *
 * Two forms, as in ggplot2. A fixed `config.xintercept` (numbers, or Date
 * values on time axes) ignores the rows and draws the same lines in every
 * panel. Without it the lines come from the rows' `xintercept` aesthetic
 * (`aes(xintercept = field)`): one per distinct value in this panel's
 * rows, so facets split them like any layer. Each line spans the full
 * panel height. Intercepts outside the x domain extrapolate and get cut by
 * the panel clip. On a band x scale a number counts levels as in ggplot2
 * — level k at k, so 3.5 between the third and fourth band (a year
 * separator) — and a level of the axis, as text, sits in its band's middle.
 * Lines carry no datum: they are not selectable and show no tooltip.
 */
export function vlineToScene(
  points: BoundPoint[],
  xScale: any,
  _yScale: any,
  config: VlineGeomConfig,
  _colorScale?: any,
  _innerWidth = 0,
  innerHeight = 0,
): LineNode[] {
  return referenceLinePositions(points, xScale, config.xintercept, 'xintercept', 'geom_vline', config.naRm)
    .map((x): LineNode => ({
      type: 'line',
      class: 'ggpbi-vline',
      x1: x,
      x2: x,
      y1: 0,
      y2: innerHeight,
      style: {
        stroke: config.color ?? REFLINE_DEFAULT_COLOR,
        strokeWidth: config.size ?? 1,
        strokeDasharray: linetypeToDasharray(config.linetype) ?? undefined,
        opacity: config.alpha ?? 1,
      },
    }));
}
