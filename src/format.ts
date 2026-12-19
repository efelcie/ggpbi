/**
 * Axis label formatting (#242) — R's scales package, locale-aware.
 *
 * Two problems this solves. First, `1200000` on a revenue axis is the
 * most common formatting complaint in business reports; `1.2M` is what
 * people expect. Second, and more quietly wrong: ggpbi formatted every
 * number the JavaScript way, so an Austrian report showed `1234.5` where
 * it must read `1234,5`, and time axes carried English month names.
 *
 * Everything here goes through `Intl`, so the host's locale decides the
 * decimal mark, the group separator, the compact suffixes ("1,2 Mio."
 * in German) and the month names.
 */

/** Options every formatter shares. Locale defaults to the runtime's. */
export interface FormatOptions {
  /** BCP 47 tag from the host, e.g. "de-AT". */
  locale?: string;
  /** ISO 4217 code for `currency` formatting, e.g. "EUR". */
  currency?: string;
  /**
   * How `compact` and fixed display units name their unit. Default
   * 'short': K, M, B, T as in `scales::cut_short_scale()` — "7.6M", or
   * "7,6M" with a German decimal mark. 'shortSpace' puts a space before the
   * letter ("7,6 M", like a Power BI format string `#,0,,.0 M`). 'locale'
   * takes the report language's own word ("7,6 Mio.").
   */
  unitSuffix?: UnitSuffix;
  /**
   * A fixed number of decimals for every label — Power BI's "Value
   * decimal places", ggplot2's `label_number(accuracy = 0.1)`. Unset: the
   * breaks decide (`scales::precision()`).
   */
  decimals?: number;
  /**
   * The group separator, scales' `label_number(big.mark =)`: replaces the
   * locale's own mark — `'\u202F'` (a narrow no-break space) writes the
   * IBCS "1 040", `''` writes no mark at all. Unset: the locale decides
   * ("1,040", "1.040", "1 040"). The decimal mark stays the locale's.
   */
  bigMark?: string;
}

/** The fixed decimals when set, else what the values need. */
function decimalsOr(opts: FormatOptions, computed: number): number {
  const d = opts.decimals;
  return typeof d === 'number' && Number.isFinite(d) && d >= 0 ? Math.min(Math.floor(d), 10) : computed;
}

/** Unit naming for `compact` and display units. */
export type UnitSuffix = 'short' | 'shortSpace' | 'locale';

/**
 * How many decimals the break sequence needs.
 *
 * R's `scales::precision()`: the accuracy that still distinguishes
 * adjacent breaks, coarsened by one digit when every value ends in a
 * zero at that accuracy. Kept here rather than imported from breaks.ts
 * so the formatters do not depend on the break generator.
 */
export function breakDecimals(breaks: number[]): number {
  const unique = [...new Set(breaks.filter(Number.isFinite))];
  // A single break carries no spacing to infer from; show it whole, the
  // way scales::precision() does.
  if (unique.length <= 1) return 0;

  unique.sort((a, b) => a - b);
  let smallestDiff = Infinity;
  for (let i = 1; i < unique.length; i++) {
    const d = unique[i] - unique[i - 1];
    if (d > 0 && d < smallestDiff) smallestDiff = d;
  }
  if (smallestDiff < Math.sqrt(Number.EPSILON)) return 1;

  // The epsilon absorbs binary noise: 13.0 - 12.9 is 0.0999…96, whose
  // log10 floors to -2 and would buy a spurious extra decimal.
  let p = Math.pow(10, Math.floor(Math.log10(smallestDiff) + 1e-9) - 1);
  if (unique.every(v => Math.round(v / p) % 10 === 0)) p *= 10;
  p = Math.min(p, 1);

  return Math.max(0, -Math.floor(Math.log10(p)));
}

/** A number formatter: Intl's, with the group mark swapped for `bigMark` when set. */
interface NumberFormatter { format(v: number): string }

function intl(fmt: FormatOptions, opts: Intl.NumberFormatOptions): NumberFormatter {
  const nf = intlRaw(fmt.locale, opts);
  const mark = fmt.bigMark;
  if (mark === undefined) return nf;
  return {
    format: (v: number) => nf.formatToParts(v).map(p => (p.type === 'group' ? mark : p.value)).join(''),
  };
}

function intlRaw(locale: string | undefined, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  // An unknown locale tag or a currency code that is not three letters
  // must not take the chart down — a wrong-looking axis beats none.
  const safe: Intl.NumberFormatOptions =
    opts.style === 'currency' && !/^[A-Za-z]{3}$/.test(opts.currency ?? '')
      ? { ...opts, style: 'decimal', currency: undefined }
      : opts;
  try {
    const nf = new Intl.NumberFormat(locale, safe);
    nf.format(0); // some engines only reject an unsupported currency here
    return nf;
  } catch {
    return new Intl.NumberFormat(undefined, {
      ...safe, style: safe.style === 'currency' ? 'decimal' : safe.style, currency: undefined,
    });
  }
}

/**
 * Plain numbers, minimal decimals, no group separators — ggplot2's look,
 * but with the locale's decimal mark so German axes read "12,5".
 */
export function formatPlain(breaks: number[], opts: FormatOptions = {}): string[] {
  const decimals = decimalsOr(opts, breakDecimals(breaks));
  const nf = intl(opts, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  });
  return breaks.map(v => nf.format(v));
}

/** Group separators: 1,200,000 — or 1.200.000, depending on the locale. */
export function formatThousands(breaks: number[], opts: FormatOptions = {}): string[] {
  const decimals = decimalsOr(opts, breakDecimals(breaks));
  const nf = intl(opts, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: true,
  });
  return breaks.map(v => nf.format(v));
}

/**
 * The power of ten `Intl`'s compact notation divides `v` by in `locale`:
 * 1e6 for "7.5M", 1e3 for "450K", 1 for "0" or "120". German has no short
 * form for thousands and Indian English counts in lakh (1e5) — asking
 * `Intl` keeps those rules.
 */
function compactScale(v: number, probe: Intl.NumberFormat): number {
  if (v === 0 || !Number.isFinite(v)) return 1;
  let digits = '';
  for (const part of probe.formatToParts(v)) {
    if (part.type === 'integer') digits += part.value;
    else if (part.type === 'decimal') digits += '.';
    else if (part.type === 'fraction') digits += part.value;
  }
  const shown = Math.abs(Number(digits));
  if (!Number.isFinite(shown) || shown === 0) return 1;
  return Math.pow(10, Math.round(Math.log10(Math.abs(v) / shown)));
}

/**
 * Short scale: 1.2M, 450K — R's
 * `scales::label_number(scale_cut = cut_short_scale())`. By default with
 * the letters K, M, B, T (see `formatShortScale`); with `unitSuffix:
 * 'locale'` the report language's own suffixes ("1,2 Mio." in German)
 * from `Intl`'s compact notation, as below.
 *
 * Each value gets its own unit, and the decimals come from the breaks
 * like `scales::precision()`: computed per unit, so every label of the
 * same unit carries the same decimals — "7.0M" next to "7.5M", and
 * "1.29M … 1.33M" on a narrow range instead of five times "1.3M". Exact
 * zeros are not scaled and share the group of the unscaled values, as in
 * scales' `scale_cut()`.
 */
export function formatCompact(breaks: number[], opts: FormatOptions = {}): string[] {
  if ((opts.unitSuffix ?? 'short') !== 'locale') return formatShortScale(breaks, opts);
  let probe: Intl.NumberFormat;
  try {
    // Latin digits so the probe can be parsed back; the unit choice is the same.
    probe = new Intl.NumberFormat(opts.locale, {
      notation: 'compact', compactDisplay: 'short', maximumFractionDigits: 20, numberingSystem: 'latn',
    });
  } catch {
    probe = new Intl.NumberFormat(undefined, {
      notation: 'compact', compactDisplay: 'short', maximumFractionDigits: 20, numberingSystem: 'latn',
    });
  }
  const scales = breaks.map(v => compactScale(v, probe));

  // Decimals per unit group, like scales' stats::ave(x * scale, scale, FUN = precision).
  const groups = new Map<number, number[]>();
  breaks.forEach((v, i) => {
    if (!Number.isFinite(v)) return;
    const scaled = v / scales[i];
    const group = groups.get(scales[i]);
    if (group) group.push(scaled);
    else groups.set(scales[i], [scaled]);
  });
  // One deliberate departure from scales: a label never misstates its
  // break. scales gives a lone value in its unit no decimals, so breaks
  // 0 and 2.5M (a flat facet panel) read "0" and "2M"; here the group keeps
  // the decimals its values need (up to three).
  const decimalsOf = new Map<number, number>();
  for (const [scale, values] of groups) {
    decimalsOf.set(scale, decimalsOr(opts, Math.max(breakDecimals(values), ...values.map(exactDecimals))));
  }

  const formatters = new Map<number, NumberFormatter>();
  const formatterFor = (decimals: number): NumberFormatter => {
    let nf = formatters.get(decimals);
    if (!nf) {
      nf = intl(opts, {
        notation: 'compact',
        compactDisplay: 'short',
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
      formatters.set(decimals, nf);
    }
    return nf;
  };
  return breaks.map((v, i) => formatterFor(decimalsOf.get(scales[i]) ?? 0).format(v));
}

/** One deliberate departure from scales: a label never misstates its break. */
function exactDecimals(v: number): number {
  for (let d = 0; d < 3; d++) {
    const f = Math.pow(10, d);
    if (Math.abs(Math.round(v * f) / f - v) < 1e-9 * Math.max(1, Math.abs(v))) return d;
  }
  return 3;
}

/** `scales::cut_short_scale()`: the cut points and their letters. */
const SHORT_SCALE: Array<[number, string]> = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

/**
 * `compact` with the short-scale letters K, M, B, T — exactly
 * `scales::label_number(scale_cut = cut_short_scale())`: each value takes
 * the largest cut it reaches, zeros and values under 1,000 stay unscaled,
 * and the decimals come from `precision()` per unit. Only the decimal and
 * group marks follow the locale: "7.6M" in English, "7,6M" in German —
 * with `shortSpace` "7,6 M", the way Power BI format strings write it.
 */
function formatShortScale(breaks: number[], opts: FormatOptions): string[] {
  const cut = (v: number): [number, string] =>
    SHORT_SCALE.find(([c]) => Math.abs(v) >= c) ?? [1, ''];
  const cuts = breaks.map(v => (Number.isFinite(v) && v !== 0 ? cut(v) : [1, ''] as [number, string]));

  const groups = new Map<number, number[]>();
  breaks.forEach((v, i) => {
    if (!Number.isFinite(v)) return;
    const [scale] = cuts[i];
    const group = groups.get(scale);
    if (group) group.push(v / scale);
    else groups.set(scale, [v / scale]);
  });
  const decimalsOf = new Map<number, number>();
  for (const [scale, values] of groups) {
    decimalsOf.set(scale, decimalsOr(opts, Math.max(breakDecimals(values), ...values.map(exactDecimals))));
  }

  const space = opts.unitSuffix === 'shortSpace' ? ' ' : '';
  return breaks.map((v, i) => {
    const [scale, letter] = cuts[i];
    const decimals = decimalsOf.get(scale) ?? 0;
    const nf = intl(opts, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return nf.format(v / scale) + (letter ? space + letter : '');
  });
}

/** A fixed display unit for every label of an axis. */
export type LabelUnit = 'none' | 'thousands' | 'millions' | 'billions';

const UNIT_SCALE: Record<Exclude<LabelUnit, 'none'>, number> = {
  thousands: 1e3,
  millions: 1e6,
  billions: 1e9,
};
const UNIT_FALLBACK: Record<Exclude<LabelUnit, 'none'>, string> = {
  thousands: 'K',
  millions: 'M',
  billions: 'B',
};

/**
 * The locale's short suffix for a unit, as `Intl` writes it after the
 * number ("M", " Mio.", "L" …). Falls back to K/M/B where the locale has
 * no short form (German thousands).
 */
function unitSuffix(unit: Exclude<LabelUnit, 'none'>, locale?: string): string {
  try {
    const parts = new Intl.NumberFormat(locale, { notation: 'compact', compactDisplay: 'short' })
      .formatToParts(UNIT_SCALE[unit]);
    const i = parts.findIndex(p => p.type === 'compact');
    if (i >= 0) {
      // Keep the literal between number and suffix (German "1 Mio.").
      const before = i > 0 && parts[i - 1].type === 'literal' ? parts[i - 1].value : '';
      // Only when the locale's unit is the one asked for: "1K" for 1e3,
      // not "10L" for a lakh-counting locale.
      const integer = parts.filter(p => p.type === 'integer').map(p => p.value).join('');
      if (integer === '1') return before + parts[i].value;
    }
  } catch {
    // unknown locale — fall through
  }
  return UNIT_FALLBACK[unit];
}

/**
 * Every label in one fixed unit — Power BI's display units, R's
 * `label_number(scale = 1e-6, suffix = "M")`: 0, 500 M, 1.5 B read "0M",
 * "500M", "1,500M". Decimals come from the scaled breaks; `grouping`
 * adds the locale's separators ("1,500M").
 */
export function formatInUnit(
  breaks: number[],
  unit: Exclude<LabelUnit, 'none'>,
  opts: FormatOptions = {},
  grouping = false,
): string[] {
  const scale = UNIT_SCALE[unit];
  const scaled = breaks.map(v => v / scale);
  const decimals = decimalsOr(opts, breakDecimals(scaled));
  const nf = intl(opts, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: grouping,
  });
  const style = opts.unitSuffix ?? 'short';
  const suffix = style === 'locale'
    ? unitSuffix(unit, opts.locale)
    : (style === 'shortSpace' ? ' ' : '') + UNIT_FALLBACK[unit];
  return scaled.map(v => nf.format(v) + suffix);
}

/** Currency with the locale's own symbol placement and spacing. */
export function formatCurrency(breaks: number[], opts: FormatOptions = {}): string[] {
  const decimals = decimalsOr(opts, Math.min(breakDecimals(breaks), 2));
  const nf = intl(opts, {
    style: 'currency',
    currency: opts.currency || 'EUR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return breaks.map(v => nf.format(v));
}

/** Percent: the value is a fraction, so 0.05 becomes 5 %. */
export function formatPercent(breaks: number[], opts: FormatOptions = {}): string[] {
  const scaled = breaks.map(v => v * 100);
  const decimals = decimalsOr(opts, breakDecimals(scaled));
  const nf = intl(opts, {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return breaks.map(v => nf.format(v));
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/**
 * Named date formats. `auto` keeps whatever the tick generator chose,
 * which is d3's calendar-aware default — the others pin the granularity
 * when a report needs "2015" or "Mär 2015" regardless of zoom.
 */
export type DateFormat = 'auto' | 'year' | 'monthYear' | 'monthDay' | 'date' | 'dateTime';

const DATE_OPTIONS: Record<Exclude<DateFormat, 'auto'>, Intl.DateTimeFormatOptions> = {
  year: { year: 'numeric' },
  monthYear: { year: 'numeric', month: 'short' },
  monthDay: { month: 'short', day: 'numeric' },
  date: { year: 'numeric', month: '2-digit', day: '2-digit' },
  dateTime: { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' },
};

/**
 * Pick the granularity d3 would, but render it through `Intl` so the
 * month names follow the locale.
 *
 * The step between ticks decides: sub-daily → time, within a month →
 * day and month, within a couple of years → month and year, else year.
 */
export function autoDateFormat(ticks: Date[]): Exclude<DateFormat, 'auto'> {
  if (ticks.length < 2) return 'date';
  const step = Math.abs(ticks[1].getTime() - ticks[0].getTime());
  const DAY = 86400000;
  if (step < DAY) return 'dateTime';
  if (step < 28 * DAY) return 'monthDay';
  if (step < 300 * DAY) return 'monthYear';
  return 'year';
}

/** Coarseness of each named format: a smaller rank tells more dates apart. */
const DATE_RANK: Record<Exclude<DateFormat, 'auto'>, number> = {
  dateTime: 0, date: 1, monthDay: 1, monthYear: 2, year: 3,
};

/**
 * The coarsest format that still tells every value apart: yearly values
 * need only the year, month starts or month ends the month, daily values
 * the day. Calendar fields rather than time steps, so a daylight-saving
 * hour or a short February does not tip months over into days.
 */
export function dataDateFormat(values: Date[]): Exclude<DateFormat, 'auto'> {
  const times = new Set(values.map(d => d.getTime()).filter(Number.isFinite));
  const apart = (key: (d: Date) => number) =>
    new Set([...times].map(t => key(new Date(t)))).size === times.size;
  if (apart(d => d.getFullYear())) return 'year';
  if (apart(d => d.getFullYear() * 12 + d.getMonth())) return 'monthYear';
  if (apart(d => (d.getFullYear() * 12 + d.getMonth()) * 31 + d.getDate())) return 'monthDay';
  return 'dateTime';
}

/**
 * How one mark reads its date — its accessible name, for a screen reader.
 *
 * The axis decides the format (the pinned one, or what `auto` picks for
 * its ticks), but never coarser than the data are spaced: monthly bars
 * under an axis that labels whole years still read "Dez. 2025". A day
 * always comes with its year ("31. Dez. 2025"); an axis can leave the
 * year to its neighbouring labels, a single mark has none.
 */
export function markDateFormatter(
  axis: Exclude<DateFormat, 'auto'>,
  values: Date[],
  opts: FormatOptions = {},
): (d: Date) => string {
  const data = values.length > 1 ? dataDateFormat(values) : axis;
  const resolved = DATE_RANK[data] < DATE_RANK[axis] ? data : axis;
  const options: Intl.DateTimeFormatOptions = resolved === 'monthDay'
    ? { year: 'numeric', month: 'short', day: 'numeric' }
    : DATE_OPTIONS[resolved];
  let df: Intl.DateTimeFormat;
  try {
    df = new Intl.DateTimeFormat(opts.locale, options);
  } catch {
    df = new Intl.DateTimeFormat(undefined, options);
  }
  return d => df.format(d);
}

/** Format date ticks for an axis. */
export function formatDates(
  ticks: Date[],
  format: DateFormat = 'auto',
  opts: FormatOptions = {},
): string[] {
  const resolved = format === 'auto' ? autoDateFormat(ticks) : format;
  let df: Intl.DateTimeFormat;
  try {
    df = new Intl.DateTimeFormat(opts.locale, DATE_OPTIONS[resolved]);
  } catch {
    df = new Intl.DateTimeFormat(undefined, DATE_OPTIONS[resolved]);
  }
  return ticks.map(d => df.format(d));
}
