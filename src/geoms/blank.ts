import type { SceneNode } from '../scene-types';

/**
 * ggplot2 geom_blank(): no marks. The layer's values still reach the
 * scales through the pipeline, so it only widens the axes.
 */
export function blankToScene(): SceneNode[] {
  return [];
}
