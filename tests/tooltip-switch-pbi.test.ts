/**
 * Theme > Tooltips: off stops the Power BI tooltip on pointing or tapping
 * a mark (on a phone every tap opened one), while a click still selects.
 */
import { describe, it, expect } from 'vitest';
import { renderVisual, type HarnessUpdate } from './helpers/pbi-host';

const months = ['2026-01-31', '2026-02-28', '2026-03-31'].map(d => new Date(d));
const update = (tooltips: unknown[], objects?: HarnessUpdate['objects']): HarnessUpdate => ({
  categories: [{ name: 'Month End', role: 'x', values: months }],
  measures: [{ name: 'Per month', values: [3, 5, 4] }],
  objects: { layer1: { type: 'bar' }, ...objects },
  tooltips,
});

const hoverFirstBar = (container: HTMLElement) => {
  const bar = container.querySelector('.ggpbi-bar');
  expect(bar, container.innerHTML.slice(0, 300)).not.toBeNull();
  bar!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  return bar!;
};

describe('Theme > Tooltips', () => {
  it('shows the Power BI tooltip by default', () => {
    const shown: unknown[] = [];
    hoverFirstBar(renderVisual(update(shown)).container);
    expect(shown).toHaveLength(1);
  });

  it('shows none when switched off, and the bar stays clickable', () => {
    const shown: unknown[] = [];
    const bar = hoverFirstBar(renderVisual(update(shown, { theme: { tooltips: false } })).container);
    expect(shown).toHaveLength(0);
    expect((bar as SVGElement).style.pointerEvents).toBe('all');
  });
});
