import { describe, expect, it } from 'vitest';
import { hits, makeWay, obstaclesOf } from '../src/label-avoid';
import type { TextNode } from '../src/scene-types';

describe('label-avoid', () => {
  const label = (): TextNode => ({ type: 'text', x: 50, y: 50, text: '100', textAnchor: 'middle', dy: '-0.301em', fontSize: 10 });
  const bounds = { x0: 0, x1: 200, y0: 0, y1: 200 };

  it('reads lines and areas as segments, points as boxes', () => {
    const obs = obstaclesOf([
      { type: 'path', d: 'M0,10L20,30L40,10' },
      { type: 'path', d: 'M-3,0A3,3,0,1,1,3,0A3,3,0,1,1,-3,0', transform: 'translate(100,100)' },
      { type: 'rect', x: 0, y: 0, width: 5, height: 5 },
    ]);
    expect(obs.filter(o => o.kind === 'segment')).toHaveLength(2);
    expect(obs.filter(o => o.kind === 'box')).toHaveLength(2);
  });

  it('moves up past a line crossing the label and stops once clear', () => {
    const node = label();
    const line = obstaclesOf([{ type: 'path', d: 'M0,42L100,42' }]);
    const box = makeWay(node, 'up', line, bounds);
    expect(hits(box, line)).toBe(false);
    expect(box.y1).toBeLessThan(42);
    expect(box.y1).toBeGreaterThan(38);
  });

  it('stays put when there is no free room inside the panel', () => {
    const node = label();
    const wall = obstaclesOf([{ type: 'rect', x: 0, y: 0, width: 200, height: 60 }]);
    makeWay(node, 'up', wall, bounds);
    expect(node.y).toBe(50);
  });

  it('moves a bar label right, past a marker beside the bar end', () => {
    const node: TextNode = { type: 'text', x: 50, y: 50, text: '100', textAnchor: 'start', dx: 3, fontSize: 10 };
    const marker = obstaclesOf([{ type: 'rect', x: 55, y: 40, width: 4, height: 20 }]);
    makeWay(node, 'right', marker, bounds);
    expect(node.dx!).toBeGreaterThan(9);
  });
});
