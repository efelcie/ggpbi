import { HlineGeomConfig } from '../types';
import { BoundPoint } from '../bind-data';
import type { LineNode } from '../scene-types';
import { linetypeToDasharray, referenceLinePositions, REFLINE_DEFAULT_COLOR } from './util';

// ---------------------------------------------------------------------------
// Hline Scene Builder — pure geometry computation, no DOM
// ---------------------------------------------------------------------------

/**
 * Compute horizontal reference lines as SceneNodes (ggplot2 geom_hline).
 *
 * Two forms, as in ggplot2. A fixed `config.yintercept` ignores the rows
 * and draws the same lines in every panel. Without it the lines come from
 * the rows' `yintercept` aesthetic (`aes(yintercept = field)`): one per
 * distinct value in this panel's rows. Each line spans the full panel
 * width. Intercepts outside the y domain extrapolate and get cut by the
 * panel clip. On a band y scale a number counts levels as in ggplot2
 * (level k at k, 2.5 between the second and third band). Lines carry no
 * datum: not selectable, no tooltip.
 */
export function hlineToScene(
  points: BoundPoint[],
  _xScale: any,
  yScale: any,
  config: HlineGeomConfig,
  _colorScale?: any,
  innerWidth = 0,
): LineNode[] {
  return referenceLinePositions(points, yScale, config.yintercept, 'yintercept', 'geom_hline', config.naRm)
    .map((y): LineNode => ({
      type: 'line',
      class: 'ggpbi-hline',
      x1: 0,
      x2: innerWidth,
      y1: y,
      y2: y,
      style: {
        stroke: config.color ?? REFLINE_DEFAULT_COLOR,
        strokeWidth: config.size ?? 1,
        strokeDasharray: linetypeToDasharray(config.linetype) ?? undefined,
        opacity: config.alpha ?? 1,
      },
    }));
}
