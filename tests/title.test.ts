/**
 * The plot title, ggplot2 `labs(title =)`, as business charts (IBCS)
 * write it: the measure in bold, the unit and the period in regular type,
 * one statement per line — `**Sales** in mEUR\nAug 2025..Mar 2026`.
 *
 * - A line break starts a line; `**text**` is bold (ggtext
 *   `element_markdown()`); `{Field}` takes a field's first value and a
 *   line whose field is blank is left out.
 * - The lines sit at the very top, above a top legend and the subtitle;
 *   `titlePosition: 'plot'` starts them at the plot's left margin
 *   (`plot.title.position = "plot"`), themeBusiness does.
 * - The JS and R code views write the title and read it back; the code
 *   editor writes it to the theme card.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ggpbi, themeBusiness } from '../src/index';
import { buildPlot, resolveTitleLines, resolveCaptionLines, titleRuns, measureRuns } from '../src/pipeline';
import { resolveTheme } from '../src/theme';
import { specToR } from '../src/r-codegen';
import { specToCode } from '../src/codegen';
import { parseR } from '../src/r-parse';
import { parseCode, applyCodeEdit } from '../src/code-parse';
import { computePaneWriteback } from '../src/pane-writeback';
import { GgpbiFormattingSettings } from '../src/formatting-settings';
import type { PlotSpec } from '../src/types';

// Invented monthly sales and a period label as a measure would deliver it.
const sales = [
  { month: 'Jan', ac: 86, period: '2026' },
  { month: 'Feb', ac: 75, period: '2026' },
  { month: 'Mar', ac: 97, period: '2026' },
];

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '';
  el = document.createElement('div');
  document.body.appendChild(el);
});

const plot = () => ggpbi().data(sales).aes({ x: 'month', y: 'ac' }).geom('col').size(500, 300);
const lines = () => [...el.querySelectorAll('.ggpbi-title-line')];

describe('titleRuns — **bold** runs of a title line', () => {
  it('splits plain and bold text', () => {
    expect(titleRuns('**Sales** in mEUR')).toEqual([
      { text: 'Sales', bold: true }, { text: ' in mEUR', bold: false },
    ]);
    expect(titleRuns('Cash of **Europe** and **Asia**')).toEqual([
      { text: 'Cash of ', bold: false }, { text: 'Europe', bold: true },
      { text: ' and ', bold: false }, { text: 'Asia', bold: true },
    ]);
  });

  it('leaves plain text and an unclosed ** as written', () => {
    expect(titleRuns('Sales')).toEqual([{ text: 'Sales', bold: false }]);
    expect(titleRuns('**Sales')).toEqual([{ text: '**Sales', bold: false }]);
  });
});

describe('resolveTitleLines — lines and {Field}', () => {
  it('splits on line breaks and drops empty lines', () => {
    expect(resolveTitleLines('**Sales** in mEUR\nAug..Mar\n', [])).toEqual(['**Sales** in mEUR', 'Aug..Mar']);
    expect(resolveTitleLines('  ', [])).toBeUndefined();
    expect(resolveTitleLines(undefined, [])).toBeUndefined();
  });

  it('fills a field placeholder from the first value, by key or display name', () => {
    expect(resolveTitleLines('**Sales** in mEUR\n{period} AC', sales)).toEqual(['**Sales** in mEUR', '2026 AC']);
    expect(resolveTitleLines('{Period label}', sales, { period: 'Period label' })).toEqual(['2026']);
  });

  it('leaves out a line whose field is blank', () => {
    const blank = sales.map(d => ({ ...d, period: '' }));
    expect(resolveTitleLines('**Sales**\n{period}', blank)).toEqual(['**Sales**']);
  });
});

describe('rendering', () => {
  it('draws one line per break, bold runs as bold tspans', () => {
    plot().title('**Sales** in mEUR\nJan..Mar 2026').renderTo(el);
    expect(lines().map(l => l.textContent)).toEqual(['Sales in mEUR', 'Jan..Mar 2026']);
    const spans = [...lines()[0].querySelectorAll('tspan')];
    expect(spans.map(s => [s.textContent, s.getAttribute('font-weight')])).toEqual([
      ['Sales', 'bold'], [' in mEUR', null],
    ]);
  });

  it('reserves room at the top: the panel moves down by the title lines', () => {
    const none = buildPlot({ ...plot().spec() });
    const two = buildPlot({ ...plot().title('A\nB').spec() });
    const theme = resolveTheme({});
    expect(two.layout.margin.top - none.layout.margin.top)
      .toBe(Math.round(2 * theme.plotTitleSize * 1.25 + theme.halfLine));
    expect(two.layout.innerHeight).toBeLessThan(none.layout.innerHeight);
  });

  it('keeps the title above a top legend', () => {
    const colored = sales.map((d, i) => ({ ...d, kind: i % 2 ? 'a' : 'b' }));
    ggpbi().data(colored).aes({ x: 'month', y: 'ac', fill: 'kind' }).geom('col')
      .legend({ position: 'top' }).title('**Sales**\nQ1').size(500, 300).renderTo(el);
    const lastTitleY = parseFloat(lines()[1].getAttribute('y')!);
    const legend = el.querySelector('.ggpbi-legend')!;
    const legendY = parseFloat(/translate\([^,]+,\s*([-\d.]+)\)/.exec(legend.getAttribute('transform') ?? '')?.[1] ?? 'NaN');
    expect(legendY).toBeGreaterThan(lastTitleY);
  });

  it('starts at the panel edge by default and at the plot margin with titlePosition plot', () => {
    plot().title('Sales').renderTo(el);
    expect(lines()[0].getAttribute('x')).toBe('0');
    el.innerHTML = '';
    plot().title('Sales').theme({ titlePosition: 'plot' }).renderTo(el);
    expect(parseFloat(lines()[0].getAttribute('x')!)).toBeLessThan(0);
  });

  it('themeBusiness: of three lines only the second (what) gets its measures bold, who and when stay regular', () => {
    plot().title('Shop group, all stores\nOCR YTD in % by sector\n_Oct 2026 (YTD)').theme(themeBusiness()).renderTo(el);
    const bold = lines().map(l => [...l.querySelectorAll('tspan')].filter(t => t.getAttribute('font-weight') === 'bold').map(t => t.textContent));
    expect(bold).toEqual([[], ['OCR YTD'], []]);
  });

  it('themeBusiness: title as large as the value labels, from the plot margin', () => {
    plot().title('**Sales** in mEUR').theme(themeBusiness()).renderTo(el);
    expect(lines()[0].getAttribute('font-size')).toBe('12px');
    expect(parseFloat(lines()[0].getAttribute('x')!)).toBeLessThan(0);
  });

  it('draws no title group without a title', () => {
    plot().renderTo(el);
    expect(el.querySelector('.ggpbi-title')).toBeNull();
  });
});

describe('code views', () => {
  const spec = (title: string): PlotSpec => ({
    data: sales, aes: { x: 'month', y: 'ac' }, layers: [{ geom: { type: 'col' } }], title,
  } as PlotSpec);

  it('JS: writes .title() with the line break escaped and reads it back', () => {
    const code = specToCode(spec('**Sales** in mEUR\nQ1'));
    expect(code).toContain(".title('**Sales** in mEUR\\nQ1')");
    const parsed = parseCode(code);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.patch.title).toBe('**Sales** in mEUR\nQ1');
  });

  it('R: a markdown title is labs(title =) with <br> and element_markdown(), read back as lines', () => {
    const r = specToR(spec('**Sales** in mEUR\nQ1'));
    expect(r).toContain('labs(title = "**Sales** in mEUR<br>Q1")');
    expect(r).toContain('theme(plot.title = ggtext::element_markdown())');
    const parsed = parseR(r);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.patch.title).toBe('**Sales** in mEUR\nQ1');
  });

  it('R: a plain title keeps \\n and needs no ggtext; title and subtitle share labs()', () => {
    const r = specToR({ ...spec('Sales\nQ1'), subtitle: 'by month' });
    expect(r).toContain('labs(title = "Sales\\nQ1", subtitle = "by month")');
    expect(r).not.toContain('ggtext');
    const parsed = parseR(r);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.patch).toMatchObject({ title: 'Sales\nQ1', subtitle: 'by month' });
  });

  it('the code editor sets, changes and removes the title and writes it to the theme card', () => {
    const live = spec('Old');
    const parsed = parseCode(specToCode(spec('**New**')));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const merged = applyCodeEdit(live, parsed.patch);
    expect(merged.title).toBe('**New**');
    const wb = computePaneWriteback(parsed.patch, live, merged, {});
    expect(wb.instances.find(i => i.objectName === 'theme')?.properties).toMatchObject({ title: '**New**' });

    const removed = parseCode(specToCode({ ...live, title: undefined }));
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(applyCodeEdit(live, removed.patch).title).toBeUndefined();
    const wb2 = computePaneWriteback(removed.patch, live, applyCodeEdit(live, removed.patch), {});
    expect(wb2.instances.find(i => i.objectName === 'theme')?.properties).toMatchObject({ title: '' });
  });

  it('the theme card offers a Title text area', () => {
    const card = new GgpbiFormattingSettings().cards.find(c => c.name === 'theme') as any;
    const slice = card.slices.find((s: any) => s.name === 'title');
    expect(slice).toBeDefined();
    expect(slice.value).toBe('');
  });
});

describe('measureRuns (IBCS UN 2.2: measures bold, units regular)', () => {
  it('bolds the measure before " in " in every part', () => {
    expect(measureRuns('Sales per month in EUR, AC and PY')).toEqual([
      { text: 'Sales per month', bold: true }, { text: ' in EUR, AC and PY', bold: false }]);
    expect(measureRuns('OCR in %, amounts in EUR')).toEqual([
      { text: 'OCR', bold: true }, { text: ' in %, ', bold: false }, { text: 'amounts', bold: true }, { text: ' in EUR', bold: false }]);
  });
  it('keeps explicit ** marks', () => {
    expect(measureRuns('**Rent** in % of sales')).toEqual([{ text: 'Rent', bold: true }, { text: ' in % of sales', bold: false }]);
  });
  it('a first part without a unit is a name for the measures: bold up to " by "', () => {
    expect(measureRuns('Lease terms')).toEqual([{ text: 'Lease terms', bold: true }]);
    expect(measureRuns('Key figures by property')).toEqual([{ text: 'Key figures', bold: true }, { text: ' by property', bold: false }]);
  });
});

describe('caption (footnote, ggplot2 labs(caption =))', () => {
  const caps = () => [...el.querySelectorAll('.ggpbi-caption-line')];

  it('wraps a long line to the plot width and keeps short lines', () => {
    const long = 'How OCR is calculated: charges divided by reported sales of a tenant in a property, only months with sales count';
    const lines = resolveCaptionLines(`_ = YTD\n${long}`, [], 200, 9)!;
    expect(lines[0]).toBe('_ = YTD');
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.slice(1).join(' ')).toBe(long);
  });

  it('draws the lines at the bottom, below the x axis title, and fills {Field}', () => {
    plot().labels('Month').caption('_ = YTD\nPeriod {period}').renderTo(el);
    expect(caps().map(l => l.textContent)).toEqual(['_ = YTD', 'Period 2026']);
    const axisY = parseFloat(el.querySelector('.ggpbi-axis-label-x')!.getAttribute('y')!);
    expect(parseFloat(caps()[0].getAttribute('y')!)).toBeGreaterThan(axisY);
  });

  it('draws nothing without a caption', () => {
    plot().renderTo(el);
    expect(caps()).toHaveLength(0);
  });
});

