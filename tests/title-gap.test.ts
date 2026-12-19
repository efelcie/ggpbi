import { describe, it, expect } from 'vitest';
import { ggpbi, themeBusiness } from '../src/index';

/**
 * The title keeps its distance to the panel: the Business charts preset leaves one
 * title line free between the title's last line and the panel.
 */
const rows = [1, 2, 3].map(x => ({ x, y: x * 10 }));


function draw(theme: Record<string, unknown>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  return ggpbi().data(rows as any).aes({ x: 'x', y: 'y' }).geom('line')
    .theme(theme as any).title('**Sales** in kEUR').size(400, 300).renderTo(container);
}

describe('room between title and panel', () => {
  it('Business charts: one title line free below the title', () => {
    const svg = draw(themeBusiness());
    const line = svg.querySelector('.ggpbi-title-line')!;
    const size = parseFloat(line.getAttribute('font-size')!);
    // the title's baseline in panel coordinates (the title group sits in the panel's group)
    const baseline = Number(line.getAttribute('y'));
    // the gap from the baseline down to the panel top (0) holds at least one more line
    expect(-baseline).toBeGreaterThanOrEqual(size * 1.25 - 0.01);
  });

  it('without the preset the title stays close, as before', () => {
    const svg = draw({});
    const line = svg.querySelector('.ggpbi-title-line')!;
    const size = parseFloat(line.getAttribute('font-size')!);
    expect(-Number(line.getAttribute('y'))).toBeLessThan(size * 1.25);
  });
});
