import type { ThemeConfig } from './theme';

// Core types for Grammar of Graphics

/**
 * Raw data point - key-value pairs
 */
export type DataPoint = Record<string, any>;

/**
 * Aesthetic mappings - which data columns map to visual properties
 */
export interface AesMapping {
  x?: string;
  y?: string;
  /** Per-layer y mappings (override global y for multi-measure) */
  y1?: string;
  y2?: string;
  color?: string;
  size?: string;
  shape?: string;
  alpha?: string;
  /**
   * Fill colour by a field (ggplot2 `aes(fill =)`). Bar and column
   * layers fill by it; with Color also mapped, Color draws the outline,
   * as in ggplot2. The scale is `scales.fill`.
   */
  fill?: string;
  /**
   * Fill pattern by a field (ggpattern `aes(pattern =)`): hatching for
   * bar, column and crossbar layers. Each level gets a pattern from
   * `scales.pattern`; the bar keeps its fill colour underneath.
   */
  pattern?: string;
  label?: string;
  /** Weight variable for stat_count (weighted sums instead of counts) */
  weight?: string;
  /** Explicit grouping variable (for stacking/line grouping) */
  group?: string;
  /** Segment end x (geom_segment). */
  xend?: string;
  /** Segment end y (geom_segment). */
  yend?: string;
  /** Range lower x (geom_pointrange, horizontal). */
  xmin?: string;
  /** Range upper x (geom_pointrange, horizontal). */
  xmax?: string;
  /** Range lower y (geom_pointrange). */
  ymin?: string;
  /** Range upper y (geom_pointrange). */
  ymax?: string;
  /**
   * Vertical reference line position (ggplot2 `aes(xintercept =)`), on a
   * `vline` layer: one line per row with a value, split by facets like any
   * layer. Trains the x scale.
   */
  xintercept?: string;
  /** Horizontal reference line position (ggplot2 `aes(yintercept =)`), on an `hline` layer. Trains the y scale. */
  yintercept?: string;
  /** Facet row variable */
  facetRow?: string;
  /** Facet column variable */
  facetCol?: string;
}

/**
 * Scale types for transforming data domain to visual range
 */
export type ScaleType = 'linear' | 'log' | 'sqrt' | 'time' | 'ordinal' | 'category';

/**
 * Tick label format for continuous axes.
 * Like ggplot2: scale_x_continuous(labels = scales::percent)
 * - 'auto': plain numbers with minimal decimals (default)
 * - 'percent': value × 100 with a "%" suffix (0.05 → "5%")
 * - function: custom formatter, receives the break value
 */
export type LabelFormat =
  | 'auto'
  | 'percent'
  | 'compact'
  | 'thousands'
  | 'currency'
  | ((value: number) => string);

/**
 * Extended axis scale config — allows setting type + limits.
 * Like ggplot2: scale_x_continuous(limits = c(0, 100))
 */
export interface AxisScaleConfig {
  type?: ScaleType;
  /** Minimum axis value (overrides data-driven domain) */
  min?: number;
  /** Maximum axis value (overrides data-driven domain) */
  max?: number;
  /** Gap between bands as fraction of step (default 0.1, like ggplot2 width=0.9). Only for ordinal/category. */
  paddingInner?: number;
  /** Outer padding as fraction of step (default 0.5, like ggplot2 expansion(add=0.6)). Only for ordinal/category. */
  paddingOuter?: number;
  /** Tick label format (ggplot2 labels=). Only for continuous scales. Default: 'auto'. */
  labels?: LabelFormat;
  /**
   * Granularity for a time axis: 'auto' follows the tick spacing (what d3
   * would pick), the named formats pin it. Month names always come from
   * the locale.
   */
  dateLabels?: 'auto' | 'year' | 'monthYear' | 'monthDay' | 'date' | 'dateTime';
  /**
   * Fixed spacing of time-axis breaks, ggplot2's `date_breaks`:
   * "6 months", "1 year", "2 weeks", "1 day". Unset: d3 picks.
   */
  dateBreaks?: string;
  /**
   * Where a time axis puts its labels. 'break' (default): on the break,
   * like ggplot2 — "2025" under 1 January. 'period': in the middle of the
   * data between two breaks, the way a Power BI hierarchy axis centres its
   * years — "2025" over the months of 2025, and a partial first year gets
   * its own label. Tapping a period label selects all rows of that period.
   * 'periodMonths': like 'period', with a line of short month names above
   * the period labels whenever every month has room for its name (twelve
   * months yes, thirty-six no); tapping a month name selects that month.
   */
  dateLabelPosition?: 'break' | 'period' | 'periodMonths';
  /**
   * A fixed display unit for every label — Power BI's "display units",
   * R's `label_number(scale = 1e-6, suffix = "M")`: 0, 500, 1,000 million
   * read "0M", "500M", "1,000M". Applies to the `auto` and `thousands`
   * formats.
   */
  labelUnit?: 'none' | 'thousands' | 'millions' | 'billions';
  /**
   * How `compact` labels and display units name the unit. 'short'
   * (default): K, M, B, T as `scales::cut_short_scale()` writes them —
   * "7.6M", "7,6M" in German. 'shortSpace': with a space, "7,6 M", like
   * a Power BI format string `#,0,,.0 M`. 'locale': the report language's
   * own word, "7,6 Mio.". Decimal and group marks always follow the locale.
   */
  unitSuffix?: 'short' | 'shortSpace' | 'locale';
  /**
   * A fixed number of decimals on every tick label — Power BI's "Value
   * decimal places", ggplot2's `label_number(accuracy = 0.1)`: "7.0M,
   * 8.0M". End labels use the same decimals. Unset: the breaks decide.
   */
  labelDecimals?: number;
  /** Tick label colour (ggplot2 `axis.text.x/y = element_text(colour =)`). */
  labelColor?: string;
  /**
   * Draw the tick labels. `false` is ggplot2's
   * `theme(axis.text.y = element_blank())`: no labels and no room for
   * them — the ticks and grid stay. Default true.
   */
  showLabels?: boolean;
  /**
   * Which side the axis sits on — ggplot2's `position`. Y: 'left' (default)
   * or 'right'. X: 'bottom' (default) or 'top' — the column headers of a
   * table, `scale_x_discrete(position = "top")`. The axis title goes with
   * the axis; with facets the axis is drawn outside the strips of the top
   * panel row.
   */
  position?: 'left' | 'right' | 'top' | 'bottom';
  /**
   * Discrete axes: the levels in reverse order — ggplot2's
   * `scale_y_discrete(limits = rev)`. Levels come in data order (in Power
   * BI: the order the host sorts them), and a discrete y axis puts the
   * first at the bottom, as ggplot2 does; reversed, the first level is at
   * the top and a table reads top to bottom. Only the axis order changes:
   * dodge and stack order inside a band, colours and the legend stay.
   * Ignored on continuous axes. Default false.
   */
  reverse?: boolean;
  /**
   * X axis only: how far the scale reaches past the data — ggplot2's
   * `expand`. See {@link AxisExpand}. Default 'auto'.
   */
  expand?: AxisExpand;
}

/**
 * How far a position scale reaches past its data (ggplot2 `expand`).
 *
 * - 'auto': 5 % of the range on each side (ggplot2's
 *   `expansion(mult = 0.05)`), widened where points, line ends, text or
 *   bars need more room — so the mapping depends on the chart's geoms.
 * - 'halfStep': half the smallest gap between x values on each side
 *   (`expansion(add = resolution(x) / 2)`), the room a band of bars takes;
 *   on a category axis the bands split the width evenly.
 * - 'none': the data range exactly (`expansion(0)`); the first and last
 *   value (or category) sit on the panel edges.
 *
 * Every setting except 'auto' depends only on the data range and the
 * panel width, so charts stacked on a page map the same dates to the same
 * pixels whatever geoms they draw.
 */
export type AxisExpand = 'auto' | 'halfStep' | 'none';

/**
 * A discrete colour scale — ggplot2's `scale_colour_manual()` /
 * `scale_fill_manual()`. Without `values` the scale takes the theme
 * palette in level order (ggplot2's `scale_*_discrete()`).
 */
export interface DiscreteScaleConfig {
  /**
   * `values =`: a colour per level, by name (`{ pos: '#2E7D32', neg:
   * '#C62828' }`) or in level order (`['#2E7D32', '#C62828']`). A level
   * with no colour is drawn in ggplot2's `na.value`, grey50 (`#7F7F7F`).
   */
  values?: Record<string, string> | string[];
}

/**
 * A fill pattern (ggpattern's `pattern`): `'none'` draws the plain fill,
 * `'stripe'` parallel stripes, `'crosshatch'` two crossing sets of them.
 */
export type PatternType = 'none' | 'stripe' | 'crosshatch';

/**
 * The pattern scale — ggpattern's `scale_pattern_manual()`. Without
 * `values` the levels take `none`, `stripe`, `crosshatch` in level order,
 * then repeat — the first level stays plain. (ggpattern's own default
 * scale starts with `stripe`; ggpbi keeps the first level solid.)
 */
export interface PatternScaleConfig {
  /**
   * `values =`: a pattern per level, by name (`{ FC: 'stripe', AC:
   * 'none' }`) or in level order (`['none', 'stripe']`). A level without
   * a pattern, or with an unknown pattern name, is drawn plain (`'none'`).
   */
  values?: Record<string, string> | string[];
}

/**
 * Layer parameters of the pattern aesthetic (ggpattern's `pattern_*`
 * arguments). Bar, column and crossbar layers.
 */
export interface PatternParams {
  /** Stripe angle in degrees, counter-clockwise from horizontal (ggpattern `pattern_angle`). Default 45. */
  patternAngle?: number;
  /** Distance between stripe centres in px (ggpattern `pattern_spacing`, there a fraction of the panel). Default 6. */
  patternSpacing?: number;
  /** Stripe width as a fraction of the spacing, 0–1 (ggpattern `pattern_density`). Default 0.35. */
  patternDensity?: number;
  /** Stripe colour (ggpattern `pattern_colour`). Default: the theme's ink. */
  patternColour?: string;
}

export interface ScaleConfig {
  /** Scale type or extended config with limits. E.g. 'log' or { type: 'log', min: 1 } */
  x?: ScaleType | AxisScaleConfig;
  /** Scale type or extended config with limits. E.g. 'linear' or { min: 0, max: 100 } */
  y?: ScaleType | AxisScaleConfig;
  /** Colour scale for `aes.color` (`scale_colour_manual()`). A plain string is ignored. */
  color?: string | DiscreteScaleConfig;
  /** Fill scale for `aes.fill` (`scale_fill_manual()`). */
  fill?: DiscreteScaleConfig;
  /** Pattern scale for `aes.pattern` (ggpattern `scale_pattern_manual()`). */
  pattern?: PatternScaleConfig;
  size?: [number, number]; // [min, max]
}

/**
 * Geometry type - what visual marks to draw
 */
export type GeomType = 'point' | 'line' | 'bar' | 'col' | 'area' | 'text' | 'boxplot' | 'histogram' | 'smooth' | 'density' | 'violin' | 'hline' | 'vline' | 'abline' | 'segment' | 'pointrange' | 'linerange' | 'errorbar' | 'crossbar' | 'blank';

/**
 * Position adjustment (ggplot2 `position_*()`). 'nudge' shifts every mark
 * of the layer by `nudgeX` / `nudgeY` — `position_nudge(x =, y =)`.
 * On a text layer 'stack' / 'fill' put each label in its bar segment
 * (`stackVjust`) and 'dodge' over its dodged bar (`width`).
 */
export type PositionType = 'identity' | 'stack' | 'dodge' | 'dodge2' | 'fill' | 'jitter' | 'nudge';

/**
 * Statistical transformation type.
 *
 * Like ggplot2: stat_identity(), stat_count(), stat_boxplot().
 * - 'identity': pass data through unchanged (default)
 * - 'count': aggregate by counting observations per group
 * - 'boxplot': compute median, quartiles, whiskers, outliers
 */
export type StatType = 'identity' | 'sum' | 'count' | 'boxplot' | 'bin' | 'smooth' | 'density';
export type LinetypeType = 'solid' | 'dashed' | 'dotted' | 'dashdot' | 'longdash' | 'twodash';

/**
 * Point shape types — matches ggplot2 pch values.
 *
 * Filled (colour only):     circle, square, triangle, diamond
 * Open (border only):       circleOpen, squareOpen, triangleOpen, diamondOpen
 * Fill + Border (two-tone): circleFilled, squareFilled, triangleFilled, diamondFilled
 * Line (stroke only):       plus, cross, asterisk, star
 */
export type ShapeType =
  | 'circle' | 'square' | 'triangle' | 'diamond'
  | 'circleOpen' | 'squareOpen' | 'triangleOpen' | 'diamondOpen'
  | 'circleFilled' | 'squareFilled' | 'triangleFilled' | 'diamondFilled'
  | 'plus' | 'cross' | 'asterisk' | 'star';

// ---------------------------------------------------------------------------
// GeomConfig — discriminated union with shared base
// ---------------------------------------------------------------------------

/** Shared options available on every geom type. */
export interface BaseGeomConfig {
  alpha?: number;
  size?: number;
  color?: string;
  /** Per-layer aesthetic overrides (ggplot2: layer-local aes). */
  aes?: Partial<AesMapping>;
  /** Stacking/dodging position adjustment */
  position?: PositionType;
  /** Line/border dash style */
  linetype?: LinetypeType;
  /**
   * Bar/box width as a fraction of the band (category axis) or of the
   * smallest gap between x values (continuous axis), ggplot2 `width`.
   * Default 0.9. Narrower bars plus `position: 'nudge'` draw a bar in
   * front of a shifted one — actual in front of the previous year.
   */
  width?: number;
  /**
   * `position: 'nudge'`: shift along x, ggplot2 `position_nudge(x =)`.
   * In data units: on a category axis one unit is the distance between
   * two categories (0.15 = 15 % of it), on a numeric axis a value, on a
   * time axis a day; on log and sqrt axes, transformed units (ggplot2
   * nudges after the transformation). Default 0.
   */
  nudgeX?: number;
  /** `position: 'nudge'`: shift along y, in the same units as `nudgeX`. Default 0. */
  nudgeY?: number;
  /**
   * `position: 'stack'` or `'fill'` on a text layer: where in its segment
   * a label sits, ggplot2 `position_stack(vjust =)` / `position_fill(vjust
   * =)` — 0 the lower edge, 0.5 the middle, 1 the upper edge (default).
   * A position parameter, not the text's own `vjust` (which justifies the
   * text on that point). Bars draw whole segments and ignore it.
   */
  stackVjust?: number;
  /** Outline/border colour (ggplot2 `colour`). */
  stroke?: string;
  /** Outline/border width in px (ggplot2 `linewidth`/`stroke`). */
  strokeWidth?: number;
  /** Remove NA values silently (ggplot2 na.rm). Default: false. */
  naRm?: boolean;
  /** Statistical transformation. Default: 'identity'. */
  stat?: StatType;
  /**
   * Whether plot-level highlighting (`.highlight()` / the Highlight card)
   * applies to this layer. Default: true. Set false to exempt the layer —
   * it keeps its full colours (and, for text layers, all its labels).
   */
  highlight?: boolean;
  /**
   * Per-layer row filter (ggplot2's layer-local `data = subset(...)`).
   * - a function keeps the rows it returns true for
   * - 'min' / 'max' keep, per discrete-axis group, the row with the
   *   lowest / highest value on the continuous axis
   * - 'extremes' keeps both — the two ends of a dumbbell in one layer
   * Scales and stats still train on the full data; only this layer's
   * marks are restricted. Default: no filter.
   */
  filter?: ((d: DataPoint) => boolean) | 'min' | 'max' | 'extremes';
  /** SVG stroke-linecap (ggplot2 lineend). Default: 'butt'. */
  lineend?: 'butt' | 'round' | 'square';
  /** SVG stroke-linejoin (ggplot2 linejoin). Default: varies by geom. */
  linejoin?: 'round' | 'miter' | 'bevel';
  /** SVG stroke-miterlimit (ggplot2 linemitre). Default: 10. */
  linemitre?: number;
  /**
   * Line and area layers: a dot at the last point (ggplot2
   * `geom_point(data = ~ slice_max(.x, x))`). Default: false.
   */
  endPoint?: boolean;
  /**
   * Line and area layers: a label at the last point, in the layer colour —
   * direct labelling instead of reading the axis or a legend. The text is
   * `labelTemplate` when set ("Prior year", "{y:.3s}"), otherwise the
   * value formatted like the y axis. Default: false.
   */
  endLabel?: boolean;
  /**
   * Line and area layers: where `endPoint` and `endLabel` mark the line.
   * 'last' (default): the last point. 'yearEnds': the last point of every
   * completed calendar year on a time axis — the December values of a
   * monthly line, each value centred above its dot; the running year gets
   * none. 'both': the year ends and the last point.
   */
  endMarksAt?: 'last' | 'yearEnds' | 'both';
  /**
   * Line and area layers: the layer's `legendLabel` stands at its last
   * point instead of in the legend — IBCS UN 2.3, legends of line charts
   * right at the line end. The name stands right of the panel, which
   * gives up the room for it (inside the panel when faceted or with a
   * labelled y axis on the right). The name is the legend: the values
   * (`endLabel`) stay at their points, apart from it. A label
   * from the data (`{field}`) resolves as it does in the legend; blank
   * leaves the end as it was. Default: false.
   */
  endLegend?: boolean;
  /** Label template for text layers and end labels: '{label} {x:.1%}'. */
  labelTemplate?: string;
  /**
   * Bar layers: the colour of the last bar along the category axis — the
   * reporting month on a time axis. ggplot2:
   * `aes(fill = month == max(month))` with a manual scale.
   */
  lastFill?: string;
  /**
   * The layer's own legend entry — ggplot2's constant mapped to colour,
   * `geom_line(aes(colour = "Plan"))`. Layers that each draw a different
   * measure in a fixed colour get a legend this way, without a Color
   * field: one key per label, in layer order, in the layer's colour, with
   * the layer's key shape (line, square, circle) and line type. Two layers
   * with the same label share one key; a layer without data has none.
   * A Color or Fill field takes over the legend — then labels are ignored.
   *
   * The label can come from the data: `{field}` stands for the value of
   * that field (key or display name, see `PlotSpec.dataFieldNames`), the
   * first non-blank one on the layer's rows, else on any row; `{field:.0%}`
   * formats a number with d3-format. A placeholder that resolves blank
   * leaves the layer without a key; a name that is no field stays as typed.
   */
  legendLabel?: string;
  /**
   * Bar layers: show a selection by colour. Selected bars take this
   * colour, the others keep theirs at full strength — instead of the
   * default, which fades everything unselected. The grey month strip
   * whose tapped year turns blue.
   */
  selectedFill?: string;
}

/** Point-specific options. */
export interface PointGeomConfig extends BaseGeomConfig {
  type: 'point';
  /** Point shape */
  shape?: ShapeType;
  /** Fill colour for two-tone shapes (ggplot2 shapes 21–25). Default: '#FFFFFF'. */
  fill?: string;
  /** Jitter width — proportion of bandwidth or pixel offset. Default: 0.4. */
  jitterWidth?: number;
  /** Jitter height — pixel offset for y. Default: 0. */
  jitterHeight?: number;
}

/** Line-specific options. */
export interface LineGeomConfig extends BaseGeomConfig {
  type: 'line';
  /**
   * Draw the line as steps, ggplot2 `geom_step(direction =)`: 'hv' goes
   * across first, then up or down (ggplot2's default); 'vh' up or down
   * first; 'mid' changes level halfway between two points. Unset: a
   * straight line from point to point.
   */
  step?: 'hv' | 'vh' | 'mid';
  /** Show arrowhead on line end. Default: false. */
  arrowShow?: boolean;
  /** Arrowhead angle in degrees. Default: 30. */
  arrowAngle?: number;
  /** Arrowhead length in px. Default: 8. */
  arrowLength?: number;
  /** Which end(s) get arrow: 'first', 'last', 'both'. Default: 'last'. */
  arrowEnds?: 'first' | 'last' | 'both';
  /** Arrow type: 'open' or 'closed'. Default: 'open'. */
  arrowType?: 'open' | 'closed';
  /** Arrow fill colour (for closed arrows). Default: same as line colour. */
  arrowFill?: string;
}

/** Bar-specific options. */
export interface BarGeomConfig extends BaseGeomConfig, PatternParams {
  type: 'bar';
  /** Fill colour. */
  fill?: string;
  /** Bar justification: 0=left, 0.5=center, 1=right. Default: 0.5. */
  just?: number;
  /** Orientation: 'x' = vertical (default), 'y' = horizontal. */
  orientation?: 'x' | 'y';
}

/** Col-specific options (like bar but always stat='identity'). */
export interface ColGeomConfig extends BaseGeomConfig, PatternParams {
  type: 'col';
  /** Fill colour. */
  fill?: string;
  /** Bar justification: 0=left, 0.5=center, 1=right. Default: 0.5. */
  just?: number;
  /** Orientation: 'x' = vertical (default), 'y' = horizontal. */
  orientation?: 'x' | 'y';
}

/** Area-specific options. */
export interface AreaGeomConfig extends BaseGeomConfig {
  type: 'area';
}

/** Text-specific options. */
export interface TextGeomConfig extends BaseGeomConfig {
  type: 'text';
  textAnchor?: 'start' | 'middle' | 'end';
  angle?: number;
  fontFamily?: string;
  dy?: string;
  /**
   * Horizontal justification, ggplot2 `hjust`. A number says which point
   * of the text sits on the position: 0 = its start (text runs right of
   * it), 0.5 = its centre, 1 = its end (right-aligned). 0, 0.5 and 1 are
   * exact SVG anchors; other values (`-0.1`, `1.2`) take the nearest of
   * them and shift by the rest of the text width, which is estimated (0.6
   * em per character), so they are close, not exact.
   * `'inward'` (ggplot2 `hjust = "inward"`): labels left of the panel
   * centre anchor at their start, labels right of it at their end — text
   * never protrudes past the panel sides. Overrides textAnchor.
   * `'outside'` (ggpbi, IBCS UN 2.3): right of a bar of 0 or more, left of
   * a negative one, 0.3 em off its end.
   */
  hjust?: 'inward' | 'outside' | number;
  /**
   * Vertical justification, ggplot2 `vjust`: 0 = the text's bottom on the
   * position (text above it), 0.5 = its middle, 1 = its top (text below
   * it); `-0.5` lifts the text half its height above. A number moves the
   * baseline by 0.7 em × vjust (0.5 is the default 0.35 em).
   * `'inward'` (ggplot2 `vjust = "inward"`): labels in the upper half go
   * below their point, lower half above — text never protrudes past the
   * panel top/bottom. Overrides dy.
   * `'outside'` (ggpbi, IBCS UN 2.3): above a column of 0 or more, below a
   * negative one, 0.3 em off its end (vjust -0.43 / 1.43).
   */
  vjust?: 'inward' | 'outside' | number;
  /**
   * Hide labels that would overlap an earlier label (ggplot2
   * `check_overlap`). First label in data order wins. Default: false.
   */
  checkOverlap?: boolean;
  /**
   * Labels find their own non-overlapping positions, like R's ggrepel
   * (`geom_text_repel`): a deterministic force layout pushes labels away
   * from each other and from data points, a spring pulls each label back
   * to its point, and labels that had to move far get a thin connector
   * line. Supersedes hjust/vjust/checkOverlap/dy. Default: false.
   */
  repel?: boolean;
  /**
   * Template for the label text. `{label}`, `{x}` and `{y}` are replaced
   * with the row's bound values; a d3-format spec after a colon formats
   * numeric values, e.g. '{label} {x:.1%}' → "Swift 8.5%". Default: the
   * label aesthetic as-is.
   */
  labelTemplate?: string;
}

/** Boxplot-specific options. Matches ggplot2 geom_boxplot() / stat_boxplot(). */
export interface BoxplotGeomConfig extends BaseGeomConfig {
  type: 'boxplot';
  /** Whisker length as IQR multiplier (ggplot2 `coef`). Default: 1.5. Infinity = full range. */
  boxCoef?: number;
  /** Show notched box (ggplot2 `notch`). Default: false. */
  boxNotch?: boolean;
  /** Notch width relative to box width (ggplot2 `notchwidth`). Default: 0.5. */
  boxNotchWidth?: number;
  /** Box width proportional to sqrt(n) (ggplot2 `varwidth`). Default: false. */
  boxVarWidth?: boolean;
  /** Whisker cap width relative to box width (ggplot2 `staplewidth`). Default: 0 (no caps). */
  boxStapleWidth?: number;
  /** Median line thickness multiplier (ggplot2 `fatten`). Default: 2. */
  boxFatten?: number;
  boxBorderColor?: string;
  boxBorderLineStyle?: LinetypeType;
  boxBorderLineWidth?: number;
  boxWhiskerColor?: string;
  boxWhiskerLineStyle?: LinetypeType;
  boxWhiskerLineWidth?: number;
  boxStapleColor?: string;
  boxStapleLineStyle?: LinetypeType;
  boxStapleLineWidth?: number;
  boxMedianColor?: string;
  boxMedianLineStyle?: LinetypeType;
  boxMedianLineWidth?: number;
  /** Show outlier points (ggplot2 `outliers`). Default: true. */
  boxOutlierShow?: boolean;
  boxOutlierColor?: string;
  boxOutlierFill?: string;
  boxOutlierShape?: ShapeType;
  boxOutlierSize?: number;
  boxOutlierStroke?: number;
  boxOutlierAlpha?: number;
}

/** Histogram-specific options. Matches ggplot2 geom_histogram() / stat_bin(). */
export interface HistogramGeomConfig extends BaseGeomConfig {
  type: 'histogram';
  /** Fill colour. */
  fill?: string;
  /** Bar justification: 0=left, 0.5=center, 1=right. Default: 0.5. */
  just?: number;
  /** Orientation: 'x' = vertical (default), 'y' = horizontal. */
  orientation?: 'x' | 'y';
  /** Number of bins. Default: 30. Overridden by binwidth. */
  bins?: number;
  /** Bin width (in data units). Overrides bins when set. */
  binwidth?: number;
  /** Explicit bin breaks (array of break values). Overrides bins and binwidth. */
  breaks?: number[];
  /** Center of one bin (determines break alignment). Mutually exclusive with boundary. */
  center?: number;
  /** Boundary between two bins (determines break alignment). Mutually exclusive with center. */
  boundary?: number;
  /** Which side of the bin interval is closed: 'right' = (a,b], 'left' = [a,b). Default: 'right'. */
  closed?: 'right' | 'left';
  /** Pad with zero-count bins at range boundaries. Default: false. */
  pad?: boolean;
  /** Empty-bin handling. Default: 'none'. */
  drop?: 'none' | 'all' | 'extremes';
  /** Computed variable mapped to the Y axis. Default: 'count'. */
  yAxis?: 'count' | 'density' | 'ncount' | 'ndensity';
}

/** Smooth method types. */
export type SmoothMethod = 'auto' | 'loess' | 'lm' | 'movingAverage';

/** Smooth-specific options. Matches ggplot2 geom_smooth() / stat_smooth(). */
export interface SmoothGeomConfig extends BaseGeomConfig {
  type: 'smooth';
  /** Smoothing method. Default: 'auto' (loess < 1000 obs, lm >= 1000). */
  method?: SmoothMethod;
  /** Show confidence band (ggplot2 `se`). Default: true. */
  se?: boolean;
  /** Confidence level (ggplot2 `level`). Default: 0.95. */
  level?: number;
  /** Loess span parameter (0–1). Default: 0.75. */
  span?: number;
  /** Number of evaluation points. Default: 80. */
  n?: number;
  /** Extend smooth to full x range. Default: false. */
  fullrange?: boolean;
  /** Fill colour for confidence band. */
  fill?: string;
  /** Band opacity (ggplot2 alpha=0.4). Default: 0.4. */
  fillAlpha?: number;
  /** Line width (ggplot2: 2x base = 1.0mm). Default: 2. */
  lineWidth?: number;
  /** Moving average window size (only for movingAverage method). Default: 5. */
  window?: number;
}

/** Density-specific options. Matches ggplot2 geom_density() / stat_density(). */
export interface DensityGeomConfig extends BaseGeomConfig {
  type: 'density';
  /** Fixed kernel bandwidth (ggplot2 `bw`). Default: Silverman's rule (R bw.nrd0). */
  bw?: number;
  /** Bandwidth multiplier (ggplot2 `adjust`) — 0.5 = wigglier, 2 = smoother. Default: 1. */
  adjust?: number;
  /** Number of evaluation points (ggplot2 `n`). Default: 512. */
  n?: number;
  /** Restrict the curve to the data range (ggplot2 `trim`). Default: false. */
  trim?: boolean;
  /**
   * Fill under the curve. `true` uses the line/group colour,
   * a string sets an explicit colour. Default: no fill (like ggplot2).
   */
  fill?: string | boolean;
  /** Fill opacity when `fill` is enabled (ggplot2 `alpha` on fills). Default: 0.3. */
  fillAlpha?: number;
}

/** Violin-specific options. Matches ggplot2 geom_violin() / stat_ydensity(). */
export interface ViolinGeomConfig extends BaseGeomConfig {
  type: 'violin';
  /** Fixed kernel bandwidth (ggplot2 `bw`). Default: Silverman's rule per group. */
  bw?: number;
  /** Bandwidth multiplier (ggplot2 `adjust`). Default: 1. */
  adjust?: number;
  /** Number of evaluation points along y (ggplot2 `n`). Default: 512. */
  n?: number;
  /** Clip each violin to its group's data range (ggplot2 `trim`). Default: true. */
  trim?: boolean;
  /**
   * Width scaling across violins (ggplot2 `scale`):
   * 'area' = equal areas (default), 'count' = area ∝ observations,
   * 'width' = every violin spans the full width.
   */
  violinScale?: 'area' | 'count' | 'width';
  /** Fill colour when no colour aesthetic is mapped. Default: '#FFFFFF'. */
  fill?: string;
}

/**
 * Horizontal reference line(s). Matches ggplot2 geom_hline().
 *
 * Drawn across the full panel width. Two forms, as in ggplot2:
 * - fixed `yintercept` here: the same line(s) in every panel. Does not
 *   affect scale training (ggplot2 does train on it — kept so saved
 *   charts do not change); lines outside the y domain are clipped.
 * - the aesthetic, `aes: { yintercept: 'field' }` on the layer: one line
 *   per row with a value (identical lines drawn once, like ggplot2's
 *   `unique()`), split by facets, and the field trains the y scale.
 * A fixed `yintercept` wins over the aesthetic (ggplot2 ignores the
 * mapping then).
 */
export interface HlineGeomConfig extends BaseGeomConfig {
  type: 'hline';
  /** Data-space y position(s) of the line(s) (ggplot2 `yintercept`). */
  yintercept?: number | number[];
}

/**
 * Vertical reference line(s). Matches ggplot2 geom_vline().
 *
 * Drawn across the full panel height; the two forms of `HlineGeomConfig`
 * — fixed `xintercept` (every panel, no scale training) or the
 * aesthetic `aes: { xintercept: 'field' }` (per row and facet, trains x).
 * Accepts Date values on time axes.
 */
export interface VlineGeomConfig extends BaseGeomConfig {
  type: 'vline';
  /** Data-space x position(s) of the line(s) (ggplot2 `xintercept`). */
  xintercept?: number | Date | Array<number | Date>;
}

/**
 * Diagonal reference line y = intercept + slope · x. Matches ggplot2 geom_abline().
 *
 * Requires continuous x and y scales (no-op on band scales).
 */
export interface AblineGeomConfig extends BaseGeomConfig {
  type: 'abline';
  /** Slope of the line (ggplot2 `slope`). Default: 1. */
  slope?: number;
  /** Y value at x = 0 (ggplot2 `intercept`). Default: 0. */
  intercept?: number;
}

/**
 * Straight segment from (x, y) to (xend, yend). Matches ggplot2 geom_segment().
 *
 * xend/yend come from the aes mapping; a missing end falls back to the
 * start value, so a segment with only xend draws horizontally. Arrow
 * options match geom_line.
 */
export interface SegmentGeomConfig extends BaseGeomConfig {
  type: 'segment';
  /** Show arrowhead on segment end. Default: false. */
  arrowShow?: boolean;
  /** Arrowhead angle in degrees. Default: 30. */
  arrowAngle?: number;
  /** Arrowhead length in px. Default: 8. */
  arrowLength?: number;
  /** Which end(s) get arrow: 'first', 'last', 'both'. Default: 'last'. */
  arrowEnds?: 'first' | 'last' | 'both';
  /** Arrow type: 'open' or 'closed'. Default: 'open'. */
  arrowType?: 'open' | 'closed';
  /** Arrow fill colour (for closed arrows). Default: same as segment colour. */
  arrowFill?: string;
}

/**
 * Point with a value range. Matches ggplot2 geom_pointrange().
 *
 * Vertical when ymin/ymax are mapped, horizontal when xmin/xmax are.
 * `size` sets the line width; the midpoint dot is `size * fatten` like
 * ggplot2's fatten parameter.
 */
export interface PointrangeGeomConfig extends BaseGeomConfig {
  type: 'pointrange';
  /** Midpoint dot radius = size * fatten (ggplot2 fatten). Default: 4. */
  fatten?: number;
  /** Midpoint shape. Default: 'circle'. */
  shape?: ShapeType;
  /** Fill colour for two-tone shapes (ggplot2 shapes 21–25). Default: '#FFFFFF'. */
  fill?: string;
}

/** ggplot2 `legend.position` values ggpbi draws. */
export type LegendPosition = 'right' | 'bottom' | 'top' | 'left' | 'inside';

/** The builder's `.legend({ … })` — ggplot2's legend theme settings. */
export interface LegendOptions {
  show?: boolean;
  /** `legend.position`. */
  position?: LegendPosition;
  /** `legend.position.inside`, `[x, y]` relative to the panel. */
  positionInside?: [number, number];
  /** `legend.justification`: words (`'top right'`) or `[x, y]`. */
  justification?: string | [number, number];
  /** `guide_legend(nrow =)`: rows of keys. Default: one row at top/bottom. */
  nrow?: number;
  /** `guide_legend(ncol =)`: columns of keys. Default: one column right/left/inside. */
  ncol?: number;
  /** `guide_legend(byrow = TRUE)`: fill the grid row by row (default: column by column). */
  byrow?: boolean;
  /** `guide_legend(reverse = TRUE)`: the keys in reverse order. */
  reverse?: boolean;
  /**
   * Names at the line ends (`endLegend`): `'auto'` (default) sends them to
   * the legend when two ends lie too close to tell apart; `'always'` keeps
   * them at the ends.
   */
  endNames?: 'auto' | 'always';
}

/**
 * A vertical (ymin/ymax) or horizontal (xmin/xmax) interval — ggplot2's
 * geom_linerange(), geom_errorbar() and geom_crossbar().
 *
 * - `linerange`: a line from min to max.
 * - `errorbar`: the same line with caps `width` wide at both ends.
 * - `crossbar`: a box from min to max, `width` wide, filled by the fill
 *   aesthetic (or `fill`), outlined in colour, with a middle line at y
 *   (`size * fatten` thick). `fatten: 0` drops the middle line — a
 *   floating bar, the building block of a waterfall.
 *
 * Width counts like a bar's: a fraction of the category band on a
 * discrete axis, of ggplot2's resolution() on a continuous one.
 */
export interface RangeGeomConfig extends BaseGeomConfig, PatternParams {
  type: 'linerange' | 'errorbar' | 'crossbar';
  /** Crossbar middle line = size * fatten (ggplot2 fatten). Default: 2.5. 0 = none. */
  fatten?: number;
  /** Crossbar fill when no fill aesthetic is mapped. Default: none (ggplot2 fill = NA). */
  fill?: string;
}

/**
 * ggplot2 geom_blank(): draws nothing, but its aesthetics train the scales.
 * The layer under ggplot2's expand_limits() — a layer whose y is a
 * "scale max" measure makes several charts share one value scale.
 */
export interface BlankGeomConfig extends BaseGeomConfig {
  type: 'blank';
}

/**
 * Discriminated union of all geom configs.
 * Discriminant: `type` field.
 *
 * TypeScript narrows the available options based on geom type:
 *   const g: GeomConfig = { type: 'point', shape: 'circle' };  // OK
 *   const g: GeomConfig = { type: 'line', shape: 'circle' };   // ERROR — shape not on LineGeomConfig
 */
export type GeomConfig =
  | PointGeomConfig
  | LineGeomConfig
  | BarGeomConfig
  | ColGeomConfig
  | AreaGeomConfig
  | TextGeomConfig
  | BoxplotGeomConfig
  | HistogramGeomConfig
  | SmoothGeomConfig
  | DensityGeomConfig
  | ViolinGeomConfig
  | HlineGeomConfig
  | VlineGeomConfig
  | AblineGeomConfig
  | RangeGeomConfig
  | BlankGeomConfig
  | SegmentGeomConfig
  | PointrangeGeomConfig;

/**
 * Helper: extract the config type for a specific geom.
 *   GeomConfigFor<'point'> → PointGeomConfig
 */
export type GeomConfigFor<T extends GeomType> = Extract<GeomConfig, { type: T }>;

/**
 * Tooltip configuration
 */
export interface TooltipConfig {
  /**
   * Enable/disable tooltips
   * Default: true
   */
  enabled?: boolean;

  /**
   * Fields to show in tooltip
   * If not specified, shows all aesthetic mappings
   */
  fields?: string[];

  /**
   * Custom tooltip formatter
   * @param point - The data point
   * @returns HTML string for tooltip content
   */
  format?: (point: DataPoint) => string;
}

/**
 * Drill-down configuration
 */
export interface DrilldownConfig {
  /** Enable/disable drill-down. Default: true */
  enabled?: boolean;

  /** Double-click callback with the underlying datum */
  onDrill?: (datum: DataPoint) => void;
}

/**
 * Faceting configuration (small multiples)
 */
export interface FacetConfig {
  /**
   * Facet by a categorical field into rows.
   * Similar to ggplot2: facet_grid(rows ~ .)
   */
  row?: string;

  /**
   * Facet by a categorical field into columns.
   * Similar to ggplot2: facet_grid(. ~ cols)
   */
  col?: string;

  /**
   * Wrap a single categorical field into a roughly square grid.
   * Similar to ggplot2: facet_wrap(~ field).
   * Takes precedence over row/col when set.
   */
  wrap?: string;

  /**
   * Number of grid columns for wrap. Default: ceil(sqrt(levels)),
   * like ggplot2's facet_wrap.
   */
  ncol?: number;

  /**
   * Number of grid rows for wrap (used when ncol is not set).
   */
  nrow?: number;

  /**
   * If true, each facet gets its own y scale domain.
   * Default: false (shared scales)
   */
  freeY?: boolean;

  /**
   * If true, each facet gets its own x scale domain.
   * Default: false (shared scales)
   */
  freeX?: boolean;

  /**
   * Relative heights of the panel rows, e.g. `[4, 1]`: the first row
   * four times as tall as the second. Recycled when shorter than the
   * number of rows, like patchwork's `heights`; the R equivalent is
   * `ggh4x::force_panelsizes(rows = c(4, 1))`. Default: equal rows.
   */
  heights?: number[];

  /**
   * Relative widths of the panel columns, e.g. `[1, 1, 1, 3]`: the last
   * column three times as wide as each of the others. Recycled when
   * shorter than the number of columns; the R equivalent is
   * `ggh4x::force_panelsizes(cols = c(1, 1, 1, 3))`. Works for
   * facet_grid columns and facet_wrap's grid alike. Default: equal columns.
   */
  widths?: number[];

  /**
   * Draw the strip labels above (and beside) the panels. Default true;
   * false is ggplot2's `theme(strip.text = element_blank())` — the strips
   * and their space go.
   */
  strips?: boolean;

  /**
   * Axes per panel row, overriding ggplot2's outer axes: 'x', 'y', 'xy'
   * or 'none' for each row, e.g. `['xy', 'none']` — the month labels sit
   * under the first row (between a line panel and a flat bar panel) and
   * the bar panel shows no scale. Rows without an entry keep the default.
   */
  rowAxes?: string[];
}

export interface SelectionConfig {
  /**
   * Enable/disable selection
   * Default: true
   */
  enabled?: boolean;

  /**
   * Selection mode
   * - single: only one item can be selected at a time
   * - multi: multiple items (shift+click)
   * Default: multi
   */
  mode?: 'single' | 'multi';

  /**
   * Stable key extractor for selection identity.
   * Useful when data objects are re-created between renders.
   *
   * Default: uses the datum object reference.
   */
  key?: (datum: DataPoint) => any;

  /**
   * Callback when selection changes
   * @param selected - Array of selected data points
   */
  onSelectionChange?: (selected: DataPoint[]) => void;

  /**
   * Power BI SelectionManager for cross-filtering.
   * When set, clicks call selectionManager.select() / clear()
   * to participate in Power BI cross-visual filtering.
   */
  selectionManager?: any;

  /**
   * How a selection shows. Selected marks always keep their own look;
   * only the unselected ones change, and nothing is added to the chart.
   * - fade: unselected marks fade to `alpha` × their own opacity
   * - grey: unselected marks turn grey (`SELECTION_GREY`)
   * Default: fade
   */
  style?: SelectionStyle;

  /**
   * Opacity factor for unselected marks in the fade style, 0–1.
   * Default: 0.3
   */
  alpha?: number;
}

export type SelectionStyle = 'fade' | 'grey';

/**
 * Data-driven highlighting, like R's gghighlight package.
 *
 * Rows (or, when a colour aesthetic is mapped, whole groups) matching the
 * predicate keep their colours; everything else is drawn in a muted grey,
 * underneath the highlighted marks, and drops out of the legend.
 */
export interface HighlightConfig {
  /**
   * Predicate over data rows. With a colour aesthetic, a GROUP is
   * highlighted when any of its rows passes (like gghighlight's
   * per-group evaluation); without one, each row is judged individually.
   */
  filter: (d: DataPoint) => boolean;
  /** Colour for unhighlighted marks (gghighlight `unhighlighted_colour`). Default: '#BEBEBE'. */
  color?: string;
}

/**
 * Optional parameters for plot rendering.
 */
export interface PlotOptions {
  /** Data-driven highlighting (like R's gghighlight). */
  highlight?: HighlightConfig;
  scales?: ScaleConfig;
  theme?: Partial<ThemeConfig>;
  xLabel?: string;
  yLabel?: string;
  /**
   * Sentence above the panel describing what the plot shows, including
   * transformations the visual applied on its own (ggplot2 `subtitle`).
   * - a string sets it explicitly
   * - 'auto' generates one, but only when something is not visible from
   *   the marks alone (auto-picked geom, summing, binning, density)
   * - 'always' generates one unconditionally
   * Default: no subtitle.
   */
  subtitle?: string | 'auto' | 'always';
  /**
   * Title at the top of the plot (ggplot2 `labs(title =)`), left-aligned.
   * A line break starts a new line; `**text**` is bold (ggtext
   * `element_markdown()`), so a business-chart title reads
   * `**Sales** in mEUR\nAug 2025..Mar 2026`. `{Field}` takes the field's
   * first value, a line whose field is blank is left out. Default: none.
   */
  title?: string;
  /**
   * Footnote at the bottom of the plot (ggplot2 `labs(caption =)`), left-
   * aligned like the title: a line break starts a new line, a line too long
   * for the plot wraps, `{Field}` takes the field's first value and a line
   * whose field is blank is left out (IBCS UN 2.5: signs, abbreviations and
   * remarks below the chart). Default: none.
   */
  caption?: string;
  /**
   * The host handed over fewer rows than the source holds (Power BI's data
   * reduction). Set this and the plot says so above the panel — regardless
   * of the `subtitle` setting, because a chart drawn from part of the data
   * must never look like a chart drawn from all of it.
   */
  truncation?: { shown: number };
  /**
   * Warn above the panel when a row-counting stat (histogram, count bars,
   * boxplot, density, violin) runs on data where no bound field identifies
   * a row — the state in which Power BI has already collapsed duplicates,
   * so the stat counts distinct values instead of observations.
   * Default: off in the library, on in the Power BI visual.
   */
  warnAggregated?: boolean;
  /**
   * What the caller knows about the rows that the spec cannot show, for
   * the `warnAggregated` check: whether the delivered rows carried a row
   * identity, and whether the caller counted them itself. The Power BI
   * visual sets it (Detail is not an aesthetic; counted bars arrive as
   * counts). Without it the check looks at the bound fields.
   */
  sourceRows?: import('./row-identity').SourceRows;
  /**
   * Locale and currency for axis labels. In Power BI these come from the
   * host (`host.locale`), so a German report reads "1.234,5" and "Mär"
   * instead of the JavaScript defaults.
   */
  format?: {
    locale?: string;
    currency?: string;
    /**
     * Group mark for numbers with groups (axis labels 'thousands',
     * 'currency', …; templates `{y:,}`), scales' `big.mark`:
     * `'\u202F'` writes "1 040", `''` none. Unset: the locale's.
     */
    bigMark?: string;
  };
  /**
   * Debug view: overlay the ggpbi code that would produce this chart.
   * An overlay rather than a layout element — inspecting a chart must not
   * resize it.
   */
  showCode?: boolean;
  /**
   * Which language the debug view speaks: the fluent ggpbi chain
   * (default), ggplot2 (R), or ggpbir — the visual's real report-file
   * JSON. All three are editable.
   */
  codeSyntax?: 'ggpbi' | 'ggplot2' | 'ggpbir';
  /**
   * Pre-rendered text for the debug view, overriding the generated code.
   * The ggpbir dialect needs host context (wells, pane state) that a
   * PlotSpec does not carry, so the visual renders it and hands it over.
   */
  codeTextOverride?: string;
  /**
   * Host hooks for editing the code shown by the debug view (Deneb-style).
   * Like `tooltipService`, these are live callbacks, not serializable
   * state: `onApply` receives the edited text and returns an error message
   * or null, after which the host re-renders. Applied edits are durable —
   * there is no reset; deletions write defaults back to the pane.
   */
  codeEdit?: {
    onApply?: (code: string) => string | null;
    edited?: boolean;
    /** Default for the editor's modal (vim) layer; Ctrl+M overrides per session. */
    vimDefault?: boolean;
    /** The header's ✕ — the host persists showCode off. */
    onClose?: () => void;
    /**
     * Dock the editor into this element instead of overlaying the chart —
     * the advanced-edit split view: editor left, chart right.
     */
    dockHost?: HTMLElement;
    /** Display names of the bound well fields, for autocomplete. */
    fields?: string[];
    /** The header's language switch — the host persists the next dialect. */
    onSyntaxChange?: (syntax: 'ggpbi' | 'ggplot2' | 'ggpbir') => void;
    /** The header's vim switch / Ctrl+M — the host persists the state. */
    onVimChange?: (on: boolean) => void;
  };
  /** Display names per aesthetic for the generated subtitle (Power BI field names). */
  fieldLabels?: Partial<Record<'x' | 'y' | 'color' | 'fill' | 'pattern' | 'size' | 'facetCol' | 'facetRow', string>>;
  showLegend?: boolean;
  /**
   * Where the legend goes, ggplot2 `theme(legend.position =)`: outside the
   * panel on one side (default right; top and bottom lay the keys out in a
   * row), or `'inside'` the panel, placed by `legendPositionInside` and
   * `legendJustification`.
   */
  legendPosition?: LegendPosition;
  /**
   * ggplot2 `legend.position.inside`: the anchor point inside the panel,
   * `[x, y]` relative (0 = left/bottom, 1 = right/top). Default: the
   * justification, so `'top right'` puts the legend in the top right corner.
   */
  legendPositionInside?: [number, number];
  /**
   * ggplot2 `legend.justification`: which point of the legend box sits on
   * the anchor — words (`'top right'`, `'bottom left'`, `'center'`, …) or
   * `[x, y]` relative to the box. Default `'center'`, as in ggplot2.
   */
  legendJustification?: string | [number, number];
  /**
   * ggplot2 `guide_legend(nrow =)`: lay the keys out in this many rows.
   * Default: one row for a top or bottom legend, otherwise as many rows
   * as `legendNcol` needs. Applies to every guide of the plot.
   */
  legendNrow?: number;
  /**
   * ggplot2 `guide_legend(ncol =)`: this many columns of keys. Default:
   * one column for a right, left or inside legend.
   */
  legendNcol?: number;
  /**
   * ggplot2 `guide_legend(byrow =)`: fill the grid row by row. Default
   * `false`, as in ggplot2 — column by column, so with `legendNrow: 2`
   * the first two keys stand one above the other.
   */
  legendByrow?: boolean;
  /**
   * ggplot2 `guide_legend(reverse = TRUE)`: the keys in reverse order —
   * with a legend from layer labels, the layer drawn last (on top) first.
   */
  legendReverse?: boolean;
  /**
   * Names at the line ends (`endLegend`): only where it is clear which
   * name belongs to which line. Default `'auto'`: when two line ends lie
   * closer than a line of text, every name of the chart goes into the
   * legend instead (on the right unless the legend is placed elsewhere),
   * one key per line. `'always'` keeps the names at the ends, pushed apart.
   */
  endLegendMode?: 'auto' | 'always';
  /**
   * Data key → the field's display name, where the two differ (Power BI
   * keys rows by well: a Tooltips measure is `tooltip`, `tooltip1`, …).
   * Lets a `legendLabel` template name a field by the name the author
   * sees, `'{Plan basis}'`. Library data needs none: keys are the names.
   */
  dataFieldNames?: Record<string, string>;
  tooltip?: TooltipConfig;
  /**
   * Power BI TooltipService for native tooltips.
   * When set, PBI-native tooltips are used instead of DOM overlay.
   */
  tooltipService?: any;
  selection?: SelectionConfig;
  drilldown?: DrilldownConfig;
  facet?: FacetConfig;
  width?: number;
  height?: number;
}

// ---------------------------------------------------------------------------
// Layer — the Grammar of Graphics composition unit
// ---------------------------------------------------------------------------

/**
 * A Layer in the Grammar of Graphics pipeline.
 *
 * Like ggplot2's layer(): each layer combines a geom (visual mark),
 * an optional stat (data transformation), and optional per-layer aesthetics.
 * Position adjustment is specified on the geom config.
 *
 *   layer({ geom: { type: 'bar' }, stat: 'count', aes: { color: 'region' } })
 */
export interface Layer {
  /** Geom type and visual configuration (type-safe via discriminated union). */
  geom: GeomConfig;
  /** Statistical transformation. Default: inferred from geom (bar→count if no y, else identity). */
  stat?: StatType;
  /** Per-layer aesthetic overrides (ggplot2: layer-local aes()). */
  aes?: Partial<AesMapping>;
}

/**
 * Full plot specification — the Grammar of Graphics pipeline input.
 */
export interface PlotSpec extends PlotOptions {
  data?: DataPoint[];
  aes: AesMapping;
  /** Layers (Grammar of Graphics). Each layer = geom + stat + aes. */
  layers: Layer[];
}
