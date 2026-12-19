/**
 * Text width without a DOM, close to the real one: Arial / Segoe UI glyph
 * widths by class. For decisions where the plain 0.6 em per character of
 * `estimateTextWidth` is too coarse: whether a title fits its line, whether
 * two value labels cover each other.
 */

/** Bold glyphs are about this much wider. */
const BOLD = 1.07;

function glyphEm(c: string): number {
  if (/[\s.,:;'|!ijlIft()[\]]/.test(c)) return 0.29;
  if (/[mwMW@%…]/.test(c)) return 0.87;
  if (/[A-Z\u00C0-\u00DE&]/.test(c)) return 0.69;
  return 0.56;
}

export function textWidthPx(text: string, fontSize: number, bold = false): number {
  let em = 0;
  for (const c of text) em += glyphEm(c);
  return em * fontSize * (bold ? BOLD : 1);
}
