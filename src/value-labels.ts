/**
 * The numbers written at the marks under the Business charts preset
 * (theme `groupedLabels`): grouped, in the report's language, with one
 * number of decimals per layer.
 */
import type { BoundPoint } from './bind-data';
import type { PositionedPoint } from './position';
import type { GeomConfig, TextGeomConfig } from './types';
import { formatThousands, type FormatOptions } from './format';

/** Decimals for values of 1 or more; smaller ones keep three significant digits. */
const MAX_DECIMALS = 2;

/** A number as text without binary noise: 0.1 + 0.2 reads 0.3 (R prints 15 digits too). */
export function plainLabel(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) return String(Number(v.toPrecision(15)));
  return String(v ?? '');
}

/**
 * Numbers as the labels of one layer: thousands grouped (`bigMark`, else
 * the locale's mark), the locale's decimal mark, and as many decimals for
 * all as any of them needs, at most two. When all values are below 1 the
 * largest keeps three significant digits.
 */
export function valueLabelTexts(values: number[], fmt: FormatOptions = {}): string[] {
  const finite = values.filter(Number.isFinite);
  const max = Math.max(0, ...finite.map(Math.abs));
  const cap = max > 0 && max < 1 ? Math.min(10, 2 - Math.floor(Math.log10(max))) : MAX_DECIMALS;
  const rounded = values.map(v => {
    const r = Number(v.toFixed(cap));
    return r === 0 ? 0 : r; // never "-0"
  });
  let decimals = 0;
  for (const v of rounded) {
    while (decimals < cap && Number(v.toFixed(decimals)) !== v) decimals++;
  }
  return formatThousands(rounded, { ...fmt, decimals });
}

/**
 * Text layers without a template get their numbers written: each point's
 * label becomes its text. Text labels and blanks stay. `panels` holds each
 * panel's layers, so that facets share one number of decimals.
 */
export function writeValueLabels(
  panels: BoundPoint[][][],
  geoms: GeomConfig[],
  fmt: FormatOptions | undefined,
): BoundPoint[][][] {
  const out = panels.map(layers => [...layers]);
  geoms.forEach((geom, li) => {
    if (geom?.type !== 'text' || (geom as TextGeomConfig).labelTemplate) return;
    const points = panels.flatMap(layers => layers[li] ?? []);
    // As the text layer reads it: the label, or without one the value.
    const hasLabel = points.some(p => Object.prototype.hasOwnProperty.call(p, 'label'));
    const valueOf = (p: BoundPoint): unknown => {
      if (hasLabel) return p.label;
      const pp = p as PositionedPoint;
      return pp._stackAxis === 'y' ? pp._value : p.y;
    };
    const numeric = points.filter(p => typeof valueOf(p) === 'number' && Number.isFinite(valueOf(p)));
    if (numeric.length === 0) return;
    const texts = valueLabelTexts(numeric.map(p => valueOf(p) as number), fmt);
    const textOf = new Map(numeric.map((p, i) => [p, texts[i]]));
    panels.forEach((layers, pi) => {
      out[pi][li] = (layers[li] ?? []).map(p => (textOf.has(p) ? { ...p, label: textOf.get(p) } as BoundPoint : p));
    });
  });
  return out;
}
