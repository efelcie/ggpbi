/**
 * The group mark, scales' `label_number(big.mark =)`: `format.bigMark`
 * replaces the locale's group separator in every number that has groups —
 * axis labels (thousands, currency, display units) and label templates
 * with `,` (`{y:,}`). A narrow no-break space writes "1 040".
 * The decimal mark stays the locale's. Power BI: Theme → Thousands
 * separator.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { formatThousands, formatCurrency, formatPlain } from '../src/format';
import { renderLabelTemplate } from '../src/geoms/text';
import { ggpbi } from '../src/index';
import { renderVisual } from './helpers/pbi-host';
import type { BoundPoint } from '../src/bind-data';

const NNBSP = ' ';

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

describe('formatters', () => {
  it('a set mark replaces the locale group mark; decimals stay the locale\'s', () => {
    expect(formatThousands([1040, 2000], { locale: 'en-US', bigMark: NNBSP })).toEqual([`1${NNBSP}040`, `2${NNBSP}000`]);
    expect(formatThousands([1040.5, 2000], { locale: 'de-DE', bigMark: NNBSP, decimals: 1 })).toEqual([`1${NNBSP}040,5`, `2${NNBSP}000,0`]);
    expect(formatThousands([1040, 1234567], { locale: 'en-US', bigMark: '' })).toEqual(['1040', '1234567']);
  });

  it('unset: the locale decides, as before', () => {
    expect(formatThousands([1040], { locale: 'en-US' })).toEqual(['1,040']);
    expect(formatThousands([1040], { locale: 'de-DE' })).toEqual(['1.040']);
  });

  it('currency groups with the mark too; plain numbers have no groups', () => {
    expect(formatCurrency([1040], { locale: 'de-AT', currency: 'EUR', bigMark: NNBSP })[0]).toContain(`1${NNBSP}040`);
    expect(formatPlain([1040], { locale: 'en-US', bigMark: NNBSP })).toEqual(['1040']);
  });
});

describe('label templates', () => {
  const d = { y: 1040.5 } as unknown as BoundPoint;
  it('{y:,} groups with the mark and writes the locale decimal', () => {
    expect(renderLabelTemplate('{y:,.1f}', d, { locale: 'de-AT', bigMark: NNBSP })).toBe(`1${NNBSP}040,5`);
    expect(renderLabelTemplate('{y:,.0f}', d, { locale: 'en-US', bigMark: NNBSP })).toBe(`1${NNBSP}041`);
  });
  it('without a mark: d3-format as before', () => {
    expect(renderLabelTemplate('{y:,.1f}', d)).toBe('1,040.5');
    expect(renderLabelTemplate('{y:,.1f}', d, { locale: 'de-AT' })).toBe('1,040.5');
  });
});

describe('rendered', () => {
  const rows = [{ a: 'A', v: 1040 }, { a: 'B', v: 2480 }];

  it('axis labels and text labels of a chart', () => {
    ggpbi().data(rows).aes({ x: 'a', y: 'v', label: 'v' })
      .geom('col').geom('text', { labelTemplate: '{y:,}' })
      .scale({ y: { labels: 'thousands' } })
      .format({ locale: 'en-US', bigMark: NNBSP })
      .size(400, 300).renderTo(el);
    const ticks = [...el.querySelectorAll('.ggpbi-axis-y .tick text')].map(t => t.textContent);
    expect(ticks.some(t => t!.includes(NNBSP))).toBe(true);
    expect(ticks.some(t => t!.includes(','))).toBe(false);
    expect([...el.querySelectorAll('.ggpbi-text')].map(t => t.textContent)).toEqual([`1${NNBSP}040`, `2${NNBSP}480`]);
  });

  it('Power BI: Theme → Thousands separator, Narrow space', () => {
    const update = (bigMark?: string) => renderVisual({
      categories: [{ name: 'a', role: 'x', values: rows.map(r => r.a) }],
      measures: [{ name: 'Sum of v', values: rows.map(r => r.v) }],
      objects: {
        layer1: { enabled: true, type: 'bar' },
        scaleY: { labelFormat: 'thousands' },
        ...(bigMark && { theme: { bigMark } }),
      },
      width: 400,
      height: 300,
    }).container;
    const ticks = (root: HTMLElement) => [...root.querySelectorAll('.ggpbi-axis-y .tick text')].map(t => t.textContent!);
    expect(ticks(update('narrow')).filter(t => t.length > 3).every(t => t.includes(NNBSP))).toBe(true);
    document.body.innerHTML = '';
    expect(ticks(update()).some(t => t.includes(NNBSP))).toBe(false);
  });
});
