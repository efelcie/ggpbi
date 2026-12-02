/**
 * Click any element (#321, step 2) — end to end through the renderer.
 *
 * Each click must reach Power BI with exactly the rows the element stands
 * for: a line its series (within its facet panel), a box its category, a
 * histogram bin the rows it counted, a legend entry on a stat chart the
 * source rows of its colour — never computed rows without selection ids.
 */
import { describe, it, expect, vi } from 'vitest';
import { ggpbi } from '../src/index';
import type { DataPoint, GeomConfig } from '../src/types';
import { renderVisual } from './helpers/pbi-host';

function mockManager() {
  let current: string[] = [];
  return {
    select: vi.fn((ids: string | string[], multi: boolean) => {
      const arr = Array.isArray(ids) ? ids : [ids];
      if (multi) {
        for (const id of arr) {
          const i = current.indexOf(id);
          if (i >= 0) current.splice(i, 1); else current.push(id);
        }
      } else if (arr.length === current.length && arr.every((id) => current.includes(id))) {
        current = [];
      } else {
        current = [...arr];
      }
      return Promise.resolve([...current]);
    }),
    clear: vi.fn(() => { current = []; return Promise.resolve(); }),
    showContextMenu: vi.fn(() => Promise.resolve()),
    get state() { return [...current].sort(); },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const click = (el: Element | null | undefined, shift = false) => {
  expect(el, 'element to click').toBeTruthy();
  el!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: shift }));
};

/** Rows with selection ids: r0, r1, … */
const withIds = (rows: DataPoint[]) => rows.map((r, i) => ({ ...r, __selectionId: `r${i}` }));
const idsWhere = (rows: DataPoint[], pred: (r: DataPoint) => boolean) =>
  rows.filter(pred).map((r) => r.__selectionId as string).sort();

function draw(rows: DataPoint[], aes: Record<string, string>, geom: GeomConfig['type'], opts: Record<string, unknown> = {}, facet?: Record<string, unknown>) {
  const manager = mockManager();
  const container = document.createElement('div');
  document.body.appendChild(container);
  let b = ggpbi().data(rows).aes(aes as any).geom(geom as any, opts as any).size(600, 400)
    .selection({ selectionManager: manager });
  if (facet) b = b.facet(facet as any);
  const svg = b.renderTo(container);
  return { svg, manager };
}

const series = withIds([
  { x: 1, y: 3, g: 'a', f: 'L' }, { x: 2, y: 5, g: 'a', f: 'L' }, { x: 3, y: 4, g: 'a', f: 'L' },
  { x: 1, y: 2, g: 'b', f: 'L' }, { x: 2, y: 6, g: 'b', f: 'L' }, { x: 3, y: 7, g: 'b', f: 'L' },
  { x: 1, y: 4, g: 'a', f: 'R' }, { x: 2, y: 2, g: 'a', f: 'R' }, { x: 3, y: 5, g: 'a', f: 'R' },
]);

describe('click any element', () => {
  it('a line selects its whole series', async () => {
    const rows = series.filter((r) => r.f === 'L');
    const { svg, manager } = draw(rows, { x: 'x', y: 'y', color: 'g' }, 'line');
    const lineA = svg.querySelectorAll('path.ggpbi-line')[0];
    click(lineA);
    await flush();
    const first = manager.state;
    expect([idsWhere(rows, (r) => r.g === 'a'), idsWhere(rows, (r) => r.g === 'b')]).toContainEqual(first);
    expect(first.length).toBe(3);
  });

  it('the invisible hit path selects the same series as its line', async () => {
    const rows = series.filter((r) => r.f === 'L');
    const { svg, manager } = draw(rows, { x: 'x', y: 'y', color: 'g' }, 'line');
    click(svg.querySelectorAll('path.ggpbi-hit')[1]);
    await flush();
    const viaHit = manager.state;
    click(svg.querySelectorAll('path.ggpbi-hit')[1]); // clear
    await flush();
    click(svg.querySelectorAll('path.ggpbi-line')[1]);
    await flush();
    expect(manager.state).toEqual(viaHit);
    expect(viaHit.length).toBe(3);
  });

  it('a line keeps to its facet panel', async () => {
    const { svg, manager } = draw(series, { x: 'x', y: 'y', color: 'g' }, 'line', {}, { wrap: 'f' });
    const lines = Array.from(svg.querySelectorAll('path.ggpbi-line'));
    expect(lines.length).toBe(3);
    const picked: string[][] = [];
    for (const line of lines) {
      click(line);
      await flush();
      picked.push(manager.state);
      click(line);
      await flush();
    }
    expect(picked).toContainEqual(idsWhere(series, (r) => r.g === 'a' && r.f === 'R'));
    expect(picked).toContainEqual(idsWhere(series, (r) => r.g === 'a' && r.f === 'L'));
  });

  it('the other series fade; the clicked line keeps its own look', async () => {
    const rows = series.filter((r) => r.f === 'L');
    const { svg } = draw(rows, { x: 'x', y: 'y', color: 'g' }, 'line');
    const [lineA, lineB] = Array.from(svg.querySelectorAll('path.ggpbi-line')) as SVGElement[];
    click(lineA);
    expect(lineA.style.opacity).toBe('');
    expect(lineB.style.opacity).not.toBe('');
    expect(Number(lineB.style.opacity)).toBeLessThan(1);
  });

  it('a box selects its category', async () => {
    const rows = withIds([
      { c: 'p', y: 1 }, { c: 'p', y: 2 }, { c: 'p', y: 3 }, { c: 'q', y: 4 }, { c: 'q', y: 5 },
    ]);
    const { svg, manager } = draw(rows, { x: 'c', y: 'y' }, 'boxplot');
    const box = svg.querySelectorAll('g.ggpbi-boxplot')[1];
    click(box.querySelector('rect, path'));
    await flush();
    expect([idsWhere(rows, (r) => r.c === 'p'), idsWhere(rows, (r) => r.c === 'q')]).toContainEqual(manager.state);
  });

  /** Click every drawn bar once (then clear); the selections it made. */
  async function selectionsOfBars(svg: SVGSVGElement, manager: ReturnType<typeof mockManager>) {
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar')).filter((b) => Number(b.getAttribute('height')) > 0);
    const out: string[][] = [];
    for (const bar of bars) {
      click(bar);
      await flush();
      out.push(manager.state);
      click(bar);
      await flush();
    }
    return out;
  }

  it('histogram bins select exactly the rows they counted: every row once, none twice', async () => {
    const rows = withIds([1, 1.5, 2, 2.5, 8, 9, 9.5].map((v) => ({ v })));
    const { svg, manager } = draw(rows, { x: 'v' }, 'histogram', { bins: 3 });
    const picked = await selectionsOfBars(svg, manager);
    expect(picked.length).toBeGreaterThan(1);
    expect(picked.flat().sort()).toEqual(rows.map((r) => r.__selectionId as string).sort());
  });

  it('histogram bins with colour select only their own colour', async () => {
    const rows = withIds([1, 1.2, 2, 2.2, 8, 8.5, 9, 9.5].map((v, i) => ({ v, g: i % 2 ? 'a' : 'b' })));
    const { svg, manager } = draw(rows, { x: 'v', color: 'g' }, 'histogram', { bins: 2 });
    const picked = await selectionsOfBars(svg, manager);
    expect(picked.flat().sort()).toEqual(rows.map((r) => r.__selectionId as string).sort());
    const colourOf = new Map(rows.map((r) => [r.__selectionId as string, r.g]));
    for (const sel of picked) expect(new Set(sel.map((id) => colourOf.get(id))).size).toBe(1);
  });

  it('a violin selects its category', async () => {
    const rows = withIds([
      { c: 'p', y: 1 }, { c: 'p', y: 2 }, { c: 'p', y: 3 }, { c: 'q', y: 4 }, { c: 'q', y: 5 }, { c: 'q', y: 7 },
    ]);
    const { svg, manager } = draw(rows, { x: 'c', y: 'y' }, 'violin');
    const violins = svg.querySelectorAll('.ggpbi-violin');
    expect(violins.length).toBe(2);
    click(violins[0]);
    await flush();
    expect([idsWhere(rows, (r) => r.c === 'p'), idsWhere(rows, (r) => r.c === 'q')]).toContainEqual(manager.state);
  });

  it('a density curve selects its colour series', async () => {
    const rows = withIds([1, 2, 2.5, 3, 6, 7, 7.5, 8].map((v, i) => ({ v, g: i < 4 ? 'a' : 'b' })));
    const { svg, manager } = draw(rows, { x: 'v', color: 'g' }, 'density');
    click(svg.querySelector('path.ggpbi-density'));
    await flush();
    expect([idsWhere(rows, (r) => r.g === 'a'), idsWhere(rows, (r) => r.g === 'b')]).toContainEqual(manager.state);
  });

  it('a Y-only boxplot (no X field) selects all its rows', async () => {
    const rows = withIds([1, 2, 3, 4, 9].map((y) => ({ y })));
    const { svg, manager } = draw(rows, { y: 'y' }, 'boxplot');
    click(svg.querySelector('g.ggpbi-boxplot rect, g.ggpbi-boxplot path'));
    await flush();
    expect(manager.state).toEqual(rows.map((r) => r.__selectionId as string).sort());
  });

  it("a line groups by the line's own aesthetics, not by shape", async () => {
    const rows = withIds([
      { x: 1, y: 1, g: 'a', s: 'u' }, { x: 2, y: 2, g: 'a', s: 'v' }, { x: 3, y: 3, g: 'a', s: 'u' },
      { x: 1, y: 3, g: 'b', s: 'v' }, { x: 2, y: 1, g: 'b', s: 'u' },
    ]);
    const { svg, manager } = draw(rows, { x: 'x', y: 'y', color: 'g', shape: 's' }, 'line');
    click(svg.querySelector('path.ggpbi-line'));
    await flush();
    expect([idsWhere(rows, (r) => r.g === 'a'), idsWhere(rows, (r) => r.g === 'b')]).toContainEqual(manager.state);
  });

  it('a legend entry on a histogram selects the source rows of its colour', async () => {
    const rows = withIds([1, 2, 3, 7, 8, 9].map((v, i) => ({ v, g: i < 3 ? 'a' : 'b' })));
    const { svg, manager } = draw(rows, { x: 'v', color: 'g' }, 'histogram', { bins: 3 });
    const entry = Array.from(svg.querySelectorAll('.ggpbi-legend-entry')).find((e) => e.getAttribute('data-label') === 'b');
    click(entry);
    await flush();
    expect(manager.state).toEqual(idsWhere(rows, (r) => r.g === 'b'));
  });

  it.each([
    ['a summed bar (stat sum)', 'col', { stat: 'sum' }, { x: 'c', y: 'v' }],
    ['a counted bar (stat count)', 'bar', {}, { x: 'c' }],
  ] as const)('%s selects every row it adds up', async (_name, geom, opts, aes) => {
    const rows = withIds([
      { c: 'p', v: 1 }, { c: 'p', v: 2 }, { c: 'q', v: 3 }, { c: 'p', v: 4 }, { c: 'q', v: 5 },
    ]);
    const { svg, manager } = draw(rows, aes as any, geom, opts as any);
    const bars = Array.from(svg.querySelectorAll('.ggpbi-bar'));
    expect(bars.length).toBe(2);
    const picked: string[][] = [];
    for (const bar of bars) {
      click(bar);
      await flush();
      picked.push(manager.state);
      click(bar);
      await flush();
    }
    expect(picked).toContainEqual(idsWhere(rows, (r) => r.c === 'p'));
    expect(picked).toContainEqual(idsWhere(rows, (r) => r.c === 'q'));
  });

  it("right-click: a line or a box opens the visual's menu, a point its own", () => {
    const rows = series.filter((r) => r.f === 'L');
    const right = (el: Element | null) =>
      el!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    const lineChart = draw(rows, { x: 'x', y: 'y', color: 'g' }, 'line');
    right(lineChart.svg.querySelector('path.ggpbi-line'));
    expect(lineChart.manager.showContextMenu).toHaveBeenLastCalledWith({}, expect.anything());

    const pointChart = draw(rows, { x: 'x', y: 'y' }, 'point');
    right(pointChart.svg.querySelector('.ggpbi-point'));
    expect(pointChart.manager.showContextMenu.mock.calls.at(-1)?.[0]).toMatch(/^r\d$/);
  });

  it('reference lines do nothing on click', async () => {
    const rows = series.filter((r) => r.f === 'L');
    const { svg, manager } = draw(rows, { x: 'x', y: 'y' }, 'hline', { yintercept: 4 });
    click(svg.querySelector('.ggpbi-hline'));
    await flush();
    expect(manager.select).not.toHaveBeenCalled();
  });
});

describe('Power BI dashboards', () => {
  it('no click handling where the host disallows interactions', () => {
    const { container } = renderVisual({
      categories: [{ name: 'Car', role: 'x', values: ['a', 'b', 'c'] }],
      measures: [{ name: 'mpg', values: [21, 22.8, 18.7] }],
      allowInteractions: false,
    });
    const bars = Array.from(container.querySelectorAll('.ggpbi-bar')) as SVGElement[];
    expect(bars.length).toBe(3);
    for (const b of bars) expect(b.style.cursor).not.toBe('pointer');
    bars[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(bars[1].style.opacity).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Points always win: series click targets sit below every layer
// ---------------------------------------------------------------------------

describe('points keep their clicks and tooltips under series marks', () => {
  const pts = withIds(Array.from({ length: 10 }, (_, i) => ({ x: i, y: (i % 3) + i / 2 })));
  const drawLayers = () => {
    const manager = mockManager();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const svg = ggpbi().data(pts).aes({ x: 'x', y: 'y' })
      .geom('point').geom('smooth', { method: 'lm' })
      .size(600, 400).selection({ selectionManager: manager }).renderTo(container);
    return { svg, manager };
  };

  it('series targets live in one layer at the bottom of the panel; visible series marks let the pointer through', () => {
    const { svg } = drawLayers();
    const clip = svg.querySelector('.ggpbi-geom-clip')!;
    const hitLayer = clip.firstElementChild!;
    expect(hitLayer.getAttribute('class')).toBe('ggpbi-hit-layer');
    // The smooth line's hit path and a transparent twin of the band.
    expect(hitLayer.querySelectorAll('.ggpbi-hit').length).toBe(2);
    for (const t of Array.from(hitLayer.children) as SVGElement[]) {
      for (const el of [t, ...Array.from(t.querySelectorAll('*'))]) {
        for (const paint of ['fill', 'stroke']) {
          const v = el.getAttribute(paint);
          expect(v == null || v === 'none' || v === 'transparent', `${paint}=${v}`).toBe(true);
        }
      }
    }
    const visibleSeries = Array.from(svg.querySelectorAll('.ggpbi-smooth-line, .ggpbi-smooth-ribbon')) as SVGElement[];
    expect(visibleSeries.length).toBe(2);
    for (const m of visibleSeries) expect(m.style.pointerEvents).toBe('none');
    for (const p of Array.from(svg.querySelectorAll('.ggpbi-point')) as SVGElement[]) {
      expect(p.style.pointerEvents).toBe('all');
    }
  });

  it("a click on the band's target selects the band's series", async () => {
    const { svg, manager } = drawLayers();
    const bandTarget = Array.from(svg.querySelectorAll('.ggpbi-hit-layer .ggpbi-hit'))
      .find((t) => t.getAttribute('pointer-events') !== 'stroke')!;
    click(bandTarget);
    await flush();
    expect(manager.state.length).toBe(pts.length);
  });

  it('a hollow point is clickable on its whole shape, not only its outline', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const svg = ggpbi().data(pts).aes({ x: 'x', y: 'y' }).geom('point', { shape: 'circleOpen' })
      .size(400, 300).selection({}).renderTo(container);
    const p = svg.querySelector('.ggpbi-point') as SVGElement;
    expect(p.getAttribute('fill')).toBe('none');
    expect(p.style.pointerEvents).toBe('all');
  });

  it('arrow keys move between points, skipping series marks', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const svg = ggpbi().data(pts).aes({ x: 'x', y: 'y' }).geom('line').geom('point')
      .size(400, 300).renderTo(container);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect((document.activeElement as Element | null)?.getAttribute('class')).toContain('ggpbi-point');
  });
});

describe('dashboards: hit paths stay inert', () => {
  it('without selection, no target catches the pointer above the points', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const svg = ggpbi().data(series).aes({ x: 'x', y: 'y', color: 'g' }).geom('point').geom('line')
      .size(400, 300).selection({ enabled: false }).renderTo(container);
    const hits = Array.from(svg.querySelectorAll('.ggpbi-hit'));
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.getAttribute('pointer-events')).toBe('none');
  });
});

describe('Power BI: a series is part of each row id', () => {
  it('with Color as grouped series, rows of different colours get different ids', () => {
    const { visual } = renderVisual({
      categories: [{ name: 'Month', role: 'x', values: ['Jan', 'Feb', 'Mar'] }],
      measures: [
        { name: 'Sales', values: [1, 2, 3], group: 'North' },
        { name: 'Sales', values: [4, 5, 6], group: 'South' },
      ],
      seriesField: 'Region',
      objects: { layer1: { type: 'line' } },
    });
    const rows = (visual as any).lastData as DataPoint[];
    expect(rows.length).toBe(6);
    const keys = rows.map((r) => (r.__selectionId as { getKey(): string }).getKey());
    expect(keys.filter((k) => k.endsWith('|North')).length).toBe(3);
    expect(keys.filter((k) => k.endsWith('|South')).length).toBe(3);
  });
});
