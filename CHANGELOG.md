# ggpbi Development Log

## 2026-12-19 - v0.15.0

- **Theme preset Business charts writes its values for reading**
  (theme `groupedLabels`): 1 040 instead of 1040, the report language's
  decimal mark, at most two decimals. A label template wins: `{label}`
  keeps a number field that holds years at 2024. Under every preset a
  label no longer shows binary noise (0.30000000000000004).
- **Values stay at their column**: an outside label moves past a
  neighbouring column by one line at most; a value that is still covered
  is left out. Before, wide values floated far above low columns.
- **Zero line of the Business charts preset**: with only negative values
  the line is at zero with the names above it; bars have an upright line
  at zero instead of one under the panel; with columns on both sides of
  zero at one category the names go below the panel; a year that would
  lie on a negative column goes below the panel.
- **Stacked values stand in the middle of their segments** under Theme
  preset Business charts, as documented, until the report sets the
  position.
- **Long text is no longer cut off**: titles wrap at spaces, category
  names left of the panel wrap (then end in "…" with the full name as
  tooltip), and the outer names under the panel move in.
- **Axis labels no longer pile up after a page change**: Power BI can draw
  a chart while its page is still hidden. The labels have no measurable
  size then, and the axis kept them all; now it works with estimated
  widths, so a static SVG export thins them out too.
- **Demo page *Showcase: Line Names, Footnote & Text Fields***: line names
  at the line end, title and footnote from text fields, and the thousands
  separator in a Power BI report.

## 2026-12-19 - v0.14.0

- **Theme preset Business charts: value axis without numbers, always** (Power BI):
  also when no layer labels the values (columns that show a shape, not
  readings), until the report sets Show labels.
- **Value gap = half the digit height of the value font**: values keep
  0.36 em off their columns (`vjust` -0.51 / 1.54 under Theme preset
  Business charts, was 0.3 em), and the axis labels keep the same gap off the axis:
  in Power BI half the digit height of the first text layer's size (else
  the axis text size) until the report sets Axis text gap.
- **Category labels at the zero line** (`axisLineAtZero`, Theme preset
  Business charts): once values go below zero the tick labels move with the axis
  line to y = 0, and a category whose columns point down has its name
  above the line (IBCS EX 1.1-2). With `periodMonths` the month name
  moves, the year row stays below.
- **Year at its line** (`axisGroupLines`): the year separator reaches
  past the axis as high as a label above it, and each year stands just
  right of its line, where it begins. The period before the first line
  gets no label (IBCS EX 1.1-2).
- **Theme preset Business charts: months over years** on a date x axis (Power BI),
  with the year line and the year at it, until the report sets Date
  format, Date breaks or Label position.
- **Outside labels make way for other layers**: a value label set
  Outside moves further out, away from its column, where another layer
  draws (a previous-year line, a marker, a second series), and the
  scale keeps room for it.
- **Room for line end values**: a line's end values (`endLabel`, at
  the last point and at year ends) take part in the y scale like text
  labels. The panel keeps room above a rising end and below a falling
  one, so the value stands there instead of dodging into the line.
- **Theme preset Business charts sets its rules until the report does** (Power
  BI): value labels outside their columns, above positive and below
  negative ones, right / left of bars (UN 2.3); columns 2/3 of the
  category (UN 3.1); the value axis from zero and without numbers while
  the values stand at the data (SI 3.1); the legend in stacking order;
  line names at the line end; a space between thousands. The preset's
  theme adds the x axis line on the zero line once values go below zero
  (`axisLineAtZero`), year separators (`axisGroupLines`) and an axis
  text gap of 0.3 × the base size. A property the report's visual.json
  carries wins, whatever its value.
- **Outside** (`vjust` / `hjust` `'outside'`): a label above a column of
  0 or more and below a negative one (right / left of a bar), 0.3 em off
  its end. Power BI: Vertical / Horizontal justification → **Outside,
  with a gap**.
- **Values over columns with a gap**: Vertical justification offers
  **Above, with a gap** (ggplot2's usual `vjust = -0.5`) and **Below,
  with a gap** (`vjust = 1.5`), so a value label no longer touches its
  column as with Bottom (`vjust = 0`). Under Theme preset Business charts they take
  the 0.3 em of the IBCS examples: `vjust = -0.43` / `1.43`.
- **Axis text**: `axisTextPadding` sets the gap between the axis and its
  tick labels (ggplot2 `axis.text = element_text(margin =)`), and the
  panel gives up the room. Power BI: Theme → **Axis text size** (the
  existing `axisTextSize`, 0 = from the font size) and **Axis text gap**.
- **Lines between label groups** (`axisGroupLines`): a short line below
  the x axis before every tick label with a second line (`"Jan\n2026"`)
  — the year separator on a month axis, placed by the labels, with
  no position to set. On a time axis with period labels the line sits
  between two neighbouring periods (December | January under year
  labels); a period too narrow for its label stays unlabelled, and
  `showLabels: false` removes the period labels and their lines with the
  tick labels. Power BI: Theme → **Lines between label groups**.
- **Month names above period labels** (`dateLabelPosition:
  'periodMonths'`): a time axis with period labels adds a line of short
  month names whenever every month has room for its name — twelve months
  yes, thirty-six no — so one chart serves a one-year and a three-year
  range. Tapping a month name selects that month. Power BI: X Axis →
  Date label position → **Centred on the period, months above**.
- **Notice when no data** (Power BI: Theme): off keeps a visual without
  rows blank instead of "No data to display" — for visuals stacked on
  one spot that take turns.
- **Legend at the line end** (`endLegend: true`, IBCS UN 2.3): a line or
  area layer's `legendLabel` stands right of its last point instead of in
  the legend. The name is the legend; the values (`endLabel`) stay data
  labels at their points, apart from it. The panel gives up the room on
  the right; close ends push their names apart (faceted plots and a
  right-hand y axis with numbers or a title keep the name inside). A label from the data
  (`{field}`) resolves as in the legend. Power BI: Layer → Line →
  **Legend at end** (shown once the layer has a Legend label).
  `theme.endRoom` (Theme → **Line-end room**) fixes that room in px, so
  stacked charts keep one time axis; a right legend of a chart without
  names stands in it. Names only where it is clear which line they
  name: ends closer than a line of text send every name to the legend
  (on the right, shown even if off); `.legend({ endNames: 'always' })`
  (Legend → **Line-end names always**) keeps them at the ends.
- **Text fields** (Power BI): a new well for measures that only fill
  `{Field}` in the title and in labels. They are not drawn, stay out of
  the tooltip and add no rows to the chart.
- **Footnote** (`caption`, ggplot2 `labs(caption =)`): text at the bottom
  of the chart, with line breaks, `**bold**` and `{Field}`; a long line
  wraps. The axis title and a bottom legend stay above it. Power BI:
  Theme → **Footnote**.
- **Business charts: title.** Measure names in the first title line (of
  three lines, in the second) are bold without `**` marks, and one line
  stays free between title and chart.

## 2026-12-19 - v0.13.0

- **Text labels over several lines**: a label with a line break
  (`"Jan\n2026"`) draws one line under the other, as ggplot2's
  `geom_text()` does; `vjust` places the whole block.
- **Thousands separator** (`.format({ bigMark })`, scales'
  `label_number(big.mark =)`): a narrow no-break space writes the IBCS
  `1 040`, `''` none; unset keeps the locale's mark. Axis formats with
  groups and label templates with `,` use it. Power BI: Theme →
  **Thousands separator**.
- **Steps** (ggplot2 `geom_step()`): the line option `step: 'hv' | 'vh'
  | 'mid'`; the R code view writes and reads `geom_step(direction =)`.
  Power BI: Layer → Line & Arrow → **Steps**. Through a waterfall's bar
  ends, drawn under the bars, the steps are the connectors — new
  gallery sample *Variance waterfall with connectors*, with signed
  labels (`bridge` gains `top` and `label`).
- **A number on a category axis counts levels** (ggplot2): level k sits
  at k, so `geom_vline(xintercept = 3.5)` draws between the third and the
  fourth category — the year separator between Dec and Jan. Fixed
  positions, the `xintercept` / `yintercept` aesthetic and the Power BI
  Reference Lines card all place it. **Behaviour change:** such a number
  used to draw nothing.
- **Tick labels over two lines:** a category with a line break
  (`"Jan\n2026"`; in Power BI a DAX column with `UNICHAR(10)`) draws as
  two lines, and the axis makes room for them.
- **Title** (`.title()`, ggplot2 `labs(title =)`): lines at the top of
  the plot, `**bold**` as in ggtext's `element_markdown()`, `{Field}`
  from a field's first value (a blank field drops its line) — the IBCS
  title, `**Sales** in mEUR` over `Aug 2025..Mar 2026`. Above a top
  legend and the subtitle. Power BI: Theme → **Title** (a text box,
  Enter for a new line). The R code view writes `labs(title =)` (with
  `<br>` and `theme(plot.title = ggtext::element_markdown())` when the
  title has bold runs) and reads it back; the JS view writes `.title()`.
- Theme elements for text: `axisTextSize`, `axisTextColor`
  (`axis.text = element_text(size =, colour =)`), `titleSize` and
  `titlePosition` (`plot.title.position`). The axis room follows the
  tick label size.
- **`themeBusiness()` / preset Business charts: one text size.** Tick labels and the
  title are as large as the value labels (12 px at base size 11, were
  8.8 px) and dark (`#333333`); the title starts at the plot's left
  edge. Visible in the gallery's *Business-chart theme* and *Stacked
  columns with labels at the data*, which now carry a business-chart title, and
  in every Power BI visual on the Business charts preset.

## 2026-12-19 - v0.12.0

- **Fix:** The same measure in two wells, such as **Y** and **Label**, now
  reaches both. Power BI sends it as one column, and only the first well
  got the value: bars had no labels, and points sized by their own
  measure all had one size.
- **Fixed: colour on one layer.** A colour or fill mapped on a single
  layer (`.layer({ aes: { color: 'series' } })`, ggplot2
  `geom_text(aes(colour = series))`) was ignored: no scale trained on
  it, so the layer fell back to its default colour. It now trains the
  colour (fill) scale — manual values and a legend included — while the
  other layers stay unmapped.
- **Fixed: a colour set on a layer wins over the mapping on every geom**,
  as the docs said and ggplot2 does (`geom_point(colour = "grey20")`).
  Points, lines, areas, bars, segments, intervals, boxplots, histograms,
  smooths, densities and line end marks let the Color (or, on bars, the
  Fill) mapping win before; text already did. **Behaviour change in
  Power BI:** a layer whose own Color is set no longer follows the Color
  or Fill well. Clear the layer colour to get the mapped colours back.
- A selection in another visual on the page shows in ggpbi visuals, as in
  Power BI's own visuals: the selected share is drawn solid over the
  faded full mark. Bars, stacked and filled bars, counted and summed bars,
  histogram bins, lines and areas draw the share with the same geometry;
  points, labels (stacked labels too), segments, point ranges, line
  ranges, error bars and crossbars keep their look or fade per row;
  boxplots, violins, densities and smooths keep or fade as a whole.
  The faded part follows the Selection card (Fade or Grey, Fade to), a
  tooltip adds a *Selected* row, and a click in the visual itself still
  wins. Before, ggpbi declared highlight support but ignored it, so a
  selection elsewhere showed nothing at all.
- A new **Pattern** well and **Pattern scale** card bring ggpattern's
  `aes(pattern =)` and `scale_pattern_manual()`: bars (`bar`, `col`,
  stacked, dodged, nudged) and crossbars draw stripes or crosshatch per
  level over their own fill — `FC = stripe, PL = none`; levels without a
  value stay plain, and without values the levels take `none`, `stripe`,
  `crosshatch` in turn. Business-chart notation (IBCS) needs no switch:
  actual solid, plan outlined, forecast hatched come from a scenario
  field in Fill and Pattern. Layer parameters `patternAngle` (45),
  `patternSpacing` (6 px), `patternDensity` (0.35) and `patternColour`
  (the theme ink) sit in the layer card's new **Pattern** group. The same
  field in Fill (or Color) and Pattern gives one legend whose keys show
  the pattern; a pattern field of its own gets its own guide. Patterns
  are SVG `<pattern>` elements, one per combination, with ids unique on
  the page. The code views write and read `.aes({ pattern })`,
  `.scale({ pattern: { values } })`, `geom_col_pattern(pattern_angle =
  …)` and `scale_pattern_manual(values = c(…))`. **Stroke width** now
  also shows for bar layers (bars draw an outline once it is set). Areas
  do not draw patterns yet. New gallery sample *Actual, plan and
  forecast* on an invented `salesScenarios` table, also on the demo page
  *Gallery: Business Charts (Scenarios)*. #351

## 2026-12-18 - v0.11.0

- **Labels at the data** (IBCS SI 3.1, UN 2.3): a text layer stacks like
  its bars — `position: 'stack'` (or `'fill'`) with `stackVjust` puts
  each label at that share of its segment, ggplot2
  `geom_text(position = position_stack(vjust = 0.5))`; 0 the lower edge,
  1 the upper (default). The text rows stack exactly like the bar rows
  (category, group order, negatives below zero); labels and `{y}` show
  the value, not the stack position; blank values draw nothing and stay
  out of the stack. `position: 'dodge'` puts labels over dodged bars
  across the layer's `width` (`position_dodge(width = 0.9)`).
- On a stacked text layer `nudgeX` / `nudgeY` move the labels after
  stacking — series names beside the last column instead of a legend
  (ggpp `position_stacknudge(x =)`); a category axis widens its outer
  padding so labels past the last band stay in the panel.
- A colour set on a text layer wins over a Color mapping, as a ggplot2
  parameter overrides the aesthetic.
- Power BI: Text layers show **Place in segment** with Position Stacked
  / Fill, **Width** with Dodge, **Nudge X / Y** with Stacked / Fill.
  R code view writes and reads `position_stack(vjust =)`,
  `position_fill(vjust =)`, `position_dodge(width =)` (text) and
  `ggpp::position_stacknudge(vjust =, x =, y =)`; the code editor writes
  `stackVjust` back to the pane.
- **Fixed: position_nudge on a continuous axis** grew the axis far beyond
  the nudge — the room was the nudge over the *layer's own* data span,
  so a filtered label layer (two bars' worth of values) nudged by 0.5
  stretched −7 … 13 to −10 … 20, and two such layers shrank the bars to
  a tenth. The scale now trains on the nudged positions, as ggplot2's
  does.
- **Room for text by justification**: a text layer no longer pads a
  continuous axis by 2 em at both ends. Each label reaches out by its
  estimated width on the side its `hjust` puts it (and its height by
  `vjust`), and the axis widens only by what reaches past the data.
  Visible in the gallery: the *table with a bar column* numbers now end
  at the right of their column (as in ggplot2); the *Business-chart theme* sample's
  top value label no longer touches the panel edge.
- New gallery sample **Stacked columns with labels at the data**:
  values centred in grey segments, totals above, series names beside the
  last column, no legend, no y labels; invented `revenueMix`. Demo page
  *Gallery: Labels & Highlight*, with `Stats[Mix total]` and
  `Stats[Mix last]`.
- **Reference lines from the data**: `xintercept` / `yintercept` as
  aesthetics, ggplot2 `geom_vline(aes(xintercept = f))` /
  `geom_hline(aes(yintercept = f))` — `.layer({ geom: { type: 'vline' },
  aes: { xintercept: 'f' } })`. One line per row with a value, so facets
  split them: a target line per facet, or a line in only the facet that
  has the layer's rows. Identical positions in a panel draw one line
  (ggplot2 draws `unique()` rows); rows without a value drop with the
  usual console warning (`naRm` silences it). The field trains its
  position scale, as in ggplot2. Fixed `xintercept` / `yintercept`
  options are unchanged: every panel, no scale training (ggplot2 does
  train on them; saved charts keep their axes). Lines stay inert — no
  selection, no tooltip.
- Power BI: layer types **Vertical line** (at the layer's X field) and
  **Horizontal line** (at its Y field); Line type now shows for them. The
  X well takes **four** measures (was three) and X field offers *4. X
  field*. The Reference Lines card is unchanged.
- Code views: `geom_vline(aes(xintercept = field))` and
  `.geom('vline', { aes: { xintercept: 'field' } })`, written with the
  field's well name and read back; `aes(xintercept = 0)` in R points to
  the fixed spelling `geom_vline(xintercept = 0)`. Editor completions
  know `xintercept` / `yintercept`.
- The **table with a bar column** sample draws the zero line in the
  bar column only: `geom_vline(data = ~ subset(.x, column == "ΔPL bar"),
  aes(xintercept = zero))`; on the demo page a Vertical line layer at the
  new measure `Stats[Table zero line]` (X field 4).
- New gallery sample **Table with a bar column (facets as columns)**
  (IBCS CO 4.4, UN 4.1): AC | PL | ΔPL right-aligned as text plus a ΔPL
  column of green/red bars, one facet per table column with free x
  scales, the strips as headers, column widths `1,1,1,3`, regions top to
  bottom. Invented long table `regionTable` (the `regions` figures
  reshaped); also on the demo page *Gallery: Tables*, beside the text
  table, with the text measure `Stats[Table bar label]`.
- **X field per layer** in Power BI, the twin of Y field: Layer →
  General → **X field** (*Auto*, *1.* … *3. X field*) gives a layer one of
  the X well's measures as its x (ggplot2 `aes(x =)` per layer). Auto
  keeps the first measure; segment ends and ranges still take the others.
- **Facet column widths**, the mirror of row heights: `.facet({ widths:
  [1, 1, 1, 3] })`, ggh4x `force_panelsizes(cols = c(1, 1, 1, 3))`.
  Recycled over the columns of a `facet_grid` or a `facet_wrap` grid.
  Facets (Small Multiples) → **Column widths** (text, e.g. `1,1,1,3`).
  The R code view writes rows and cols in one `force_panelsizes()` call
  and reads either back; the code view edits write back to the pane.
- The R code view reads the `vars()` spelling of facets:
  `facet_grid(rows = vars(a), cols = vars(b))`, `facet_wrap(vars(g))`.
- **Fix: positions mapped by a layer only.** `aes(y = region)` with
  `geom_text(aes(x = ...))` and `geom_col(aes(x = ...))` drew every bar
  at `x="NaN"`: without a plot-level x the pipeline gave the chart a
  single-category pseudo x and typed the scale from it. Now the first
  layer's field types the axis, and a scale trains on every field mapped
  to it — the plot's and each layer's, on x as on y (x used to take only
  the plot's field). Faceted panels train both axes on their layers'
  bound values, so free x and free y scales work with layer-level
  positions for every geom. Bar orientation is inferred per layer. A
  blank layer's own x now widens the x axis like its y the y axis. A
  field that only some rows of a long table hold no longer fails the
  "field not found" check.
- **A single value on a continuous axis** spans the value ± 0.05, as in
  ggplot2 (`scales::expand_range()`, `zero_width = 1`): the value sits in
  the middle of the panel. Free facet panels used to widen it by half its
  size.
- New gallery sample **Text table (cross of two discrete scales)** on
  the invented `regions` table (five regions × AC, PL, ΔPL): right-aligned
  numbers (`hjust = 1`, `position_nudge(x = 0.2)`), headers on top,
  regions top to bottom, a signed variance coloured green/red through a
  `sign` field and `scale_colour_manual()`. Also on the new demo page
  *Gallery: Tables*, with the text measure `Stats[Table label]` (Power
  BI takes one Label field per visual, so the measure formats each
  figure; the variance gets `+` or the minus U+2212).
- **Text justification**, ggplot2 `geom_text(hjust =, vjust =)`: numeric
  `hjust` / `vjust` on text layers besides `'inward'`. 0, 0.5 and 1 are
  exact (the text starts, centres or ends on its position); values in
  between or outside shift the label by its estimated width (0.6 em per
  character), as the inward and overlap checks already estimate it.
  Right-aligned numbers in a column: `hjust: 1` with
  `position_nudge(x = 0.4)` into the band. Layer → Position →
  **Horizontal justification** (Left / Centre / Right / Inward) and
  **Vertical justification** (Bottom / Middle / Top / Inward); `repel`
  ignores both. Both code views read and write them.
- **Signed numbers** documented and tested: `labelTemplate:
  '{label:+,.0f}'`, R `scales::label_number(style_positive = "plus")`,
  gives `+13` and `−7` (d3 writes the typographic minus U+2212).
- **X axis at the top**, ggplot2 `scale_x_discrete(position = "top")`:
  X Axis → **Position** *Bottom* / *Top* (`.scale({ x: { position:
  'top' } })`). Labels, ticks, the axis title and an x axis line move
  above the panel; a subtitle and a top legend stay above them. With
  facets the axis sits above the top panel of each column, outside its
  strip; a free x scale gives every row one.
- **Reverse order of a discrete axis**, ggplot2 `scale_y_discrete(limits
  = rev)`: X Axis / Y Axis → **Reverse order** (`.scale({ y: { reverse:
  true } })`). A discrete y puts the first level (in data order) at the
  bottom; reversed it is at the top. Bars inside a band, the legend and
  axis-label selection keep their order; facets reverse every panel. The
  R code view now writes `scale_x_discrete()` / `scale_y_discrete()` for
  a discrete axis.

## 2026-12-18 - v0.10.0

- **Business charts**: a theme preset for management reports, based on
  ISO 24896, with its own page [Business charts](docs/business-charts.md).
  It is a first version: later versions will set more of the rules by
  themselves, so charts on this preset can change their look.
- **Legend rows, columns and order**, ggplot2's
  `guides(colour = guide_legend(nrow =, ncol =, byrow =, reverse =))`:
  Legend → **Rows**, **Columns** (0 = automatic), **Fill by row** and
  **Reverse order** (`nrow`, `ncol`, `byrow`, `reverse`). A top or bottom
  legend can break into two or more rows — the room below or above the
  panel grows with them, facets included — and a side or inside legend
  into columns; each column is as wide as its longest label. As in
  ggplot2 the grid fills column by column unless Fill by row is on.
  Reverse lists the last layer (drawn on top) first, and turns a Color
  field's levels around too. Code views: `.legend({ nrow: 2, reverse:
  true })` and `guides(colour = guide_legend(nrow = 2, reverse = TRUE))`
  (`fill =` / `color =` read the same).
- A **legend label from the data**: `legendLabel` may name a field in
  braces, `{Plan basis}`, with text around it and an optional d3 format
  for numbers (`Plan ({Plan growth:+.0%} vs PY)`). In Power BI the field
  sits in the Tooltips well — typically a text measure — and is named as
  the well shows it. The value is the first non-blank one on the layer's
  rows (else any row); a blank result drops the key, like a layer
  without data. New gallery sample *Legend in two rows, reversed, one
  label from the data* on the invented `sales` table, also on the demo
  page *Gallery: Legend & Direct Labels* (new measure `Stats[Plan
  growth]`).
- A **legend from layer labels**: layers that each draw their own
  measure in a fixed colour get a legend without a Color field. Layer →
  General → **Legend label** (`legendLabel`) on each layer is ggplot2's
  constant mapped to colour, `geom_line(aes(colour = "Plan"))`. One key
  per label, in layer order, in the layer colour, with the layer's key
  shape (line, square for bars, circle for points); a dashed layer has a
  dashed key. Two layers with the same label share a key, and a layer
  whose values are all blank — a measure empty under the current filter
  — has none. No title; the keys select nothing on click. Works with
  every legend position, inside included. A Color or Fill field still
  makes the legend on its own; labels never mix with it. The ggplot2
  code view writes and reads `aes(colour = "…")` per geom with the
  colours in `scale_colour_manual(values = c(…))` (plus `breaks =` when
  layer order is not alphabetical); the ggpbi view `legendLabel: '…'`.
  New gallery sample *Legend from layers* on the invented `sales` table,
  also on the demo page *Gallery: Legend & Direct Labels*.
- **Same scale across visuals** (#352). X Axis and Y Axis get **Min**
  and **Max** (ggplot2 `limits = c(min, max)`): empty is automatic, one
  end may stay empty, Min not below Max and date axes ignore them, and
  numeric limits from the code views now write back to these slices. A
  new layer type **Blank (scale only)**, ggplot2's `geom_blank()`, draws
  nothing but its Y field trains the scale: with a "scale max" measure on
  a Blank layer in each visual, all of them end at the same number and
  follow slicers. New gallery samples *Same scale across charts* on an
  invented `units` table (two business units), also on the demo page
  *Gallery: Business Charts* with the measure `Stats[Scale max]`.
- Bar value axes are trained the ggplot2 way: zero and the stack tops
  join the data before the 5 % expansion, and the expansion runs once.
  Before, the top depended on the smallest bar (bars of 5 to 120 got an
  axis from −7 to 132, bars of 40 to 120 one from 0 to 130) and a set
  max was widened by 5 %. Now any bars up to 120 get 0–126, and limits
  are exact. Unfaceted bar charts are a few percent taller.
- Three interval geoms from ggplot2, all reading `ymin`/`ymax` (or
  `xmin`/`xmax`) like `pointrange`: **Line range** (`geom_linerange`),
  **Error bar** (`geom_errorbar`, with caps) and **Crossbar**
  (`geom_crossbar`, a box with a middle line at y). Caps and boxes are as
  wide as a bar of the same `width`. With two measures in Y, a crossbar
  floats from the first to the second without a middle line. That is a
  waterfall step: a waterfall is a crossbar per step, from its start to
  its end, filled by kind, with no waterfall geom. New gallery sample
  *Waterfall from ymin/ymax* on an invented `bridge` table, also on the
  demo page *Gallery: Business Charts*. Part of #213; `stat_summary()`
  and dodged error bars are still open.
- A new **Fill** well and two new cards, **Color scale** and **Fill
  scale**, bring ggplot2's `aes(fill =)` and
  `scale_colour_manual()` / `scale_fill_manual()`. Bars fill by the
  Fill field — a column, or a measure returning a text such as `"pos"` /
  `"neg"` — and Values names a colour per level
  (`pos = #8CB400, neg = #E0301E`) or lists colours in level order;
  levels without a colour are grey50, ggplot2's `na.value`. With Color
  bound as well, Color draws the bar outline. A Fill field other than the
  Color field gets its own legend. Variances coloured by sign need no
  special switch. `lastFill` stays and recolours the last bar after the
  Fill scale. The code views write and read
  `.scale({ fill: { values } })` and `scale_fill_manual(values = c(…))`;
  a Fill field only reaches bars for now. New gallery sample *Variance
  coloured by sign* on an invented `sales` table, also on the demo page
  *Gallery: Business Charts*.
- The legend can sit **inside the panel**, as in ggplot2's
  `theme(legend.position = "inside")`. Legend → Position *Inside the
  panel*, then **Inside: corner** (`legend.justification`) and
  optionally **Inside: x, y** (`legend.position.inside`, e.g.
  `0.95, 0.9`). The panel keeps its full size, and the legend has a
  paper-coloured background. In code: `.legend({ position: 'inside',
  justification: 'top right' })`; the ggplot2 code view writes and reads
  `theme(legend.position = …, legend.position.inside = …,
  legend.justification = …)`, and `.legend(false)` /
  `theme(legend.position = "none")` now reach the code views too.
- **Fix:** A label lifted above its bar (`dy: '-0.5em'`) is no longer cut
  off at the highest bar; the value axis makes room for it.
- **Fix:** Legend → Position *Bottom*, *Top* and *Left* now do what they
  say. Before, the legend was always drawn on the right. Top and bottom
  lay the keys out in one row.
- New gallery samples *Legend inside the panel* and *Direct labels at the
  line ends* (the existing `endLabel` / `labelTemplate`), on the demo page
  *Gallery: Legend & Direct Labels*.
- Layers take a **Width** and a new position, **Nudge**, with **Nudge X**
  and **Nudge Y** — ggplot2's `width` and `position_nudge()`. Two
  narrower bar layers, each nudged half the offset to its side, draw the
  business-chart pair of columns: the actual in front of the shifted
  previous year. On a category axis a nudge counts in category
  distances (`0.08` = 8 % of the step), on a numeric axis in data units,
  on a time axis in days. Nudge works on every geom (labels above bars,
  dots beside them); a continuous axis widens to keep nudged marks
  inside. The ggplot2 code view writes and reads
  `position = position_nudge(x = …)`. New gallery sample and demo page
  *Gallery: Business Charts*, on an invented `sales` table.
- A business-chart theme: Theme → Preset **Business charts**, or
  `themeBusiness()` in code, or the style preset of the same name. It is
  built from ordinary theme elements: white panel, no grid, no ticks,
  black ink and an x axis line. The axis lines are new theme elements,
  ggplot2's `axis.line.x` / `axis.line.y`, with their own switches
  (**X axis line**, **Y axis line**); they are off by default as in
  `theme_grey()`. New gallery sample *Business-chart theme* on an
  invented `sales` table, also on the demo page *Gallery: Business
  Charts*.
- A visual now holds up to **six layers** instead of three, and the **Y**
  well takes six fields. Layers 4 to 6 are for report files and the code
  editor: set `layer4` (to `layer6`) with `enabled: true` in the report
  file, or write a fourth `.geom(…)` in the editor, which is now saved to
  the report like the first three. The Format Pane still shows three
  layer cards; the card of a later layer appears only while that layer is
  on. This makes charts possible that needed one layer too many, such as
  two lines, a dashed baseline and bars per month in a second panel.

## 2026-12-18 - v0.9.0

- Power BI tooltips name each row by the field you dragged in, not by the
  visual's internal key: `mpg` instead of `yRaw1`, `Average of mpg`
  instead of `y1`, `hp` instead of `size`. This covers X and Y measures,
  "Don't summarize" fields, Size, Label and the colour series. Counted bars
  name their height `count` instead of `__count`.
- Histograms bin exactly like ggplot2's `stat_bin()`. The last bar no longer
  trails an empty bin: `bins: 30` draws 30 bins, not 31, and `binwidth: 5`
  on 1–10 ends at 10. Without `boundary` or `center` the bins line up as
  in ggplot2. With `bins`, the first bin is centred on the minimum and the
  last on the maximum. With `binwidth`, the edges fall on odd multiples of
  half the width. Before, every edge sat on a multiple of the width, so
  bars can shift by half a bin. For the old edges with a bin width, set
  `boundary: 0` (in the Format Pane, where 0 means "not set": Boundary =
  the bin width).
- `bins` with a `boundary` whose grid the data's minimum or maximum lies
  on uses the width (max − min) / bins, like ggplot2 4.0. `bins: 1`
  ignores `center`, and a range that is zero up to rounding gets
  ggplot2's 0.1-wide bin.
- Screen readers hear dates and values the way the axes print them, in
  the report language. A bar on a time axis used to announce JavaScript's
  raw date and an unformatted float ("Wed Dec 31 2025 00:00:00 GMT+0100
  (…): 5.142"); it now reads "Dez. 2025: 5,1" in a German report. Dates
  follow the axis's date format but are never coarser than the data
  (monthly bars under a yearly axis still name their month, a day always
  comes with its year); numbers use the axis's label format and display
  unit, one digit finer, like end labels; a filled bar reads its share
  ("25%"), not the raw value. Applies to bars, columns, points, text,
  pointranges, segments, histogram bins and boxplots.
- Accessible names read a whole number without padding (a count of 10 is
  "10", also on an axis that steps by 2.5) and histogram bin edges
  unrounded ("7,5–12,5" under ticks of 10, 20, 30).
- Fields in the **Tooltips** well show up in the Power BI tooltip. Until
  now they never did: each one now adds a row after the mapped fields,
  named by its field ("Don't summarize" columns first, then measures). A
  field that already has a row is listed once.
- A measure in the **Tooltips** well no longer changes the chart. A
  category in X plus a Tooltips measure showed the error
  `"Sum of …" is missing from the data` instead of counted bars, and a
  numeric column in X lost its histogram the same way. With a field in
  Color as well, each row is still counted once, in its own colour.
  Counted bars and histogram bins list no Tooltips field in their
  tooltip, since each stands for many rows. A visual with nothing but
  Tooltips fields shows the landing page instead of that error.
- Histograms and density curves work in facets. Every stat now runs per
  facet panel, like ggplot2: before, binning and density ran over all rows
  at once, lost the facet field and collapsed the chart into one panel
  labelled "undefined". Histogram bins are shared across panels (ggplot2's
  default fixed scales), or per panel when the binned axis is free.
- A horizontal histogram with only Y mapped (`orientation: 'y'`) draws its
  bars: the bins run up the y axis and the count goes to x. Before, it drew
  nothing.
- Stacked charts line up. Visuals stacked on a page with the same left
  edge, width and dates — a line, a monthly bar strip, a row of year
  labels — can now put every date on the same pixel. Two new axis options:
  - **Show labels** (`showLabels`, X and Y axis): off is ggplot2's
    `theme(axis.text.y = element_blank())` — no tick labels and no room for
    them; the ticks stay. A label colour matching the background still
    reserved room by the width of the label text.
  - **Expand** (`expand`, X axis): ggplot2's `expand`. `Half a step` adds
    half the smallest gap between x values on each side
    (`expansion(add = resolution(x) / 2)`), `None` runs the data to the
    panel edges (`expansion(0)`). Both replace the room each chart used to
    add for its own marks (points, line caps, text, half a bar), so the
    mapping depends only on the data and the width. `Auto` (default) keeps
    today's behaviour.
  The R code view writes `labels = NULL` and `expand = c(0, 0)`; see
  *Stacking Charts on One Page* in the guide.

## 2026-12-02 - v0.8.2

- New switch **Theme › Tooltips** (on by default). Off, pointing at or
  tapping a mark no longer opens the Power BI tooltip; clicks and taps
  still select. On a phone every tap on a bar opened a tooltip with the
  raw field values (a long date, `y1 null`), which nobody needs on a chart
  that is tapped to filter.

## 2026-12-02 - v0.8.1

- Counted bars (a category in X, no measure) now count per X value, colour
  and facet panel, like ggplot2's `geom_bar()`. Before, a field in
  **Color** left the bars whole and the legend read "undefined". A field
  in **Facet** drew a single panel with an "undefined" strip. Now each bar
  stacks one segment per colour, and each panel counts only its own rows.
  **Detail** still only tells rows apart: it does not split the bars.
- A click on a counted bar, a legend entry or an X label now selects every
  row the bar counts, as the Cross-Filtering table in the guide says. In
  Power BI it used to select nothing.
- The notice "rows may be aggregated" now appears in Power BI when it
  should. Before, it missed the case it was made for. Power BI sends each
  combination of the bound fields once, so a column bound on its own
  always looked unique, and a histogram of that column alone showed no
  notice. Counted bars never showed it at all. A unique field in Detail
  did not silence it, and a measure that happened to differ in every row
  did. Now only a column outside X, Y, Color and Facet can identify rows,
  such as Detail or a Label column, and counted bars are checked too.
  Charts with a unique Detail field, like those in the demo report, look
  the same as before.
- A numeric column with few values alone in X, such as mtcars `cyl`,
  draws counted bars, like ggplot2's `geom_bar()`. Before, Auto showed
  three points: it chose the layer type from the counts and read a
  numeric X against a numeric count as a scatter. Bars sit on a
  continuous axis at 4, 6 and 8. An explicit Point or Line layer still
  draws the counts that way.

## 2026-12-02 - v0.8.0

- A selection shows only through transparency or colour. Selected marks
  keep their own look; unselected marks fade (default) or, with the new
  **Selection** card's *Style: Grey*, turn grey. The orange outline on
  selected marks is gone, and clearing a selection gives every mark back
  its own outline and transparency — before, one click wiped bar and point
  outlines, and marks with their own transparency jumped to full opacity
  when selected. A mouse click no longer draws the keyboard focus ring
  (a blue box) around the clicked mark either, also not in Power BI
  Desktop; it shows for keyboard focus only. New ggpbir object `selection` (`style`, `alpha`).
- Library API: `.selection()` takes `style` (`'fade' | 'grey'`) and
  `alpha`; `selectedStyle` and `unselectedStyle` are gone.
- Click any mark, not just points and bars: a line, an area band, a
  density curve or a smooth band selects its series (inside its facet
  panel), a box or a violin its category, a histogram bin exactly the
  rows it counted. Lines and curves carry an invisible 24 px hit path, so
  a thin line can be tapped on a phone.
- Counted and summed bars select every row they add up — they used to
  send only their first row to the report. Legend entries on a histogram
  reach the report (they selected computed bins, which carry no selection
  id), and legend entries and axis labels on counted bars select every
  counted row, not each bar's first. Right-click on a mark that stands for
  several rows (a counted bar, a bin, a line, a box) opens the visual's
  menu, not its first row's.
- With a field in Color, each selection names the category **and** the
  colour series (`withSeries`), as Power BI's own visuals do: a click on
  one colour's line or point no longer selects every colour at the same
  categories.
- Points keep their clicks and tooltips under lines, trend bands and
  boxes: the click targets of series marks sit below every layer.
- On dashboards, where Power BI disallows interaction, clicks do nothing.

The stock-app chart in one visual: an LTM line with its year-end values,
years centred over their months, and a month strip whose tapped year
turns blue — with nothing else appearing on a tap.

- **No tap flash on phones.** Mobile webviews (Power BI Mobile) no longer
  flash a grey box over a tapped mark, line or label.
- **Years over their months** — X Axis → **Date label position** →
  *Centred on the period* (`dateLabelPosition: 'period'`): each year's
  label sits in the middle of its months, a partial first year gets its
  own label, ticks stay on the year boundaries. Tapping a year selects all
  of its rows; tapping again clears.
- **Selection by colour** — Layer → **Selected bar color**
  (`selectedFill`): selected bars take the colour, the others keep their
  own look at full strength instead of fading or turning grey; clearing
  the selection gives every bar its own colour back.
- **Year-end values** — Layer → Line → **Mark at** → *Each year end*
  (`endMarksAt: 'yearEnds'`, or `'both'`): end point and end label at the
  last point of every completed year, centred above the dot; the values
  of a line share one precision.
- **Decimal places** — X / Y Axis → **Decimal places**
  (`labelDecimals`): a fixed number of decimals on every label, `7.0M`
  instead of `7M` (Power BI's value decimal places,
  `label_number(accuracy = 0.1)`); end labels follow.

## 2026-11-09 - v0.7.0

- `compact` labels and display units name their unit with ggplot2's
  letters K, M, B, T (`scales::cut_short_scale()`) by default, whatever the
  report language — "7,6M" on a German phone instead of "7,6 Mio.". New
  axis option **Unit suffix** (`unitSuffix`): `short` (default),
  `shortSpace` ("7,6 M", like a Power BI format string `#,0,,.0 M`) or
  `locale` (the language's own word, the 0.6.0 behaviour). Decimal and
  group marks still follow the locale.
- End labels show the last value one digit finer than the axis: "7.6M" on
  a whole-million axis instead of "8M", "96.5%" instead of "97%".
- End labels keep off the lines: each takes the first spot around its
  point that no line and no other label runs through — beside a steep drop,
  below a crossing line — and slides left along its line when the end is
  crowded.

## 2026-11-08 - v0.6.0

### Layers, facets and colours

- Each layer now draws the rows where its own value is present, like
  ggplot2. A bar layer on its own measure no longer mistook the blank rows
  of another panel for duplicates and summed the global Y instead: line,
  bars and dashed reference each draw in their own facet panel. Summing
  and counting stats run per facet panel and keep it.
- Facet panels and scales come from every layer: a panel's Y scale trains
  on all of its layers (bars put zero in), and a measure that is BLANK in
  some rows no longer drags an axis down to 0.
- Facets lay out like ggplot2: the x axis under the bottom panel of each
  column, the y axis left of the first column unless a scale is free;
  strips, axis room and panel gaps follow `baseSize` instead of fixed
  pixels, so 3× layouts stay legible.
- New facet option **Row heights** (`heights`, e.g. `4,1`): relative panel
  row heights like patchwork's `heights` — a flat bar panel under a tall
  line panel. The R code view writes `ggh4x::force_panelsizes(rows = …)`.
- Layer, theme and every other colour is applied whatever shape it reaches
  the visual in: resolved, as an unresolved PBIR expression or as a bare
  literal.
- Corrected the ggpbir colour encoding: a hex colour in `visual.json` is
  `{ "solid": { "color": { "expr": { "Literal": { "Value": "'#hex'" } } } } }`.
  The plain `{ "solid": { "color": "#hex" } }` is the theme-file form and
  is dropped by the Power BI service; the schema now rejects it, and the
  reference examples are validated against the schema.
- `compact` labels take their decimals from the breaks like
  `scales::label_number(scale_cut = cut_short_scale())`: one unit per
  value, the same decimals within a unit — `7.0M` next to `7.5M`, and
  `1.29M … 1.33M` instead of five times `1.3M`.
- The Format Pane font size (`baseSize`) goes up to 72 for pages laid out
  at 3× device pixels.

### The Power BI look

- ggpbi reproduces native Power BI charts exactly, each piece with its
  ggplot2 name: the y axis on the right (`position = "right"`), fixed
  display units for the labels (`labelUnit`: `0M`, `500M`, `1,500M` —
  `label_number(scale = 1e-6, suffix = "M")`), tick label colours, fixed
  date spacing (`dateBreaks: "6 months"`, ggplot2 `date_breaks`).
- Theme switches for vertical and horizontal grid lines, minor grid lines
  and tick marks, and a font family (`base_family`) that defaults to
  Power BI's Segoe UI, so a ggpbi chart reads like the report around it.
- Facets without strip labels (`strips`) and with axes per panel row
  (`rowAxes`, e.g. `xy,none`): the month labels between a line panel and
  a flat column panel without scale — the two-part chart of a stock app.
  A right-hand axis works in facets too.
- An area layer with a size draws its upper edge as a line (ggplot2
  `geom_area(colour =, linewidth =)`), alpha thinning only the fill: a
  shaded LTM line is one layer.
- A blank axis title (a single space) removes the title and its room,
  like `labs(x = NULL)`; a facet whose last row shows no x axis leaves no
  room for one under the chart.
- Dash patterns grow with the line width, so a thick dashed line in a 3×
  layout stays dashed.
- New gallery sample "The Power BI look"; guide section of the same name.
- Direct labels, which native Power BI charts cannot draw: a dot and the
  last value at the end of a line or area (`endPoint`, `endLabel`, "7.5M"
  as the y axis prints it, or a template such as "Prior year" on a dashed
  reference line), and the last bar in its own colour (`lastFill` — the
  reporting month among the monthly columns).

## 2026-08-09 - v0.5.0

- Turned the code view into a real editor (CodeMirror): edit the generated
  code and the chart follows. Optional vim mode with the full emulation
  (normal/insert/visual, registers, search); in vim, edits apply themselves
  after two quiet seconds.
- Edits write back into the Format Pane — editor and pane are two doors into
  the same room. Deleted lines revert their properties to the pane defaults;
  applied edits are durable, closing the panel never resets the chart.
- The editor speaks three languages, switchable in the status bar: the ggpbi
  fluent chain, ggplot2 (R), and ggpbir (the report JSON, objects editable,
  wells read-only). Switching languages re-renders the same state.
- The "Edit" entry in the visual's own menu (advanced edit mode) opens a
  Deneb-style split view: editor left, chart right.
- Autocomplete for methods, geoms, aesthetics, options, theme keys and the
  bound well fields; DAX-editor look with line numbers and active-line
  highlight; type zoom via Ctrl+wheel, Ctrl+plus/minus/0 and the A− / A+
  status-bar items.
- Host-owned values (color palette, high contrast, locale) appear greyed in
  the code and stay the host's — edits to them are ignored.
- Sized bars on a continuous axis by resolution, like ggplot2.
- The debug view code can be edited and re-rendered in the browser demo.

## 2026-08-07 - v0.4.0

- Added the ggpbi brand logo and replaced the placeholder visual icon, so the
  Visualizations pane in Power BI now shows the real mark. Also added the
  store thumbnail and the repository social preview image.
- Added a private release workflow that packages the PBIP demo as a ZIP and
  uploads it to the matching public GitHub Release without publishing the
  report source tree.
- Documented the PBIP demo download and the required cross-repository release
  token setup.
- Made ggpbir an editing contract for tooling, with a generated JSON Schema,
  reference documentation, and validation coverage.
- Added feature-oriented public publishing and no-release try builds, with
  documented versioning rules for Power BI visual changes.
- Tied the release version across `package.json`, `pbiviz.json`,
  `package-lock.json` and this file to a single number, and made the release
  workflow refuse a tag that disagrees with the tree.

## 2026-08-07 - v0.3.1

- Corrected the release metadata so the npm package, Power BI visual, GitHub tag, and `.pbiviz` download all report version `0.3.1`.
- Rebuilt and republished the release after an earlier tag-only attempt produced a `v0.3.1` GitHub Release containing the `0.3.0` visual metadata.

## 2026-08-06 - v0.3.0

- Prepared the public/private repository split and publishing workflow.
- Added MIT license text, publishing documentation, public allowlist checks, and third-party notices generation.
- Updated public-facing README/research documentation for the split.
- Bumped the package and Power BI visual metadata to `0.3.0`.

## 2026-08-05 - v0.2.57

- Fixed the Power BI Size well so raw columns can be bound again.
- Updated generated ggpbi code/debug output and documentation for raw Size mappings.
- Expanded capabilities and codegen coverage for Size well column bindings.
- Regenerated demo bundle and embedded PBIP visual artifacts for the current build.
- Bumped the package and Power BI visual metadata to `0.2.57`.

## 2026-08-05 - v0.2.56

- Added a Power BI debug overlay that shows the generated ggpbi fluent code for the current visual.
- Changed size aesthetics to scale bubble area instead of radius, matching ggplot2-style perception.
- Cleaned up the roadmap after shipped backlog items moved out of the candidate list.
- Regenerated gallery SVGs, demo bundle, and embedded PBIP visual artifacts for the current build.
- Bumped the package and Power BI visual metadata to `0.2.56`.

## 2026-08-05 - v0.2.55

- Added release-blocker fixes for data honesty, row identity, context menu support, axis formatting, and locale-aware labels.
- Added explicit empty/truncated-data handling and clearer user-facing guidance for undersized or non-finite data.
- Expanded tests for context menus, row identity, data truncation, empty data, locale formatting, and friendly errors.
- Regenerated demo bundle and embedded PBIP visual artifacts for the current build.
- Bumped the package and Power BI visual metadata to `0.2.55`.

## 2026-08-05 - v0.2.54

- Added Format Pane coverage for violin trim and the moving-average smoothing method.
- Updated the roadmap from the latest backlog review.
- Expanded capabilities and formatting tests for the newly exposed options.
- Regenerated and embedded the current Power BI visual package.
- Bumped the package and Power BI visual metadata to `0.2.54`.

## 2026-08-05 - v0.2.53

- Updated PBIP demo histogram pages so row counts use a Detail binding instead of distinct axis values.
- Documented the demo histogram row-count setup.
- Regenerated and embedded the current Power BI visual package.
- Bumped the package and Power BI visual metadata to `0.2.53`.

## 2026-08-05 - v0.2.52

- Fixed Power BI facets to use wrapped facet layout instead of forcing a single row.
- Reworked the PBIP demo report for a 1800x750 canvas with grouped gallery pages, dataset dashboard pages, and slicers.
- Updated PBIP demo generation, tests, guide/reference docs, and demo report notes for the grouped report structure.
- Regenerated and embedded the current Power BI visual package.
- Bumped the package and Power BI visual metadata to `0.2.52`.

## 2026-08-05 - v0.2.51

- Fixed stat output with layer-local aesthetic mappings so computed summaries bind to the correct layer fields.
- Added chart descriptions that explain computed stats, inferred geoms, and visual mappings.
- Exposed computed chart descriptions through the Power BI visual and formatting model.
- Updated documentation and tests for the new describe workflow.
- Regenerated demo bundle and embedded PBIP visual artifacts for the current build.
- Bumped the package and Power BI visual metadata to `0.2.51`.

## 2026-08-05 - v0.2.50

- Fixed stacked and dodged bars over row-level data by using group-ordered stacking and `stat_sum` aggregation.
- Updated the guide and reference docs for row-level bar chart workflows.
- Regenerated demo bundle and PBIP demo artifacts for the current visual build.
- Bumped the package and Power BI visual metadata to `0.2.50`.

## 2026-08-04 - v0.2.49

- Exposed density, violin, and reference-line geoms in the Power BI Format Pane.
- Completed the PBIP demo model with DAX measures, long-format economics data, decade fields, and the dark theme preset.
- Added the remaining expressible gallery pages to the PBIP demo report.
- Expanded PBIP/demo tests and documentation for the completed demo model.
- Bumped the package and Power BI visual metadata to `0.2.49`.

## 2026-08-04 - v0.2.48

- Fixed demo-page rendering issues found in Power BI Desktop review.
- Made the default Size setting behave as an auto-default so lines, labels, and pointranges keep their geom defaults unless explicitly overridden.
- Fixed bubble sizing when numeric size fields arrive as categorical Power BI columns.
- Added stacked-bar axis headroom and generated sum aggregations for stacked/dodged PBIP gallery pages.
- Bumped the package and Power BI visual metadata to `0.2.48`.

## 2026-08-04 - v0.2.47

- Embedded the packaged ggpbi visual directly into the PBIP demo report.
- Aligned PBIP report and semantic model files with the current Power BI Desktop save format.
- Added showcase pages and generated report pages for all expressible gallery samples.
- Documented the PBIP first-open refresh workflow and added regeneration checks for gallery/report drift.
- Bumped the package and Power BI visual metadata to `0.2.47`.

## 2026-08-03 - v0.2.46

- Added `geom_segment` for drawing row-wise lines between start and end coordinates.
- Added `geom_pointrange` for midpoint-and-range visuals with horizontal or vertical ranges.
- Improved `geom_col` orientation inference so numeric X plus discrete Y renders horizontal value bars.
- Added Power BI bindings, gallery samples, guide/reference updates, and tests for segment and pointrange workflows.
- Bumped the package and Power BI visual metadata to `0.2.46`.

## 2026-08-03 - v0.2.45

- Fixed same-field bindings when a raw Y or Detail field is also used for Color, Facet, or Label.
- Fixed solo X-measure rendering so a lone measure on X renders against a synthesized `All` group.
- Updated the guide and tests for shared-field and solo-measure Power BI workflows.
- Bumped the package and Power BI visual metadata to `0.2.45`.

## 2026-08-03 - v0.2.44

- Added dumbbell chart support using per-layer filters.
- Added label templates and cross-layer repel behavior for coordinated label placement.
- Added Power BI formatting, gallery, guide, and tests for dumbbell workflows.
- Bumped the package and Power BI visual metadata to `0.2.44`.

## 2026-08-03 - v0.2.43

- Improved highlight and label workflows with direct labeling and per-layer control.
- Added shared-field safety for highlight and label combinations.
- Added Power BI formatting, PBIR, gallery, guide, and test coverage for highlight labels.
- Bumped the package and Power BI visual metadata to `0.2.43`.

## 2026-08-03 - v0.2.42

- Added a roadmap document for candidate features and implementation context.
- Linked the roadmap from the README documentation row.
- Bumped the package and Power BI visual metadata to `0.2.42`.

## 2026-08-03 - v0.2.41

- Added `gghighlight`-style data-driven highlighting.
- Updated Power BI formatting and PBIR support for highlight settings.
- Made repel overflow hide labels that cannot find room, matching ggrepel behavior.
- Added gallery, documentation, and tests for highlighting and repel overflow.
- Bumped the package and Power BI visual metadata to `0.2.41`.

## 2026-08-03 - v0.2.40

- Added `repel` mode for `geom_text`, with deterministic ggrepel-style label placement.
- Added connector segments for displaced labels and a Power BI Format Pane toggle for repel labels.
- Added gallery and documentation coverage for text label repel behavior.
- Bumped the package and Power BI visual metadata to `0.2.40`.

## 2026-08-03 - v0.2.39

- Reverted the Power BI visual drag pass-through behavior after Desktop feedback.
- Fixed continuous-axis clipping by reserving padding around first and last ticks.
- Polished PBIP demo report visuals and setup notes.
- Bumped the package and Power BI visual metadata to `0.2.39`.

## 2026-08-03 - v0.2.38

- Added `check_overlap` support and inward justification for `geom_text`.
- Fixed the PBIP demo report schema metadata required by Power BI Desktop.
- Bumped the package and Power BI visual metadata to `0.2.38`.

## 2026-08-03 - v0.2.37

- Added a PBIP demo report with inlined gallery datasets.
- Added PBIP demo data generation and validation coverage.
- Bumped the package and Power BI visual metadata to `0.2.37`.

## 2026-08-02 - v0.2.36

- Improved auto chart fallback so every field-well combination renders a sensible chart.
- Made the Power BI visual draggable by its body instead of only by the edge.
- Replaced raw errors with action-oriented guidance pages.
- Showed resolved auto geoms in the Format Pane and collapsed inactive cards.
- Fixed Power BI selection toggle desync and made legend entries plus categorical axis labels clickable for group selection.
- Bumped the package and Power BI visual metadata to `0.2.36`.

## 2026-08-02 - v0.2.35

- Added `geom_density` with Gaussian kernel density estimation.
- Added `geom_violin` with y-density width scaling.
- Added `facet_wrap` for wrapping one facet variable into a grid.
- Updated the gallery and guide for density, violin, and facet-wrap examples.
- Bumped the package and Power BI visual metadata to `0.2.35`.

## 2026-08-02 - v0.2.34

- Added a ggplot2 sample gallery and gallery build script, including generated SVG examples and documentation.
- Fixed category-scale overrides that could produce `NaN`, improved time-axis labels, and preserved facet ordering.
- Added reference-line geoms: `geom_hline`, `geom_vline`, and `geom_abline`.
- Bumped the package and Power BI visual metadata to `0.2.34`.

## 2026-08-02 - v0.2.33

- Fixed inverted notch clamping in boxplot geometry.
- Hardened `NA`/missing-value handling across stacks and geoms.
- Fixed Power BI selection sync for shift-click multi-select, re-rendered highlights, bookmark/external selection updates, and background-click selection clearing.
- Bumped the package and Power BI visual metadata to `0.2.33`.

## 2026-08-01 - v0.2.32

- Fixed long y-axis category labels being clipped at the left edge: the left margin now grows dynamically to fit the widest tick label (capped at 40% of chart width), and the y-axis title moves with it.
- Added a tick label format for continuous axes (`labels: 'percent'` in the API, **Label format** dropdown on the X/Y Axis Format Pane cards) — fractions render as `5%`, `12.5%`, like ggplot2's `scales::percent`.
- Custom formatter functions are supported via the TypeScript API (`labels: (v) => ...`).
- Bumped the package and Power BI visual metadata to `0.2.32`.

## 2026-08-01 - v0.2.31

- Added a Power BI **Label** field well for text layers; blank labels are skipped for selective annotation.
- Centered line and text layers on categorical Y bands so overlays align with horizontal strip plots.
- Grouped horizontal strip-plot line layers by Y category to avoid cross-branch zigzags.
- Documented the Layer 1 point / Layer 2 line / Layer 3 text workflow.
- Bumped the package and Power BI visual metadata to `0.2.31`.

## 2026-08-01 - v0.2.30

- Added a Power BI **Detail** field well to define row/item identity for strip plots.
- Mapped X-axis measures correctly so visuals can use `X = measure`, `Y = category`.
- Centered and jittered points correctly on categorical Y bands for horizontal strip plots.
- Documented the Power BI strip plot setup (`X = measure`, `Y = category`, `Detail = item ID`).
- Bumped the package and Power BI visual metadata to `0.2.30`.

## 2026-08-01 - v0.2.29

- Refreshed the demo website to better match the ggpbi project: clearer product framing, workbench-style layout, and direct latest `.pbiviz` download.
- Bumped the package and Power BI visual metadata to `0.2.29`.

## 2026-06-07

- Fixed Power BI visuals rendering no marks when Y contains a single aggregated measure
- Kept Power BI-hosted visuals out of the tab order so Delete removes the selected visual
- Organized boxplot Format Pane controls into Style, Outliers, and advanced Statistics groups
- Added histogram empty-bin handling with `drop = none`, `all`, or `extremes`
- Exposed histogram bin-center alignment through the Power BI Format Pane and PBIR
- Added histogram Y-axis selection for count, density, normalized count, and normalized density
- Made histogram center and boundary controls mutually exclusive in the Format Pane
- Exposed histogram bin border color through the Power BI Format Pane and PBIR
- Exposed histogram bin border width through the Power BI Format Pane and PBIR
- Exposed histogram bin border line type through the Power BI Format Pane and PBIR
- Exposed histogram transparency through the Power BI Format Pane and PBIR

## 2026-03-04 - v0.2.2

- Axis styling tweaks (ggplot2-like) and follow-up fixes after role redesign


## 2026-03-04 - v0.2.1

- Improved ggplot2 axis break handling (new breaks utility + tests)


## 2026-03-04 - v0.2.0

- Added `geom_col` (stat_identity) and updated auto-geom selection for categorical x + numeric y
- Translated documentation to English
- BREAKING (early): redesigned Power BI data roles to match ggplot2 aesthetics (x, y, color, size, tooltip, facet)


## 2026-03-02 - Power BI theme palettes

- Added Power BI theme JSONs for ggplot-like discrete palettes (no code changes)
  - `powerbi-themes/ggpbi-ggplot2-hue.json`
  - `powerbi-themes/ggpbi-okabe-ito.json`
  - Docs: `powerbi-themes/README.md`

## 2026-03-02 02:00 - Night auto-run

- Implemented `geom_boxplot` rendering (Tukey boxplot: q1–q3 box, median line, whiskers, outliers)
  - New renderer: `src/geoms/boxplot.ts`
  - Wired into `src/render.ts` (no longer falls back to points)

## 2026-02-27 11:26 - Heartbeat

- Faceting: initial rendering support in `renderWithState()`
  - `facet.row` / `facet.col` grid layout (small multiples)
  - Optional `freeX` / `freeY` per-panel domains (default: shared)
  - Strip labels for row/col facets
  - Interactivity (tooltip/selection/drilldown) wired across facets

## 2026-02-27 10:56 - Heartbeat

- Faceting groundwork: added `FacetConfig` + `facet` field to `PlotSpec`
- Fluent API: `.facet({ row: '...', col: '...' })` (type-only for now; rendering TBD)

## 2026-02-26 19:26 - Heartbeat

- Drill-down: add `drilldown.onDrill(datum)` (double-click) wiring in render pipeline
- Fluent API: `.drilldown({ onDrill: ... })`

## 2026-02-26 21:56 - Heartbeat

- Render pipeline: use shared `attachTooltip(...)` helper (less duplicated event code)

## 2026-02-26 17:56 - Heartbeat

- Render pipeline: ensure container `position: relative` so tooltips work reliably
- Tooltip positioning now uses pointer relative to container (instead of document body)
- Points/Bars geoms now return their element selections (enables easier interactivity wiring)

## 2026-02-26 07:56 - Heartbeat

- Selection: `clear()` / `select()` now also update element styles (not just callbacks)
- Selection: click on background clears current selection

## 2026-02-26 03:06 - Heartbeat (Early Morning)

**Milestone:** Selection/filtering system implemented ✅

- Created selection module (`selection.ts`)
  - `Selection` class: manages click-to-select interactions
  - Single-select mode (click toggles selection)
  - Multi-select mode (shift+click for multiple items)
  - Visual feedback: selected items get stroke highlight, unselected fade
  - `attach()` method for D3 selections
  - `onSelectionChange` callback for integration (e.g., Power BI filtering)
  - Programmatic API: `select()`, `clear()`, `getSelected()`, `isSelected()`
- Added `SelectionConfig` type to visual spec
  - `enabled`, `mode`, `onSelectionChange`, `selectedStyle`, `unselectedStyle`
  - Integrated into `PlotSpec`
- Updated render pipeline:
  - Creates Selection instance if enabled (default: true)
  - Attaches click handlers to interactive geoms (point, bar)
  - Manages visual state updates on selection change
- Fluent API: `.selection({ mode: 'multi', onSelectionChange: (d) => ... })`
- Exports: `Selection`, `SelectionConfig`
- Fixed powerbi.ts type errors (Data → DataPoint)

**Phase 3 (Interactivity) - Selection complete! ✅**

**Next:** Drill-down support (Phase 3 final), then Phase 4 (Faceting)

## 2026-02-26 02:58 - Heartbeat (Late Night Continued)

**Milestone:** Tooltip system implemented (Phase 3 started) 🎯

- Created tooltip module (`tooltip.ts`)
  - `Tooltip` class: creates/manages tooltip DOM element
  - `show()`, `hide()` methods for mouse interaction
  - Default formatter: shows all aesthetic-mapped fields
  - Custom formatter support via TooltipConfig
  - Positioned tooltips with cursor offset
- Added `TooltipConfig` type to visual spec
  - `enabled`, `fields`, `format` options
  - Integrated into `PlotSpec`
- Updated render pipeline:
  - Creates Tooltip instance if enabled (default: true)
  - Attaches mouseover/mousemove/mouseout handlers to interactive geoms
  - Uses `BoundPoint.datum` to access original data
- Fluent API: `.tooltip({ fields: ['x', 'y'], format: (d) => ... })`
- Exports: `Tooltip`, `TooltipConfig`

**Phase 3 (Interactivity) started!**

**Next:** Selection/filtering, drill-down

## 2026-02-26 02:37 - Heartbeat (Late Night)

**Milestone:** Power BI DataView integration ✅

- Created Power BI integration module (`powerbi.ts`)
  - `fromDataView()` - Converts Power BI DataView (categorical) to ggpbi Data format
  - `getFields()` - Extracts available field names for debugging/auto-mapping
  - Type definitions for Power BI DataView subset
  - Field mapping support (rename columns during conversion)
  - Display name vs. query name options
- Exported from main index: `fromDataView`, `getFields`, `DataView`, `ConversionOptions`
- Created integration example/guide (`examples/powerbi-integration.md`)
  - Setup instructions for Power BI custom visuals
  - Field mapping patterns
  - Multiple value columns handling
  - Troubleshooting tips
- README roadmap updated: **Phase 1 - Power BI DataView integration ✅**

**Phase 1 Complete!** Foundation is solid.

**Next:** Phase 3 (Interactivity) - tooltips, selection, drill-down

## 2026-02-26 02:05 - Heartbeat (Early Morning)

**Milestone:** Text geom complete — Phase 2 DONE! ✅

- Text geometry renderer (`geoms/text.ts`)
  - `renderText()` - Places text labels at (x, y) positions
  - Supports: label aesthetic, color/size mapping, rotation, text-anchor, font family
  - Defaults to y value if no label mapped
- Added `label` aesthetic to AesMapping + BoundPoint
- Wired into render pipeline
- Demo updated with text label example (5 labeled points with color grouping)
- README roadmap updated: **Phase 2 (Essential Geoms) ✅ COMPLETE**

**Phase 2 Complete:** Point, Line, Bar, Area, Text all implemented!

**Next:** Phase 3 (Interactivity) - tooltips, selection, drill-down

## 2026-02-25 - Day 1

**Milestone:** Project inception + Scale utilities

- Created repo structure (TypeScript + D3)
- Defined core types (`DataPoint`, `AesMapping`, `ScaleConfig`, `GeomConfig`, `PlotSpec`)
- Set up build tooling (tsconfig, package.json)
- Wrote project vision in README
- ✅ Implemented scale utilities:
  - `createScale()` - Creates D3 scales (linear, log, sqrt, time, ordinal)
  - `inferScaleType()` - Auto-detect scale type from data
  - Support for all planned scale types

**Next:** Build first geometry renderer (point geom)

## 2026-02-25 17:05 - Heartbeat #1

**Milestone:** First renderable visual!

- Data binding layer (`bind-data.ts`) - maps data columns to aesthetics
- Point geometry renderer (`geoms/point.ts`) - draws scatter dots via D3
- Full render pipeline (`render.ts`) - scales + axes + geom layers
- Fluent API (`index.ts`) - `ggpbi().data(...).aes(...).geom('point').renderTo(el)`
- Entry point with all exports

**Next:** Line + Bar geoms, then Power BI SDK integration

## 2026-02-25 18:05 - Heartbeat #2

**Milestone:** All core geoms + Research done

- Line geom renderer (with color grouping + auto-sort by x)
- Bar geom renderer (with dynamic bar width)
- Area geom renderer (filled area with grouping)
- All geoms wired into render pipeline
- **Research complete:** Found key projects:
  - **Deneb** (deneb-viz/deneb) - Vega/Vega-Lite wrapper for PBI → study their PBI integration
  - **G2** (antvis/G2) - Similar fluent API grammar → API design inspiration
  - **Vega-Lite** - Academic grammar → spec concepts
  - **pbiviz tools** (microsoft) - Official PBI packaging
- Research saved in RESEARCH.md

**Phase 2 (Essential Geoms) COMPLETE ✅**

**Next:** Power BI SDK integration (study Deneb's approach)

## 2026-02-25 - Heartbeat #2 (16:05)

- ✅ Point Geometry Renderer (`geoms/point.ts`)
  - `renderPoints()` - Renders scatter plot circles via D3
  - Supports: x/y position, color mapping, size mapping, alpha
  - Static color override via GeomConfig
- ✅ Module index files (geoms/index.ts, src/index.ts)

**Next:** Line geom + Bar geom

## 2026-02-25 - Day 1 (afternoon)

- ✅ Point geometry: `resolvePoints()` maps data → drawable coordinates, `renderPoints()` renders SVG circles
- Added barrel exports (index.ts, geoms/index.ts)

**Next:** Build `ggpbi()` builder API (fluent chain: data → aes → geom → render)

## 2026-02-25 - Day 1 (afternoon)

- ✅ `bindData()` - Resolves aesthetic mappings to uniform BoundPoint structure
- ✅ `renderPoints()` - First geometry renderer (scatter plot circles via D3)
  - Supports: x/y position, color (static + mapped), size (static + mapped), alpha
- ✅ `index.ts` - Public API barrel export

**Next:** Axis rendering + full `render()` pipeline that ties it all together

## 2026-02-25 - Day 1 (Heartbeat #2)

- ✅ Point geometry renderer (`src/geoms/point.ts`)
  - SVG circle rendering with D3
  - Supports aesthetic mappings: x, y, color, size, alpha
  - Area-proportional sizing for size aesthetic
  - Static color override via config
  - Configurable radius, opacity, stroke
- Added barrel exports (`src/geoms/index.ts`, `src/index.ts`)

**Next:** Line geometry + basic axis rendering

## 2026-02-25 - Day 1 (Heartbeat 2)

- ✅ Point geometry renderer (`src/geoms/point.ts`)
  - `renderPoints()` with margin system, auto-scaling
  - `RenderTarget` interface for SVG/Canvas abstraction
  - Supports size, color, alpha aesthetics
- ✅ Public API barrel (`src/index.ts`)

**Next:** SVG RenderTarget implementation + first visual output

- 2026-02-26: Added SelectionConfig.key() to support stable selection identity across renders.
