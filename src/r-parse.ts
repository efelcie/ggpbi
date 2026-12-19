/**
 * Parse ggplot2 (R) code into the same CodePatch the ggpbi parser emits.
 *
 * The second dialect of the editor: `r-codegen.ts` writes it, this reads
 * it — and because both parsers produce one CodePatch shape, everything
 * downstream (merge over the live spec, Format Pane write-back) is
 * shared. Like the ggpbi parser it is a real recursive-descent parser,
 * no eval, and it reads the dialect specToR emits plus the ggplot2
 * spellings people actually paste: positional `aes(wt, mpg)`,
 * `geom_bar(stat = "identity")`, numeric shapes and linetypes,
 * `theme_minimal()`, `scale_y_log10()`.
 *
 * Unknown constructs fail loudly with a line number — a silently
 * dropped `+ stat_summary(...)` would lie about what the chart shows.
 */
import { ELIDED, FUNC, type CodePatch, type ParseResult } from './code-parse';
import { GEOM_TO_R, GEOM_TO_R_PATTERN } from './r-codegen';
import { themeDark, themeMinimal } from './theme';
import { parseRowAxes } from './facet-layout';
import { PATTERN_TYPES } from './discrete-scale';

// --- Vocabulary -------------------------------------------------------------

/** ggplot2 geom function → ggpbi geom type (inverse of GEOM_TO_R). */
const R_TO_GEOM: Record<string, string> = {
  ...Object.fromEntries([
    ...Object.entries(GEOM_TO_R),
    ...Object.entries(GEOM_TO_R_PATTERN),
  ].map(([type, fn]) => [fn, type])),
  // geom_step() is a line drawn as steps (the line's step option).
  geom_step: 'line',
};

/** R aes argument → ggpbi aesthetic. */
const R_AES: Record<string, string> = {
  x: 'x', y: 'y', colour: 'color', color: 'color', fill: 'fill', pattern: 'pattern',
  size: 'size', shape: 'shape', alpha: 'alpha', group: 'group',
  label: 'label', xend: 'xend', yend: 'yend',
  xmin: 'xmin', xmax: 'xmax', ymin: 'ymin', ymax: 'ymax',
};

/** Positional aes arguments, the ggplot2 way: aes(wt, mpg). */
const AES_POSITIONAL = ['x', 'y'];

/** R geom argument → ggpbi option (only where they differ). */
const R_OPT: Record<string, string> = {
  colour: 'color',
  // ggpattern's pattern_* arguments (ggpbi units: spacing in px).
  pattern_angle: 'patternAngle',
  pattern_spacing: 'patternSpacing',
  pattern_density: 'patternDensity',
  pattern_colour: 'patternColour',
  pattern_color: 'patternColour',
};

/** R pch numbers → ggpbi shape names. */
const R_SHAPES: Record<number, string> = {
  16: 'circle', 15: 'square', 17: 'triangle', 18: 'diamond',
  1: 'circleOpen', 0: 'squareOpen', 2: 'triangleOpen', 5: 'diamondOpen',
  21: 'circleFilled', 22: 'squareFilled', 24: 'triangleFilled', 23: 'diamondFilled',
  3: 'plus', 4: 'cross', 8: 'asterisk', 11: 'star',
};

/** R linetype numbers → names. */
const R_LINETYPES: Record<number, string> = {
  1: 'solid', 2: 'dashed', 3: 'dotted', 4: 'dashdot', 5: 'longdash', 6: 'twodash',
};

// --- Tokenizer --------------------------------------------------------------

type TokKind = 'punct' | 'string' | 'number' | 'ident' | 'formula';

interface Tok { kind: TokKind; text: string; line: number }

class ParseError extends Error {
  constructor(message: string, public line: number) { super(message); }
}

function tokenize(code: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  let line = 1;

  while (i < code.length) {
    const ch = code[i];
    if (ch === '\n') { line++; i++; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '#') {
      const end = code.indexOf('\n', i);
      i = end === -1 ? code.length : end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      let out = '';
      while (j < code.length && code[j] !== ch) {
        if (code[j] === '\\') {
          const esc = code[j + 1];
          out += esc === 'n' ? '\n' : esc === 't' ? '\t' : esc;
          j += 2;
        } else {
          if (code[j] === '\n') throw new ParseError('unterminated string', line);
          out += code[j];
          j += 1;
        }
      }
      if (j >= code.length) throw new ParseError('unterminated string', line);
      toks.push({ kind: 'string', text: out, line });
      i = j + 1;
      continue;
    }
    if (ch === '`') {
      const end = code.indexOf('`', i + 1);
      if (end === -1) throw new ParseError('unterminated `name`', line);
      toks.push({ kind: 'ident', text: code.slice(i + 1, end), line });
      i = end + 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9.]/.test(code[i + 1] ?? '') && /[(,=~\s+]/.test(code[i - 1] ?? '('))) {
      const m = /-?(?:\d+\.?\d*|\.\d+)/y;
      m.lastIndex = i;
      const hit = m.exec(code)!;
      toks.push({ kind: 'number', text: hit[0], line });
      i += hit[0].length;
      continue;
    }
    if (/[a-zA-Z.]/.test(ch)) {
      // A namespace-qualified name (ggh4x::force_panelsizes) is one token.
      const m = /[a-zA-Z.][\w.]*(?:::[a-zA-Z.][\w.]*)?/y;
      m.lastIndex = i;
      const hit = m.exec(code)!;
      toks.push({ kind: 'ident', text: hit[0], line });
      i += hit[0].length;
      continue;
    }
    if (ch === '~') { toks.push({ kind: 'formula', text: '~', line }); i++; continue; }
    if ('(),=+'.includes(ch)) {
      toks.push({ kind: 'punct', text: ch, line });
      i += 1;
      continue;
    }
    throw new ParseError(`unexpected character "${ch}"`, line);
  }
  return toks;
}

// --- Parser -----------------------------------------------------------------

type RValue =
  | string | number | boolean | null | undefined | Date
  | RValue[] | { symbol: string } | { formula: [string | null, string | null] }
  | { named: Record<string, RValue> }
  | { call: RCall }
  | typeof FUNC | typeof ELIDED;

interface RArg { name: string | null; value: RValue; line: number }
interface RCall { fn: string; args: RArg[]; line: number }

class Parser {
  private pos = 0;
  constructor(private toks: Tok[]) {}

  private peek(): Tok | undefined { return this.toks[this.pos]; }

  private next(): Tok {
    const t = this.toks[this.pos];
    if (!t) throw new ParseError('unexpected end of code', this.toks[this.toks.length - 1]?.line ?? 1);
    this.pos++;
    return t;
  }

  private expect(text: string): Tok {
    const t = this.next();
    if (t.text !== text) throw new ParseError(`expected "${text}", found "${t.text}"`, t.line);
    return t;
  }

  /** The whole program: call (+ call)* */
  parseChain(): RCall[] {
    const calls: RCall[] = [this.parseCall()];
    while (this.peek()) {
      this.expect('+');
      calls.push(this.parseCall());
    }
    return calls;
  }

  private parseCall(): RCall {
    const name = this.next();
    if (name.kind !== 'ident') throw new ParseError(`expected a function name, found "${name.text}"`, name.line);
    this.expect('(');
    const args: RArg[] = [];
    if (this.peek()?.text !== ')') {
      for (;;) {
        args.push(this.parseArg());
        if (this.peek()?.text === ',') { this.next(); continue; }
        break;
      }
    }
    this.expect(')');
    return { fn: name.text, args, line: name.line };
  }

  private parseArg(): RArg {
    const t = this.peek()!;
    // Named argument: name = value
    if (t.kind === 'ident' && this.toks[this.pos + 1]?.text === '=') {
      this.next();
      this.next();
      return { name: t.text, value: this.parseValue(), line: t.line };
    }
    return { name: null, value: this.parseValue(), line: t.line };
  }

  private parseValue(): RValue {
    const t = this.next();

    if (t.kind === 'string') return t.text;
    if (t.kind === 'number') return parseFloat(t.text);

    if (t.kind === 'formula') {
      // ~ rhs  (lhs-less formula)
      const rhs = this.next();
      if (rhs.kind !== 'ident') throw new ParseError('expected a field after "~"', rhs.line);
      return { formula: [null, rhs.text] };
    }

    if (t.kind === 'ident') {
      if (t.text === 'TRUE' || t.text === 'T') return true;
      if (t.text === 'FALSE' || t.text === 'F') return false;
      if (t.text === 'NULL') return null;
      if (t.text === 'NA' || t.text === 'Inf') return undefined;
      if (t.text === 'c') {
        this.expect('(');
        const arr: RValue[] = [];
        // Named elements, c(pos = "#2E7D32", "neg" = "#C62828"): the
        // manual scales' values. Any name makes the vector a named one.
        const named: Record<string, RValue> = {};
        let anyNamed = false;
        if (this.peek()?.text !== ')') {
          for (;;) {
            const head = this.peek();
            if (head && (head.kind === 'ident' || head.kind === 'string')
              && this.toks[this.pos + 1]?.text === '=') {
              this.next();
              this.next();
              named[head.text] = this.parseValue();
              anyNamed = true;
            } else {
              arr.push(this.parseValue());
            }
            if (this.peek()?.text === ',') { this.next(); continue; }
            break;
          }
        }
        this.expect(')');
        if (anyNamed) return { named } as RValue;
        // The elided-palette comment form `c(1) # 32 values` parses as
        // c(1); comments are gone by now, so a one-element numeric vector
        // from our own generator is indistinguishable — treat literally.
        return arr;
      }
      if (t.text === 'as.Date') {
        this.expect('(');
        const v = this.parseValue();
        this.expect(')');
        if (typeof v !== 'string') throw new ParseError('as.Date() needs a string', t.line);
        return new Date(v);
      }
      // aes(...) nests inside ggplot(...) — parse it as a call value. Any
      // other call as a value (element_rect(…), stat inside a geom) is a
      // loud error; silent misreading would lie about the chart.
      if (this.peek()?.text === '(') {
        if (t.text === 'aes') {
          this.next(); // (
          const args: RArg[] = [];
          if (this.peek()?.text !== ')') {
            for (;;) {
              args.push(this.parseArg());
              if (this.peek()?.text === ',') { this.next(); continue; }
              break;
            }
          }
          this.expect(')');
          return { call: { fn: 'aes', args, line: t.line } };
        }
        // facet_grid(cols = vars(g)) — the tidy-eval spelling of a facet
        // field; position = position_nudge(x = 0.2, y = 0),
        // position_stack(vjust = 0.5), position_fill(vjust =),
        // position_dodge(width =) and ggpp::position_stacknudge(vjust =,
        // x =, y =) — the positions whose parameters the
        // layer card has slots for — and
        // guides(colour = guide_legend(nrow = 2)), the legend's key layout;
        // theme(plot.title = ggtext::element_markdown()), a bold title.
        if (/^(?:ggtext::)?element_markdown$/.test(t.text) || t.text === 'vars' || /^(?:ggpp::)?position_(nudge|stack|fill|dodge2?|stacknudge|fillnudge)$/.test(t.text) || t.text === 'guide_legend' || t.text === 'guide_colourbar' || t.text === 'guide_colorbar') {
          this.next(); // (
          const args: RArg[] = [];
          if (this.peek()?.text !== ')') {
            for (;;) {
              args.push(this.parseArg());
              if (this.peek()?.text === ',') { this.next(); continue; }
              break;
            }
          }
          this.expect(')');
          return { call: { fn: t.text, args, line: t.line } };
        }
        throw new ParseError(
          `${t.text}(…) as an argument value is not supported — move aesthetics to the top-level aes()`,
          t.line,
        );
      }
      // lhs ~ rhs formula
      if (this.peek()?.kind === 'formula') {
        this.next();
        const rhs = this.next();
        const rhsName = rhs.text === '.' ? null : rhs.text;
        const lhsName = t.text === '.' ? null : t.text;
        if (rhs.kind !== 'ident') throw new ParseError('expected a field after "~"', rhs.line);
        return { formula: [lhsName, rhsName] };
      }
      // Bare symbol: a data-frame column (aes) or the data itself.
      return { symbol: t.text };
    }

    throw new ParseError(`unexpected "${t.text}"`, t.line);
  }
}

// --- Mapping the calls onto a CodePatch -------------------------------------

const asFieldName = (v: RValue, line: number): string => {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && 'symbol' in v) return v.symbol;
  throw new ParseError('expected a field name', line);
};

function mapAes(call: RCall): Record<string, unknown> {
  const aes: Record<string, unknown> = {};
  let positional = 0;
  for (const arg of call.args) {
    const key = arg.name === null
      ? AES_POSITIONAL[positional++]
      : R_AES[arg.name];
    if (!key) throw new ParseError(`aes(${arg.name} = …) is not a supported aesthetic`, arg.line);
    if (arg.name === null && positional > AES_POSITIONAL.length) {
      throw new ParseError('too many positional aes() arguments — name them', arg.line);
    }
    aes[key] = asFieldName(arg.value, arg.line);
  }
  return aes;
}

/**
 * A layer's aes(): a constant mapped to colour, aes(colour = "Plan") — the
 * layer's legend label — and on geom_vline / geom_hline the line's
 * position field, aes(xintercept = zero) / aes(yintercept = target).
 * Other per-layer aesthetics have no ggpbi home yet.
 */
/** `ggtext::element_markdown()` (or `element_markdown()`) as an argument value. */
function isMarkdownElement(value: RValue): boolean {
  return !!value && typeof value === 'object' && 'call' in value
    && /^(?:ggtext::)?element_markdown$/.test(value.call.fn);
}

function layerAes(fn: string, call: RCall): Record<string, unknown> {
  const intercept = fn === 'geom_vline' ? 'xintercept' : fn === 'geom_hline' ? 'yintercept' : undefined;
  const out: Record<string, unknown> = {};
  if (call.args.length === 0) throw new ParseError('empty aes()', call.line);
  for (const arg of call.args) {
    if ((arg.name === 'colour' || arg.name === 'color') && typeof arg.value === 'string') {
      out.legendLabel = arg.value;
    } else if (intercept && arg.name === intercept) {
      const v = arg.value;
      if (!v || typeof v !== 'object' || !('symbol' in v)) {
        throw new ParseError(
          `aes(${intercept} = …) takes a field; for a line at a fixed position write ${fn}(${intercept} = 0)`,
          arg.line,
        );
      }
      out.aes = { [intercept]: v.symbol };
    } else {
      throw new ParseError(
        intercept
          ? `per-layer aes() takes ${intercept} = field and a constant colour, aes(colour = "Label") — move other aesthetics to the top-level aes()`
          : 'per-layer aes() takes only a constant colour, aes(colour = "Label") — move other aesthetics to the top-level aes()',
        arg.line,
      );
    }
  }
  return out;
}

/**
 * scale_colour_manual(values = c(Actual = "#…")) over labelled layers and no
 * Color field: the values are the layers' colours, each by its label.
 * The scale is consumed when every value found its layer.
 */
function applyLayerColours(patch: CodePatch): void {
  const scale = patch.scales?.color as { values?: unknown; breaks?: unknown } | undefined;
  const labelled = patch.layers.filter(l => typeof l.opts.legendLabel === 'string');
  const values = scale?.values;
  const named = values && typeof values === 'object' && !Array.isArray(values)
    ? values as Record<string, string>
    : undefined;
  if (named && labelled.length > 0 && !patch.aes?.color && !patch.aes?.fill) {
    const used = new Set<string>();
    for (const layer of labelled) {
      const colour = named[layer.opts.legendLabel as string];
      if (colour === undefined) continue;
      used.add(layer.opts.legendLabel as string);
      if (layer.opts.color === undefined) layer.opts.color = colour;
    }
    if (Object.keys(named).every(k => used.has(k))) {
      const rest = { ...patch.scales };
      delete rest.color;
      if (Object.keys(rest).length > 0) patch.scales = rest;
      else delete patch.scales;
      return;
    }
  }
  if (scale && scale.breaks !== undefined) {
    throw new ParseError('scale_colour_manual(breaks = …) is only read for layer labels, aes(colour = "Label")', 1);
  }
}

/**
 * guides(colour = guide_legend(nrow = 2, byrow = TRUE, reverse = TRUE)):
 * the key layout. ggpbi lays out every guide alike, so colour, color and
 * fill all read into the one legend setting.
 */
function guideLegendArgs(call: RCall): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const arg of call.args) {
    const v = arg.value;
    const guide = v !== null && typeof v === 'object' && 'call' in v ? (v as { call: RCall }).call : undefined;
    if (!['colour', 'color', 'fill'].includes(arg.name ?? '') || !guide || guide.fn !== 'guide_legend') {
      throw new ParseError(
        'guides() takes colour = guide_legend(…) or fill = guide_legend(…) — nrow, ncol, byrow and reverse',
        arg.line,
      );
    }
    for (const g of guide.args) {
      if ((g.name === 'nrow' || g.name === 'ncol') && typeof g.value === 'number' && g.value >= 1) {
        out[g.name] = Math.floor(g.value);
      } else if ((g.name === 'byrow' || g.name === 'reverse') && typeof g.value === 'boolean') {
        out[g.name] = g.value;
      } else {
        throw new ParseError(
          `guide_legend(${g.name ?? '…'} = …) is not supported — nrow, ncol, byrow and reverse are`,
          g.line,
        );
      }
    }
  }
  return out;
}

function mapGeom(call: RCall): { type: string; opts: Record<string, unknown> } {
  let type = R_TO_GEOM[call.fn];
  const opts: Record<string, unknown> = {};
  for (const arg of call.args) {
    if (arg.name === null) {
      const v = arg.value;
      if (v !== null && typeof v === 'object' && 'call' in v && v.call.fn === 'aes') {
        Object.assign(opts, layerAes(call.fn, v.call));
        continue;
      }
      throw new ParseError(`${call.fn}() takes named arguments only in this dialect`, arg.line);
    }
    // geom_step(direction = "vh"): the line's step option.
    if (call.fn === 'geom_step' && arg.name === 'direction') {
      if (arg.value !== 'hv' && arg.value !== 'vh' && arg.value !== 'mid') {
        throw new ParseError('direction is "hv", "vh" or "mid"', arg.line);
      }
      opts.step = arg.value;
      continue;
    }
    // geom_bar(stat = "identity") is geom_col by another name.
    if ((call.fn === 'geom_bar' || call.fn === 'geom_bar_pattern') && arg.name === 'stat') {
      if (arg.value === 'identity') { type = 'col'; continue; }
      if (arg.value === 'count') continue;
      throw new ParseError(`stat = "${String(arg.value)}" is not supported`, arg.line);
    }
    const key = R_OPT[arg.name] ?? arg.name;
    let value = arg.value;
    if (key === 'position' && value !== null && typeof value === 'object'
      && 'call' in value && value.call.fn === 'position_nudge') {
      opts.position = 'nudge';
      let positional = 0;
      for (const a of value.call.args) {
        const axis = a.name ?? ['x', 'y'][positional++];
        if ((axis !== 'x' && axis !== 'y') || typeof a.value !== 'number') {
          throw new ParseError('position_nudge() takes numbers x = and y =', a.line);
        }
        opts[axis === 'x' ? 'nudgeX' : 'nudgeY'] = a.value;
      }
      continue;
    }
    // position_stack(vjust =) / position_fill(vjust =): the label's place
    // in its segment; position_dodge(width =): on text, the width of the
    // bars the labels dodge over.
    // ggpp::position_stacknudge(vjust =, x =, y =): stacked text moved
    // after stacking — on a text layer, stack plus nudgeX / nudgeY.
    if (key === 'position' && value !== null && typeof value === 'object'
      && 'call' in value && /^(?:ggpp::)?position_(stack|fill)nudge$/.test(value.call.fn)) {
      if (type !== 'text') {
        throw new ParseError(`${value.call.fn}() is read on geom_text only`, arg.line);
      }
      opts.position = /stacknudge$/.test(value.call.fn) ? 'stack' : 'fill';
      for (const a of value.call.args) {
        if (typeof a.value !== 'number' || !['vjust', 'x', 'y'].includes(a.name ?? '')) {
          throw new ParseError(`${value.call.fn}() takes numbers vjust =, x = and y =`, a.line);
        }
        opts[a.name === 'vjust' ? 'stackVjust' : a.name === 'x' ? 'nudgeX' : 'nudgeY'] = a.value;
      }
      continue;
    }
    if (key === 'position' && value !== null && typeof value === 'object'
      && 'call' in value && /^position_(stack|fill|dodge2?)$/.test(value.call.fn)) {
      const fn = value.call.fn;
      opts.position = fn.slice('position_'.length);
      const isText = type === 'text';
      for (const a of value.call.args) {
        if ((fn === 'position_stack' || fn === 'position_fill')
          && a.name === 'vjust' && typeof a.value === 'number') {
          opts.stackVjust = a.value;
        } else if (fn.startsWith('position_dodge') && a.name === 'width' && typeof a.value === 'number') {
          // Bars dodge across their own width: position_dodge(width = 0.9)
          // is the default there; any other width is the bars' width =.
          if (isText) opts.width = a.value;
          else if (a.value !== 0.9) {
            throw new ParseError(`${fn}(width = ${a.value}) is read on geom_text — set a bar's width with width =`, a.line);
          }
        } else {
          throw new ParseError(
            fn.startsWith('position_dodge')
              ? `${fn}() takes width = only`
              : `${fn}() takes vjust = only`,
            a.line,
          );
        }
      }
      continue;
    }
    if (key === 'shape' && typeof value === 'number') {
      const mapped = R_SHAPES[value];
      if (!mapped) throw new ParseError(`shape ${value} has no ggpbi equivalent`, arg.line);
      value = mapped;
    }
    if (key === 'linetype' && typeof value === 'number') {
      const mapped = R_LINETYPES[value];
      if (!mapped) throw new ParseError(`linetype ${value} has no ggpbi equivalent`, arg.line);
      value = mapped;
    }
    if (value !== null && typeof value === 'object'
      && ('symbol' in value || 'formula' in value || 'call' in value || 'named' in value)) {
      throw new ParseError(
        `${call.fn}(${arg.name} = …) expects a constant — per-layer aes() is not supported yet`,
        arg.line,
      );
    }
    opts[key] = value as unknown;
  }
  // geom_step() without direction steps across first (ggplot2's "hv").
  if (call.fn === 'geom_step' && opts.step === undefined) opts.step = 'hv';
  return { type, opts };
}

function mapScale(call: RCall, patch: CodePatch): void {
  const m = /^scale_([xy])_(log10|continuous|sqrt|discrete)$/.exec(call.fn)!;
  const axis = m[1] as 'x' | 'y';
  const kind = m[2];
  const cfg: Record<string, unknown> = {};
  if (kind === 'log10') cfg.type = 'log';
  if (kind === 'sqrt') cfg.type = 'sqrt';
  for (const arg of call.args) {
    if (arg.name === null) throw new ParseError(`${call.fn}() takes named arguments`, arg.line);
    if (arg.name === 'limits') {
      const v = arg.value;
      // limits = rev: the levels of a discrete scale in reverse order.
      if (v && typeof v === 'object' && 'symbol' in v && v.symbol === 'rev') { cfg.reverse = true; continue; }
      if (!Array.isArray(v) || v.length !== 2) throw new ParseError('limits needs c(min, max)', arg.line);
      if (v[0] !== undefined && v[0] !== null) cfg.min = v[0];
      if (v[1] !== undefined && v[1] !== null) cfg.max = v[1];
      continue;
    }
    if (arg.name === 'trans') { cfg.type = arg.value; continue; }
    // labels = NULL is ggplot2's way to drop the tick labels (and their room).
    if (arg.name === 'labels' && arg.value === null) { cfg.showLabels = false; continue; }
    if (arg.name === 'labels') { cfg.labels = arg.value; continue; }
    if (arg.name === 'show_labels') { cfg.showLabels = arg.value; continue; }
    if (arg.name === 'expand') {
      const v = arg.value;
      // ggplot2's expand = c(0, 0) (or 0) is no expansion.
      const zero = v === 0 || (Array.isArray(v) && v.length > 0 && v.every(n => n === 0));
      if (zero) { cfg.expand = 'none'; continue; }
      if (v === 'auto' || v === 'halfStep' || v === 'none') { cfg.expand = v; continue; }
      throw new ParseError('expand takes "auto", "halfStep", "none" or c(0, 0)', arg.line);
    }
    if (arg.name === 'date_labels') { cfg.dateLabels = arg.value; continue; }
    if (arg.name === 'date_breaks') { cfg.dateBreaks = arg.value; continue; }
    if (arg.name === 'date_label_position') { cfg.dateLabelPosition = arg.value; continue; }
    if (arg.name === 'label_decimals') { cfg.labelDecimals = arg.value; continue; }
    if (arg.name === 'label_unit') { cfg.labelUnit = arg.value; continue; }
    if (arg.name === 'unit_suffix') { cfg.unitSuffix = arg.value; continue; }
    if (arg.name === 'label_colour' || arg.name === 'label_color') { cfg.labelColor = arg.value; continue; }
    cfg[arg.name] = arg.value;
  }
  patch.scales = { ...(patch.scales ?? {}), [axis]: cfg };
}

/**
 * scale_fill_manual(values = c(pos = "#2E7D32", neg = "#C62828")) and
 * scale_colour_manual(…): colours by name or in level order. ggpattern's
 * scale_pattern_manual(values = c(FC = "stripe")) the same, with pattern
 * names.
 */
function mapManualScale(call: RCall, key: 'color' | 'fill' | 'pattern', patch: CodePatch): void {
  for (const arg of call.args) {
    // breaks = c(…) orders constant labels; ggpbi keeps layer order anyway.
    if (arg.name === 'breaks' && key === 'color') {
      patch.scales = { ...(patch.scales ?? {}), color: { ...((patch.scales?.color as object) ?? {}), breaks: arg.value } };
      continue;
    }
    if (arg.name !== 'values') {
      throw new ParseError(`${call.fn}(${arg.name ?? '…'} = …) is not supported — only values = c(…)`, arg.line);
    }
    const v = arg.value;
    let values: Record<string, string> | string[];
    if (typeof v === 'string') values = [v];
    else if (Array.isArray(v) && v.every(e => typeof e === 'string')) values = v as string[];
    else if (v && typeof v === 'object' && 'named' in v
      && Object.values(v.named).every(e => typeof e === 'string')) {
      values = v.named as Record<string, string>;
    } else {
      throw new ParseError(key === 'pattern'
        ? 'values needs pattern names: c(FC = "stripe", AC = "none")'
        : 'values needs colours: c(pos = "#2E7D32", neg = "#C62828")', arg.line);
    }
    if (key === 'pattern') {
      const bad = Object.values(values).find(p => !(PATTERN_TYPES as readonly string[]).includes(p));
      if (bad !== undefined) {
        throw new ParseError(`pattern "${bad}" is not supported — ggpbi draws "none", "stripe" and "crosshatch"`, arg.line);
      }
    }
    patch.scales = { ...(patch.scales ?? {}), [key]: { ...((patch.scales?.[key] as object) ?? {}), values } };
  }
}

/**
 * ggh4x::force_panelsizes(rows = c(4, 1), cols = c(1, 3)) — relative row
 * heights and column widths, the facet's `heights` and `widths`. Only
 * `rows` and `cols` have a ggpbi counterpart.
 */
function mapPanelSizes(call: RCall, patch: CodePatch): void {
  for (const arg of call.args) {
    if (arg.name !== 'rows' && arg.name !== 'cols') {
      throw new ParseError(`force_panelsizes(${arg.name ?? '…'} = …) is not supported — only rows = c(…) and cols = c(…)`, arg.line);
    }
    const v = Array.isArray(arg.value) ? arg.value : [arg.value];
    if (v.length === 0 || !v.every(h => typeof h === 'number' && h > 0)) {
      throw new ParseError(`${arg.name} needs positive numbers, e.g. c(4, 1)`, arg.line);
    }
    const key = arg.name === 'rows' ? 'heights' : 'widths';
    patch.facet = { ...(patch.facet ?? {}), [key]: v as number[] };
  }
}

function mapFacet(call: RCall, patch: CodePatch): void {
  const facet: Record<string, unknown> = {};
  for (const arg of call.args) {
    const v = arg.value;
    // facet_grid(rows = vars(a), cols = vars(b)) and facet_wrap(vars(g)):
    // the field inside vars() is the formula's side.
    const varsField = (): string | undefined => {
      if (!(v && typeof v === 'object' && 'call' in v) || v.call.fn !== 'vars') return undefined;
      const inner = v.call.args.map(a => a.value);
      const field = inner.length === 1 && inner[0] && typeof inner[0] === 'object' && 'symbol' in inner[0]
        ? inner[0].symbol
        : typeof inner[0] === 'string' && inner.length === 1 ? inner[0] : undefined;
      if (!field) throw new ParseError('vars() takes one field, e.g. vars(region)', arg.line);
      return field;
    };
    if ((arg.name === 'rows' || arg.name === 'cols') && call.fn === 'facet_grid') {
      const field = varsField();
      if (!field) throw new ParseError(`${arg.name} = vars(field) expected`, arg.line);
      facet[arg.name === 'rows' ? 'row' : 'col'] = field;
      continue;
    }
    if ((arg.name === null || arg.name === 'facets') && call.fn === 'facet_wrap' && varsField()) {
      facet.wrap = varsField();
      continue;
    }
    if (arg.name === null) {
      if (!(v && typeof v === 'object' && 'formula' in v)) {
        throw new ParseError(`${call.fn}() expects a ~ formula or vars()`, arg.line);
      }
      const [lhs, rhs] = v.formula;
      if (call.fn === 'facet_wrap') {
        if (!rhs) throw new ParseError('facet_wrap(~ field) needs a field', arg.line);
        facet.wrap = rhs;
      } else {
        if (lhs) facet.row = lhs;
        if (rhs) facet.col = rhs;
      }
      continue;
    }
    if (arg.name === 'ncol' || arg.name === 'nrow') { facet[arg.name] = v; continue; }
    // ggpbi extensions: strip = FALSE, row_axes = c("xy", "none").
    if (arg.name === 'strip') {
      if (typeof v !== 'boolean') throw new ParseError('strip takes TRUE or FALSE', arg.line);
      if (v === false) facet.strips = false;
      continue;
    }
    if (arg.name === 'row_axes') {
      const entries = (Array.isArray(v) ? v : [v]).map(String);
      if (!entries.every(e => parseRowAxes(e) !== undefined)) {
        throw new ParseError('row_axes takes "x", "y", "xy" or "none" per row, e.g. c("xy", "none")', arg.line);
      }
      facet.rowAxes = entries;
      continue;
    }
    if (arg.name === 'scales') {
      if (v === 'free') { facet.freeX = true; facet.freeY = true; }
      else if (v === 'free_x') facet.freeX = true;
      else if (v === 'free_y') facet.freeY = true;
      else if (v !== 'fixed') throw new ParseError(`scales = "${String(v)}" is not supported`, arg.line);
      continue;
    }
    throw new ParseError(`${call.fn}(${arg.name} = …) is not supported`, arg.line);
  }
  // Panel sizes may come before or after the facet call.
  const sizes = (patch.facet ?? {}) as { heights?: number[]; widths?: number[] };
  patch.facet = {
    ...facet,
    ...(sizes.heights && { heights: sizes.heights }),
    ...(sizes.widths && { widths: sizes.widths }),
  };
}

/**
 * Parse ggplot2 code. Never throws — errors come back with a line number.
 */
export function parseR(code: string): ParseResult {
  try {
    const calls = new Parser(tokenize(code)).parseChain();
    const patch: CodePatch = { layers: [] };

    const first = calls[0];
    if (!first || first.fn !== 'ggplot') {
      throw new ParseError('code must start with ggplot(…)', first?.line ?? 1);
    }
    for (const arg of first.args) {
      const v = arg.value;
      if (arg.name === null && v && typeof v === 'object' && 'symbol' in v) continue; // the data
      if (v && typeof v === 'object' && 'call' in v && v.call.fn === 'aes') {
        patch.aes = mapAes(v.call);
        continue;
      }
      throw new ParseError('ggplot() takes the data and aes(…) — nothing else', arg.line);
    }

    for (const call of calls.slice(1)) {
      if (call.fn in R_TO_GEOM) {
        patch.layers.push(mapGeom(call));
        continue;
      }
      if (/^scale_[xy]_(log10|continuous|sqrt|discrete)$/.test(call.fn)) {
        mapScale(call, patch);
        continue;
      }
      const manual = /^scale_(colou?r|fill|pattern)_manual$/.exec(call.fn);
      if (manual) {
        const key = manual[1] === 'fill' ? 'fill' : manual[1] === 'pattern' ? 'pattern' : 'color';
        mapManualScale(call, key, patch);
        continue;
      }
      if (call.fn === 'facet_wrap' || call.fn === 'facet_grid') {
        mapFacet(call, patch);
        continue;
      }
      if (call.fn === 'ggh4x::force_panelsizes' || call.fn === 'force_panelsizes') {
        mapPanelSizes(call, patch);
        continue;
      }
      if (call.fn === 'gghighlight') {
        const v = call.args[0]?.value;
        patch.highlight = Array.isArray(v)
          ? { values: v as unknown[] }
          : FUNC;
        continue;
      }
      if (call.fn === 'theme_ggpbi') {
        const theme: Record<string, unknown> = {};
        for (const arg of call.args) {
          if (arg.name === null) throw new ParseError('theme_ggpbi() takes named arguments', arg.line);
          theme[arg.name] = arg.value;
        }
        patch.theme = theme;
        continue;
      }
      if (call.fn === 'theme_minimal') { patch.theme = { ...themeMinimal() }; continue; }
      if (call.fn === 'theme_dark') { patch.theme = { ...themeDark() }; continue; }
      if (call.fn === 'theme_grey' || call.fn === 'theme_gray' || call.fn === 'theme_bw') {
        patch.theme = {};
        continue;
      }
      if (call.fn === 'theme') {
        // Only the legend settings: everything else about the look lives
        // in theme_ggpbi().
        const legend: Record<string, unknown> = {};
        for (const arg of call.args) {
          if (arg.name === 'legend.position') legend.position = arg.value;
          else if (arg.name === 'legend.position.inside') legend.positionInside = arg.value;
          else if (arg.name === 'legend.justification' || arg.name === 'legend.justification.inside') legend.justification = arg.value;
          // A markdown title: the ** in labs(title =) already say so.
          else if (arg.name === 'plot.title' && isMarkdownElement(arg.value)) continue;
          else {
            throw new ParseError(
              `theme(${arg.name ?? '…'} = …) is not supported — legend.position, legend.position.inside and legend.justification are; the rest of the look is theme_ggpbi()`,
              arg.line,
            );
          }
        }
        patch.legend = { ...(typeof patch.legend === 'object' ? patch.legend : {}), ...legend };
        continue;
      }
      if (call.fn === 'guides') {
        patch.legend = { ...(typeof patch.legend === 'object' ? patch.legend : {}), ...guideLegendArgs(call) };
        continue;
      }
      if (call.fn === 'labs') {
        for (const arg of call.args) {
          if (arg.name === 'subtitle' && typeof arg.value === 'string') {
            patch.subtitle = arg.value;
          } else if (arg.name === 'title' && typeof arg.value === 'string') {
            // ggtext writes line breaks as <br>; the visual as \n.
            patch.title = arg.value.replace(/<br\s*\/?>/gi, '\n');
          } else {
            throw new ParseError(
              `labs(${arg.name ?? '…'} = …) is not supported — title and subtitle are; axis labels come from Power BI`,
              arg.line,
            );
          }
        }
        continue;
      }
      throw new ParseError(
        `+ ${call.fn}(…) is not supported in this dialect`,
        call.line,
      );
    }
    applyLayerColours(patch);
    return { ok: true, patch };
  } catch (e) {
    if (e instanceof ParseError) return { ok: false, error: e.message, line: e.line };
    return { ok: false, error: e instanceof Error ? e.message : String(e), line: 1 };
  }
}
