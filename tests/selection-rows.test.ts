/**
 * One mark, many rows (#321, step 2).
 *
 * A line, a box or a histogram bin stands for several source rows. A
 * click selects all of them; the mark shows as selected when any of its
 * rows is; and Power BI's answer (selection ids) is matched against every
 * row behind the marks, not just one representative per mark.
 */
import { describe, it, expect, vi } from 'vitest';
import * as d3 from 'd3';
import { Selection, SELECTION_GREY } from '../src/selection';
import type { DataPoint, SelectionConfig } from '../src/types';

/** Power BI's SelectionManager with real toggle semantics (see selection-group.test). */
function mockManager(initial: string[] = []) {
  let current = [...initial];
  return {
    select: vi.fn((ids: string | string[], multi: boolean) => {
      const arr = Array.isArray(ids) ? ids : [ids];
      if (multi) {
        for (const id of arr) {
          const i = current.indexOf(id);
          if (i >= 0) current.splice(i, 1);
          else current.push(id);
        }
      } else if (arr.length === current.length && arr.every((id) => current.includes(id))) {
        current = [];
      } else {
        current = [...arr];
      }
      return Promise.resolve([...current]);
    }),
    clear: vi.fn(() => { current = []; return Promise.resolve(); }),
    get state() { return current; },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const a1 = { s: 'A', v: 1, __selectionId: 'a1' };
const a2 = { s: 'A', v: 2, __selectionId: 'a2' };
const b1 = { s: 'B', v: 1, __selectionId: 'b1' };
const rowsOfSeries: Record<string, DataPoint[]> = { A: [a1, a2], B: [b1] };

/** Two series marks (lines A and B); each datum is its first row. */
function seriesMarks(config: SelectionConfig = {}, tag: 'path' | 'g' = 'path') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const svg = d3.select(container).append('svg');
  const sel = svg.selectAll(tag)
    .data([{ datum: a1 }, { datum: b1 }])
    .join(tag)
    .attr('data-select', 'group');
  if (tag === 'path') sel.attr('stroke', '#123456').attr('fill', 'none');
  else {
    sel.append('rect').attr('fill', '#123456').attr('stroke', '#654321');
    sel.append('line').attr('stroke', '#654321');
  }
  const selection = new Selection(config);
  selection.attach(sel as any, (_el, d) => rowsOfSeries[(d.datum as DataPoint).s]);
  return { selection, nodes: sel.nodes() as SVGElement[] };
}

const click = (el: Element, shift = false) =>
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: shift }));

describe('a mark that stands for several rows', () => {
  it('a click selects all its rows through the manager; a re-click clears', async () => {
    const manager = mockManager();
    const { nodes } = seriesMarks({ selectionManager: manager });

    click(nodes[0]);
    await flush();
    expect([...manager.state].sort()).toEqual(['a1', 'a2']);

    click(nodes[0]);
    await flush();
    expect(manager.state).toEqual([]);
  });

  it('shows as selected when any of its rows is selected', () => {
    const { selection, nodes } = seriesMarks();
    selection.select([a2]); // a2 is not the mark's datum
    expect(nodes[0].style.opacity).toBe('');
    expect(nodes[1].style.opacity).toBe('0.3');
  });

  it("the manager's answer is matched over every row behind the marks", () => {
    const { selection, nodes } = seriesMarks();
    selection.adoptManagerState(['a2']);
    expect(selection.getSelected()).toEqual([a2]);
    expect(nodes[0].style.opacity).toBe('');
    expect(nodes[1].style.opacity).toBe('0.3');
  });

  it('grey paints the parts of a group mark (a box) and restores them', () => {
    const { selection, nodes } = seriesMarks({ style: 'grey' }, 'g');
    selection.select([a1]);
    const [rect, line] = Array.from(nodes[1].children);
    expect(rect.getAttribute('fill')).toBe(SELECTION_GREY);
    expect(rect.getAttribute('stroke')).toBe(SELECTION_GREY);
    expect(line.getAttribute('stroke')).toBe(SELECTION_GREY);
    // The selected box keeps its colours.
    expect(nodes[0].children[0].getAttribute('fill')).toBe('#123456');

    selection.clear();
    expect(rect.getAttribute('fill')).toBe('#123456');
    expect(rect.getAttribute('stroke')).toBe('#654321');
    expect(line.getAttribute('stroke')).toBe('#654321');
  });
});
