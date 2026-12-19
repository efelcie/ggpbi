# ggpbi Guide

> Grammar of Graphics for Power BI — ggplot2 logic in TypeScript/D3.

Coming from ggplot2? The **[Sample Gallery](gallery.md)** shows classic
ggplot2 examples side by side with their ggpbi equivalents — every image is
generated from the code next to it.

---

## Quick Start

### Installation

```bash
git clone <repo-url>
cd ggpbi
npm install
```

### Start the Demo

```bash
npm run demo:build
npx serve demo -p 3333
# → http://localhost:3333
```

The demo shows an interactive playground with all features:
choose a dataset, add geoms, adjust scales/styles —
everything live. Bottom-right you'll see the generated code as
TypeScript API **and** as ggplot2 R code.

### First Chart in Your Own Code

```html
<div id="chart"></div>
<script type="module">
import { ggpbi } from './ggpbi.esm.js';

ggpbi()
  .data([
    { month: 'Jan', revenue: 120 },
    { month: 'Feb', revenue: 180 },
    { month: 'Mar', revenue: 150 },
  ])
  .aes({ x: 'month', y: 'revenue' })
  .geom('bar')
  .renderTo(document.getElementById('chart'));
</script>
```

That's it. No config, no setup — data in, chart out.

---

## API Reference

### `ggpbi()` — Builder

The fluent API builds a chart step by step:

```typescript
ggpbi()
  .data(data)             // array of objects
  .aes({ ... })           // columns → visual properties
  .geom('point')          // add a geometry layer
  .geom('line')           // as many layers as you want
  .scale({ x: 'log' })   // scale overrides
  .labels('X', 'Y')       // axis titles
  .legend(true)            // legend on/off
  .size(800, 400)          // width × height in pixels
  .theme({ ... })          // styling
  .renderTo(container)     // render to DOM → returns SVGSVGElement
```

Every method returns `this` — everything is chainable.

### `.data(data)`

An array of objects. Each object = one row.

```typescript
.data([
  { date: '2024-01', revenue: 100, region: 'North' },
  { date: '2024-02', revenue: 200, region: 'South' },
])
```

### `.aes({ x, y, color?, fill?, pattern?, size?, alpha?, label? })`

Maps columns to visual properties:

| Aesthetic | Description | Required? |
|-----------|------------|-----------|
| `x` | X axis | Yes |
| `y` | Y axis | Yes |
| `color` | Color (groups automatically) | No |
| `fill` | Bar fill by level, with its own legend; Color then draws the bar outline. See [Manual Colour Scales](#manual-colour-scales-scale_fill_manual) | No |
| `pattern` | Bar and crossbar hatching by level (stripes, crosshatch), ggpattern's `aes(pattern =)`. See [Fill Patterns](#fill-patterns-scale_pattern_manual) | No |
| `size` | Point size (area-proportional, radius 2–12px, like ggplot2 `scale_size()`) | No |
| `alpha` | Transparency (0–1) | No |
| `label` | Text label (for `geom('text')`) | No |

```typescript
.aes({ x: 'date', y: 'revenue', color: 'region' })
```

**Error messages:** If `x` or `y` is missing or the field name doesn't exist in the data, you get a clear message:

```
ggpbi: Field "Revenue" not found in data. Available: revenue, date, region
```

### `.geom(type, options?)`

Adds a geometry layer. Multiple geoms = multiple layers stacked on top of each other.

```typescript
.geom('point')                          // points
.geom('line', { color: '#e74c3c' })     // red line
.geom('bar', { alpha: 0.7 })            // bars (auto-detects stat from y mapping)
.geom('bar')                            // bars (counts if no y, values if y mapped)
```

**Without `.geom()`** ggpbi automatically picks the best type — see [Auto-Geom](#auto-geom).

### `.scale({ x?, y?, color?, fill?, pattern? })`

Override the automatically detected scale:

```typescript
.scale({ x: 'time', y: 'log' })
.scale({ fill: { values: { pos: '#8CB400', neg: '#E0301E' } } })   // scale_fill_manual()
.scale({ pattern: { values: { FC: 'stripe' } } })                    // ggpattern scale_pattern_manual()
```

### `.subtitle(text | 'auto' | 'always')`

A line above the panel saying what the plot shows — including
transformations the visual performed on its own, which the marks alone
never reveal:

```typescript
.subtitle('auto')     // → "Sum of len by dose, coloured by supp"
.subtitle('always')   // describes every plot, even a plain scatter
.subtitle('Q3 sales') // explicit text
```

| Mode | Behaviour |
|------|-----------|
| `'auto'` | Speaks up **only** when something is not visible from the marks: an auto-picked geom, [`stat_sum`](#bar--bar-chart), `stat_count`, binning, density |
| `'always'` | Describes every plot |
| any string | Used verbatim |
| omitted | No subtitle (default in the JS API) |

Generated sentences name the value, the grouping axis and the mapped
aesthetics: *"Count of rows by cyl"*, *"Histogram of psavert"*,
*"Boxplot of len by dose"*, *"mpg by wt · with trend line"*.

**Power BI:** Format Pane → *Theme* → **Describe the chart**
(Off / Auto / Always), defaulting to **Auto**. Field names come from the
wells, so the sentence uses the names you see there — not the internal
keys. This matters most for the automatic aggregation: a value column
dropped into Y without summarization renders as a sum, and the subtitle
says so.

### `.title(text)`

The title at the top of the plot (ggplot2 `labs(title =)`), left-aligned
with the panel. Business charts (IBCS UN 2.2) write it in lines: what is
measured in bold, then the unit, then the period and scenarios.

```typescript
.title('**Sales** in mEUR\nAug 2025..Mar 2026')   // two lines, "Sales" bold
.title('Europe\n**Cash** in mUSD\n2025 AC and PY')  // three lines
.title('**Sales** in mEUR\n{Period}')              // second line from a field
```

- **`\n`** starts a new line.
- **`**text**`** is bold — the markdown ggtext's `element_markdown()`
  reads. In R: `labs(title = "**Sales** in mEUR<br>Aug 2025..Mar 2026") +
  theme(plot.title = ggtext::element_markdown())`; a title without `**`
  is plain `labs(title = "…\n…")`.
- **`{Field}`** takes the field's first value, as a layer's
  [legend label](#legend-from-layer-labels) does — a period text from a
  measure. A line whose field is blank is left out.
- **Size and place** come from the theme: `titleSize` (default
  1.2 × `baseSize`) and `titlePosition` — `'panel'` (default) starts at
  the panel, `'plot'` at the plot's left edge, ggplot2
  `plot.title.position`. `themeBusiness()` sets the title as large as the
  value labels and from the plot's edge.

The title sits above everything else, a top legend and the subtitle
included. See it in the gallery:
[Business-chart theme](gallery.md#business-chart-theme-theme_business).

**Power BI:** Format Pane → *Theme* → **Title**, a text box: Enter
starts a new line, `**…**` is bold, `{Field}` reads a field from the
**Tooltips** well — `{Period label}` with a measure such as
`Period label = FORMAT(MIN('Date'[Date]), "mmm yyyy") & ".." & FORMAT(MAX('Date'[Date]), "mmm yyyy")`.
Power BI's own visual title (General → Title) is a separate, plain line
above the visual; switch it off when you use this one.

### `.labels(xLabel?, yLabel?)`

Set axis titles:

```typescript
.labels('Month', 'Revenue (EUR)')
```

### `.legend(show | options)`

Toggle the legend (default: shown, right of the panel), place it, as
ggplot2's `theme(legend.position =, legend.position.inside =,
legend.justification =)` does, and lay out its keys, as
`guides(colour = guide_legend(nrow =, ncol =, byrow =, reverse =))` does:

```typescript
.legend(false)                                            // legend.position = "none"
.legend({ position: 'bottom' })                           // one row of keys below the x title
.legend({ position: 'inside', justification: 'top right' })                       // in the panel's top right corner
.legend({ position: 'inside', positionInside: [0.55, 1], justification: 'top' })  // its top centre on that point
.legend({ position: 'bottom', nrow: 2, reverse: true })   // two rows of keys, last layer first
```

| Option | ggplot2 | Values |
|--------|---------|--------|
| `position` | `legend.position` | `'right'` (default), `'left'`, `'top'`, `'bottom'`, `'inside'` |
| `justification` | `legend.justification` | `'top right'`, `'bottom left'`, `'top'`, `'center'` (default), … or `[x, y]` relative to the legend box |
| `positionInside` | `legend.position.inside` | `[x, y]` relative to the panel, 0–1 from the left and bottom; default: the justification, so the legend sits in that corner |
| `nrow` | `guide_legend(nrow =)` | Rows of keys. Default: one row at the top or bottom; elsewhere as many as `ncol` needs |
| `ncol` | `guide_legend(ncol =)` | Columns of keys. Default: one column right, left or inside; at the top or bottom as many as `nrow` needs |
| `byrow` | `guide_legend(byrow =)` | `true`: fill the grid row by row. Default `false`, as in ggplot2: column by column |
| `reverse` | `guide_legend(reverse =)` | `true`: the keys in reverse order |

An inside legend leaves the panel its full size. It has a background in
the paper colour (`legend.background`), so marks pass behind it. Top
and bottom legends lay their keys out in a row, with the title to the
left; they do not wrap on their own — `nrow: 2` breaks a long row into
two, and the room below (or above) the panel grows by the extra row.

**Rows and columns.** With `nrow: 2` and four keys, ggplot2 fills the
grid column by column: keys 1 and 2 stand one above the other in the
first column, 3 and 4 in the second. `byrow: true` puts 1 and 2 side by
side in the first row. Each column is as wide as its longest label, so
the keys line up. Only `ncol` gives the number of rows (and the other
way round): `ncol: 2` on a right-hand legend makes two columns. A grid
too small for the keys gets more rows (ggplot2 stops with an error).
The settings apply to every guide of the plot (Color and Fill alike).

**Reverse.** Layers draw in order, so the main series is often the last
layer — on top of the others — but should come first in the legend:
`reverse: true` (ggplot2 `guide_legend(reverse = TRUE)`). It turns a
Color field's levels around the same way.

In the ggplot2 code view the key layout is
`guides(colour = guide_legend(nrow = 2, reverse = TRUE))` (`fill =` for
a fill guide of its own); `color =` and `fill =` read the same.

#### Legend from layer labels

Layers that each draw a different measure in a fixed colour have no
Color field to make a legend from. ggplot2 maps a constant to colour per
layer, `geom_line(aes(y = pl, colour = "Plan"))`; in ggpbi
that is the geom option `legendLabel`:

```typescript
ggpbi()
  .data(economics)
  .aes({ x: 'date', y: 'psavert' })
  .layer({ geom: { type: 'line', color: '#416B84', legendLabel: 'Savings rate (%)' }, aes: { y: 'psavert' } })
  .layer({ geom: { type: 'line', color: '#5B8DB8', linetype: 'dashed', legendLabel: 'Median weeks unemployed' }, aes: { y: 'uempmed' } })
  .legend({ position: 'inside', justification: 'top left' })
```

- One key per label, in **layer order**, in the layer's colour, with the
  layer's key shape (line for lines, square for bars and areas, circle
  for points) and line type — a dashed layer has a dashed key.
- Two layers with the same label share one key, as in ggplot2.
- A layer with no data (every value blank — a measure that is empty
  under the current filter) has no key.
- No title. Clicking a key selects nothing: no field value stands behind it.
- A **Color or Fill field takes over**: its values make the legend and
  layer labels are ignored — the two never mix.

ggplot2 sorts constant labels alphabetically; the ggplot2 code view adds
`breaks =` to `scale_colour_manual()` when the layer order differs, and
reads `aes(colour = "…")` on a geom plus the manual scale's named values
back into labels and layer colours.

**In Power BI:** Layer N → General → **Legend label**, on each layer.

##### The legend at the line end

IBCS puts the legend of a line chart at the line end (UN 2.3), where the
eye already is. `endLegend: true` moves a layer's `legendLabel` there:
the layer leaves the legend and its name stands at the line end. The
name is the legend, not a data label: the values (`endLabel`) stay at
their points as before, the last one bold, and the name stands apart
from them. A reference line without `endLabel` just names itself. A label from the data (`{basis}`,
below) resolves as it does in the legend; a blank one leaves the end as
it was.

```typescript
ggpbi()
  .data(economics)
  .aes({ x: 'date', y: 'psavert' })
  .layer({ geom: { type: 'line', color: '#A6A6A6', legendLabel: 'Median weeks unemployed', endLegend: true }, aes: { y: 'uempmed' } })
  .layer({ geom: { type: 'line', color: '#404040', size: 2, legendLabel: 'Savings rate (%)', endLegend: true,
    endPoint: true, endLabel: true }, aes: { y: 'psavert' } })
  .renderTo(el);
```

The name stands right of the panel, level with the last point, and the
panel gives up the room for it — so no line runs through the text. A
name at the end only works while it is clear which line it names: when
two ends lie closer than a line of text, every name of the chart goes
into the legend instead (right of the panel, one key per line, shown
even if the legend was off); the values stay at their points.
`.legend({ endNames: 'always' })` keeps the names at the ends anyway,
pushed apart. A faceted plot
or a y axis on the right with numbers or a title has no room there: the name then takes the
first free spot at its point inside the panel, like every end label.

**In Power BI:** Layer N → General → **Legend label**, then Layer N →
Line → **Legend at end** (the switch shows once the layer has a label).

Charts stacked above one another (a line over its monthly bars) keep one
time axis only while their panels are equally wide. `endRoom`
(`.theme({ endRoom: 120 })` in JS) fixes the room on the right: set it on every tier, those without names
too, and their months stay in line whatever the names are. A legend on
the right of a chart without names (the keys of the bars, or the names
that went to the legend) stands in that room instead of past it.

##### A legend label from the data

A label can name a field in braces: `legendLabel: '{basis}'` takes the
value of the field `basis`, and text around it stays
(`'Plan ({share:.0%} of sales)'`, with an optional d3-format spec for a
number). In ggplot2 terms it is still a constant mapped to colour, only
the constant is computed upstream from the data —
`geom_line(aes(colour = dplyr::first(basis)))` — so the key follows the
filters: another selection, another word.

- The value is the field's first non-blank one on the rows the layer
  draws (rows with a value in its y), else on any row.
- A placeholder that resolves blank leaves the layer **without a key**,
  like a layer without data — no `"Plan ( of sales)"`.
- A name that is no field stays as typed, `{basi}`, so a typo shows.
- Two layers that resolve to the same text share one key.

The code views keep the template as it is: `aes(colour = "{basis}")` in
the ggplot2 view, `legendLabel: '{basis}'` in the ggpbi view.

**In Power BI:** put the field in the **Tooltips** well — best a text
measure, e.g. `Plan basis = IF(NOT ISBLANK([Plan]), "Plan " & FORMAT([Plan share], "0%"))`
— and write its name, as the well shows it, in braces: Legend label
`{Plan basis}`. A field renamed in the well (*Rename for this visual*)
goes by its new name; case does not matter. Return `BLANK()` where the
layer has no value: Power BI drops rows where every measure is blank, and
a text that is never blank keeps rows (x values) the chart would
otherwise not have. The field also shows in the tooltip, as everything
in Tooltips does.

**Direct labels instead of a legend:** line and area layers can name
themselves at their last point. Use `endLabel: true` and a
`labelTemplate` with the series name, then `.legend(false)`. Each
layer is labelled in its own colour; see the
[Power BI look](#the-power-bi-look).

Both, side by side, in the gallery:
- [Legend inside the panel](gallery.md#legend-inside-the-panel-legendposition--inside)
- [Direct labels at the line ends](gallery.md#direct-labels-at-the-line-ends-instead-of-a-legend)
- [Legend from layer labels](gallery.md#legend-from-layers-aescolour--)

**In Power BI:** Legend → **Position** (Right, Bottom, Top, Left, *Inside
the panel*). For inside, also set **Inside: corner**, and optionally
**Inside: x, y**, e.g. `0.95, 0.9`. **Rows** and **Columns** (0 =
automatic), **Fill by row** and **Reverse order** lay out the keys.

### `.size(width, height)`

Chart dimensions in pixels:

```typescript
.size(1200, 600)
```

Default: 600 × 400.

### `.theme(config)`

Styling — details in the [Themes](#themes) section.

### `.tooltip(config)`

```typescript
.tooltip({ enabled: true, fields: ['revenue', 'region'] })
```

### `.selection(config)`

```typescript
.selection({ mode: 'multi', onSelectionChange: (sel) => console.log(sel) })
```

### `.facet(config)`

Small multiples — details in the [Faceting](#faceting) section.

### `.renderTo(container)` / `.render(container)`

Renders the chart into a DOM element. Returns the `SVGSVGElement`.

```typescript
const svg = ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y' })
  .geom('point')
  .renderTo(document.getElementById('chart'));
```

---

## Auto-Geom

When no `.geom()` is set, ggpbi automatically picks the best chart type —
based on the scale levels of the data fields. The behavior matches ggplot2's
`qplot()` logic.

### Selection Matrix

| X Field | Y Field | Auto-Geom | Rationale |
|---------|---------|-----------|-----------|
| — | Numeric | `boxplot` | Only y → distribution overview |
| — | Categorical | `bar` (horizontal) | Only y category → stat_count over y |
| Categorical | — | `bar` | Only x category → stat_count |
| Categorical | Numeric | `bar` | Category + value → stat_identity |
| Numeric | — | `histogram` | Only numeric → stat_bin (30 bins) |
| Numeric | Numeric | `point` | 2 numeric → scatter |
| Numeric | Categorical | `point` | Strip plot |
| Time | Numeric | `line` | Time + value → time series |
| Time | Categorical | `point` | Strip plot over time |

The `color` aesthetic doesn't change the type — a scatter stays a scatter,
but gets color-coded groups (a lone boxplot dodges into one box per group).

**Every combination renders.** Specs that map only `y` get a constant
pseudo x — a single unlabelled band — so a lone measure still shows a
boxplot and a lone dimension shows horizontal count bars instead of an
error. This is enforced by `tests/always-render.test.ts`, which renders
the full x × y × color matrix. The auto choice is only a default: an
explicit `.geom(...)` (or the Format Pane layer type) always wins.

### Examples

```typescript
// Auto → bar (categorical + numeric, stat_identity)
ggpbi()
  .data([{ month: 'Jan', revenue: 100 }, { month: 'Feb', revenue: 200 }])
  .aes({ x: 'month', y: 'revenue' })
  .renderTo(el);

// Auto → point (numeric + numeric)
ggpbi()
  .data([{ x: 1, y: 10 }, { x: 2, y: 20 }])
  .aes({ x: 'x', y: 'y' })
  .renderTo(el);

// Auto → line (time + numeric)
ggpbi()
  .data([{ t: new Date('2024-01'), v: 100 }, { t: new Date('2024-02'), v: 200 }])
  .aes({ x: 't', y: 'v' })
  .renderTo(el);

// Explicit .geom() overrides auto-selection
ggpbi()
  .data([{ month: 'Jan', revenue: 100 }])
  .aes({ x: 'month', y: 'revenue' })
  .geom('point')  // → points instead of bars
  .renderTo(el);
```

### Power BI

In the Format Pane, the layer type is set to **Auto** by default.
ggpbi detects the best chart type based on the assigned fields:

- Only category field → bar chart (stat_count), split by Color and Facet
  (see [Counted bars](#counted-bars-colour-facet-and-detail))
- Only a numeric field with few values → counted bars as well; with many
  values → histogram (see [A numeric column alone](#a-numeric-column-alone-counted-bars-or-histogram))
- Category + values → bar chart (stat_identity)
- Only a measure in Y (no category field) → boxplot against a single "All" group
- Only a measure in X (no category field) → a single horizontal value bar against an "All" group
- Measure in X + category in Y, one row per category → horizontal value bars (geom_col)
- Measure in X + category in Y, multiple rows per category (Detail well) → strip plot
- X axis + values (scatter/strip mode) → scatter plot
- Time field + values → line chart

**Scatter mode:** As soon as a field is dragged to **X Axis**, the visual
automatically switches to scatter mode. X can be a measure or a category.
If the other axis is categorical, ggpbi renders a strip plot (for example
`X = Share`, `Y = Category`). Use the **Detail** bucket for the row/item identity
that defines one point (for example customer, document, company, or record ID).
Without Detail, Power BI aggregates the measure per category — one row per
group, which auto-renders as horizontal value bars; add a Detail field to get
the row-level strip. Add a **Label** field and enable a `text` layer to
annotate only the rows where that label is non-empty. An explicit `bar` layer
infers its orientation from the data like ggplot2's `geom_col`: value in X +
grouping in Y flips it horizontal automatically (set **Orientation** to
override).

The automatic selection can be overridden at any time via the type dropdown
in the Format Pane.

#### Counted bars: colour, facet and Detail

With a category in **X** and no measure, each bar counts rows, like
`geom_bar()`. **Color** and **Facet** split the count the way ggplot2
does: there is one count per X value, colour and facet panel.

- **Color** stacks each bar into one segment per colour, like
  `geom_bar(aes(fill = …))`.
- **Facet** gives every panel its own counts, like `facet_wrap()`.
- **Detail** only tells rows apart, so that each one is counted. It does
  not split the bars.
- A click on a bar, a stacked segment, a legend entry or an X label
  selects every row it counts, so the other visuals on the page filter to
  those rows (see [Cross-Filtering](#cross-filtering-selectionmanager)).

**Try it** with the `toothGrowth` table in the demo report (60 guinea
pigs, 10 per supplement and dose):

1. X = `supp`, Detail = `row` → two bars of 30. Click the OJ bar: the VC
   bar fades, and the selection holds OJ's 30 rows.
2. Add `dose` to **Color** → each bar stacks 10 + 10 + 10, and the legend
   lists 0.5, 1 and 2. In R:
   `ggplot(ToothGrowth, aes(supp, fill = factor(dose))) + geom_bar()`.
3. Move `dose` from Color to **Facet** → three panels, each with two bars
   of 10. In R: `ggplot(ToothGrowth, aes(supp)) + geom_bar() + facet_wrap(~dose)`.
4. Take `row` out of Detail → every bar or segment drops to 1. Power BI
   now sends each supp and dose pair only once (see
   [When Power BI has already collapsed your rows](#when-power-bi-has-already-collapsed-your-rows)).

#### A numeric column alone: counted bars or histogram

With only a numeric column in X, ggpbi looks at how many distinct values
arrive. A handful, such as the 4, 6 and 8 of mtcars `cyl`, gets one
counted bar per value. Many, such as `mpg`, gets a histogram.

Counted bars of a number sit on a continuous axis at their values, like
`ggplot(mtcars, aes(cyl)) + geom_bar()` in R. **Auto** picks the same
bars as the **Bar** layer type. An explicit **Point** or **Line** layer
draws the counts as points or a line instead.

**Try it** with the `mtcars` table in the demo report:

1. X = `cyl`, Detail = `name` → three bars at 4, 6 and 8, with 11, 7 and
   14 cars.
2. Replace `cyl` with `mpg` → a histogram.

#### How much data the visual sees

Power BI reduces large results before a custom visual receives them. ggpbi
requests **30 000 rows, sampled across the result** rather than the first
30 000: source tables are usually sorted by date, region or amount, so the
first N rows would be a systematically biased slice — a trend the full data
does not have. A sample keeps the shape.

When the host does reduce the data, the visual **says so above the panel**:

> *showing a sample of 30,000 rows — the source has more*

That line appears regardless of the **Describe the chart** setting. A chart
drawn from part of the data must not be indistinguishable from one drawn
from all of it, and every in-visual statistic — boxplot quartiles, density,
histogram counts, trend fits — is computed over what arrived.

#### When Power BI has already collapsed your rows

Power BI hands the visual the **distinct combinations** of the bound
fields, not the underlying rows. Without a field that identifies a row,
every observation sharing the same values arrives as one — and a chart
that counts rows then counts distinct values instead.

The savings-rate histogram in the demo report hit this: with only
`psavert` bound, all months sharing a rate collapsed into one row, so
each bin counted distinct rates. One-decimal data has at most ten of
those per bin of width 1, which produced eight bars all ending at exactly
10 — a plausible-looking plateau instead of the real peak at 6–7 %.

| Bin | Rows in the data | What was drawn |
|-----|------------------|----------------|
| 5–6 | 49 | 9 |
| 6–7 | **81** | 10 |
| 7–8 | 59 | 10 |

**The fix is one field:** drag something unique per row — an ID, a date,
a document number — into the **Detail** well. It changes nothing visually
and keeps every row separate.

**The visual now says so.** A row-counting chart (histogram, count bars,
boxplot, violin, density) shows a notice above the panel unless a column
**outside the chart's own fields** is unique per row:

> *rows may be aggregated — add a unique field to Detail to count rows*

The chart's own fields are X, Y, Color and Facet: the fields it bins,
counts or groups by. They cannot prove anything, because Power BI groups
by them. A column bound on its own always arrives with every value once,
so on its own it always looks unique. A unique column in **Detail** (or
in **Label**) shows that rows were kept apart, and the notice goes away.
A measure does not: it is a total per combination, and totals are often
all different by chance.

It says *may* on purpose: the collapsed rows never reach the visual, so
what is detectable is the condition that permits the collapse, not the
collapse itself. Working deliberately on aggregated data is legitimate —
switch the notice off under **Theme → Warn about aggregated rows**.

**Try it** with the iris table in the demo report:

1. X = `Species` and nothing else → three bars of 1 and the notice.
   Power BI sends each species once.
2. Add `row` to **Detail** → three bars of 50, no notice.
3. The same works for a histogram: X = `SepalLength` alone shows the
   notice; with `row` in Detail it goes away.

Scatter plots, lines and trend fits are exempt: they draw one mark per
returned row, so what the reader sees is exactly what arrived.

#### Working precisely on large tables

Two ways:

- **Aggregate in the model.** A DAX measure returns one row per category,
  so the cap never binds. This is the recommended route for anything the
  model can compute — see the *Model or visual?* rule of thumb in the
  [`pointrange`](#pointrange--point-with-range-geom_pointrange) section.
- **Pre-compute the statistic.** A boxplot from `PERCENTILE.INC` measures
  or a point range from `AVERAGE` ± `STDEV.S` uses the whole table, because
  the aggregation happens in the engine — the visual only draws the result.

### `inferScaleLevel(data, field)`

Helper function for detecting the scale level of a field:

```typescript
import { inferScaleLevel } from 'ggpbi';

inferScaleLevel([{ x: 42 }], 'x');           // → 'numeric'
inferScaleLevel([{ x: new Date() }], 'x');    // → 'time'
inferScaleLevel([{ x: 'foo' }], 'x');         // → 'categorical'
```

---

## Geoms

### `point` — Scatter Plot

```typescript
ggpbi()
  .data(iris)
  .aes({ x: 'sepalLength', y: 'petalLength', color: 'species' })
  .geom('point', { size: 5, alpha: 0.7, shape: 'diamond' })
  .renderTo(el);
```

All parameters match ggplot2 `geom_point()`:

| Option | ggplot2 Equivalent | Default | Description |
|--------|-------------------|---------|-------------|
| `color` | `colour` | `#4682B4` | Point color (filled: fill, open/line: stroke). Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `fill` | `fill` | `#FFFFFF` | Fill color only for shapes 21–25 (circleFilled etc.) |
| `size` | `size` | 4 | Point radius in px |
| `shape` | `shape` | `'circle'` | Point shape — see shape reference below |
| `alpha` | `alpha` | 0.8 | Transparency (0–1) |
| `strokeWidth` | `stroke` | 0.5 | Stroke width for shapes 21–25 |
| `position` | `position` | `'identity'` | `'identity'` or `'jitter'` |
| `jitterWidth` | `width` (jitter) | 0.4 | Jitter width (fraction of bandwidth) |
| `jitterHeight` | `height` (jitter) | 0 | Jitter height (fraction of bandwidth when Y is categorical) |
| `naRm` | `na.rm` | `false` | Silently remove NA values |

**Shape Reference (16 ggplot2 Shapes):**

| Shape | ggplot2 pch | Category | Behavior |
|-------|-------------|----------|----------|
| `'circle'` | 19 | Filled | `colour` = fill |
| `'square'` | 15 | Filled | `colour` = fill |
| `'triangle'` | 17 | Filled | `colour` = fill |
| `'diamond'` | 18 | Filled | `colour` = fill |
| `'circleOpen'` | 1 | Open | `colour` = stroke, interior transparent |
| `'squareOpen'` | 0 | Open | `colour` = stroke, interior transparent |
| `'triangleOpen'` | 2 | Open | `colour` = stroke, interior transparent |
| `'diamondOpen'` | 5 | Open | `colour` = stroke, interior transparent |
| `'circleFilled'` | 21 | Fill+Border | `fill` = interior, `colour` = stroke |
| `'squareFilled'` | 22 | Fill+Border | `fill` = interior, `colour` = stroke |
| `'triangleFilled'` | 24 | Fill+Border | `fill` = interior, `colour` = stroke |
| `'diamondFilled'` | 23 | Fill+Border | `fill` = interior, `colour` = stroke |
| `'plus'` | 3 | Line | `colour` = stroke color |
| `'cross'` | 4 | Line | `colour` = stroke color |
| `'asterisk'` | 8 | Line | `colour` = stroke color |
| `'star'` | 11 | Line | `colour` = stroke color |

**Examples:**

```typescript
// Scatter plot with open circles
.geom('point', { shape: 'circleOpen', size: 6 })

// Two-tone points (stroke + fill, like ggplot2 shape 21)
.geom('point', { shape: 'circleFilled', color: '#333', fill: '#FFD700', strokeWidth: 1.5 })

// Jitter for categorical x axis (like geom_jitter())
.geom('point', { position: 'jitter', jitterWidth: 0.3 })

// Horizontal strip plot (numeric X, categorical Y)
ggpbi()
  .data(records)
  .aes({ x: 'share', y: 'category', group: 'documentId' })
  .geom('point', { position: 'jitter', jitterWidth: 0, jitterHeight: 0.35 })
  .renderTo(el);

// Plus symbols
.geom('point', { shape: 'plus', color: 'red', size: 5 })

// Silently remove NA values
.geom('point', { naRm: true })
```

#### Power BI Strip Plot

For one point per entity with a measure on the X axis:

| Bucket | Field |
|--------|-------|
| X | Share measure |
| Y | Category |
| Detail | Row identity, e.g. document/customer/company ID |
| Label | Optional label text for selected points |

Recommended layer settings:

| Setting | Value |
|---------|-------|
| Layer 1 -> Type | Point |
| Layer 1 -> Position | Jitter |
| Layer 1 -> Jitter width | 0 |
| Layer 1 -> Jitter height | 0.3-0.5 |
| Layer 2 -> Type | Line |
| Layer 2 -> Size | 1-2 |
| Layer 3 -> Type | Text |

For horizontal strip plots, line layers are drawn at the center of each
categorical Y band, so Layer 2 sits on the same baseline as the unjittered
points. Text layers use the same X/Y position and skip blank Label values.

### `line` — Line Chart

```typescript
ggpbi()
  .data(timeseries)
  .aes({ x: 'month', y: 'revenue', color: 'product' })
  .geom('line', { size: 2, linetype: 'dashed' })
  .renderTo(el);
```

When `aes.color` is set, **one line per group** is drawn.
Points are automatically sorted by X (geom_line behavior, not geom_path).

All parameters match ggplot2 `geom_line()`:

| Option | ggplot2 Equivalent | Default | Description |
|--------|-------------------|---------|-------------|
| `color` | `colour` | `#4682B4` | Line color. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `size` | `linewidth` | 2 | Stroke width in px |
| `linetype` | `linetype` | `'solid'` | Line style — see reference below |
| `alpha` | `alpha` | 1 | Transparency (0–1) |
| `legendLabel` | `aes(colour = "…")` | — | The layer's own legend key (every geom takes it); `{field}` takes the label from the data — see [Legend from layer labels](#legend-from-layer-labels) |
| `lineend` | `lineend` | `'butt'` | Line cap: `'butt'`, `'round'`, `'square'` |
| `linejoin` | `linejoin` | `'round'` | Line join: `'round'`, `'miter'`, `'bevel'` |
| `linemitre` | `linemitre` | 10 | Mitre limit (only for `linejoin='miter'`) |
| `step` | `geom_step(direction =)` | — | Draw as steps: `'hv'` across then up/down, `'vh'` up/down then across, `'mid'` halfway — see [Steps](#steps-geom_step) |
| `naRm` | `na.rm` | `false` | Silently remove NA values (no gaps) |
| `arrowShow` | `arrow` | `false` | Show arrowhead |
| `arrowAngle` | `arrow(angle=)` | 30 | Arrowhead angle (5–90°) |
| `arrowLength` | `arrow(length=)` | 8 | Arrowhead length in px |
| `arrowEnds` | `arrow(ends=)` | `'last'` | `'first'`, `'last'`, `'both'` |
| `arrowType` | `arrow(type=)` | `'open'` | `'open'` or `'closed'` |
| `arrowFill` | Arrow fill | — | Fill color for closed arrows (default: line color) |

**Linetype Reference (all 6 ggplot2 linetypes):**

| Linetype | ggplot2 Nr | SVG stroke-dasharray | Description |
|----------|-----------|---------------------|-------------|
| `'solid'` | 1 | — | Solid |
| `'dashed'` | 2 | `6 4` | Dashed |
| `'dotted'` | 3 | `2 3` | Dotted |
| `'dashdot'` | 4 | `6 3 2 3` | Dash-dot |
| `'longdash'` | 5 | `10 4` | Long dashed |
| `'twodash'` | 6 | `2 2 8 2` | Two-dash |

**NA Handling:**
- NAs **in the middle** → line is interrupted (gap)
- NAs **at the edges** → segment is clipped
- `naRm: true` → NAs are silently removed, line stays continuous

**Examples:**

```typescript
// Dashed line with round caps
.geom('line', { linetype: 'dashed', lineend: 'round', size: 3 })

// Arrow at the end
.geom('line', { arrowShow: true, arrowType: 'closed', arrowLength: 12 })

// Arrow at both ends
.geom('line', { arrowShow: true, arrowEnds: 'both' })

// Long dashed with miter joins
.geom('line', { linetype: 'longdash', linejoin: 'miter' })

// Silently remove NA values (continuous line)
.geom('line', { naRm: true })
```

#### Steps (geom_step)

ggplot2's `geom_step()` is a line drawn as steps; in ggpbi it is the
line's `step` option, and the R code view writes `geom_step()` for it
(and reads it back):

| `step` | ggplot2 | From one point to the next |
|--------|---------|----------------------------|
| `'hv'` | `geom_step()` (default `direction = "hv"`) | across, then up or down |
| `'vh'` | `geom_step(direction = "vh")` | up or down, then across |
| `'mid'` | `geom_step(direction = "mid")` | across to halfway, up or down, across |

```typescript
// A price that holds until it changes
.geom('line', { step: 'hv' })

// Waterfall connectors: steps through the bar ends, drawn under the bars
ggpbi().data(bridge)
  .aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end', fill: 'kind' })
  .geom('line', { step: 'hv', color: '#333333', size: 0.5 })
  .geom('crossbar', { width: 0.6, fatten: 0, size: 0 })
  .renderTo(el);
```

Through the ends of a waterfall's bars, the steps are the connectors IBCS
draws between them: each runs across from one bar's end to the middle of
the next bar, then up or down inside that bar, which is drawn over it
and hides that part — see the
[gallery](gallery.md#variance-waterfall-with-connectors-geom_step).
In R the line needs `aes(group = 1)` when a discrete fill would split it.

**In Power BI:** Layer → Line & Arrow → **Steps**: *Across, then up/down*
(`hv`), *Up/down, then across* (`vh`), *Halfway* (`mid`); *None* draws
the straight line. Line layers only.

### `bar` — Bar Chart

```typescript
ggpbi()
  .data(categories)
  .aes({ x: 'category', y: 'value', color: 'group' })
  .geom('bar', { position: 'dodge' })
  .renderTo(el);
```

Bars always start at y=0 (ggplot2 behavior).
Width comes from `d3.scaleBand()` — bars automatically fill the band width
with ggplot2-conformant padding (outer and inner spacing).

**stat_count:** Without y aesthetic, `geom('bar')` automatically counts observations per category
(like ggplot2 `geom_bar(stat = "count")`). With `aes.weight`, weights are summed instead of counted.

```typescript
// Automatic counting (no y needed)
ggpbi()
  .data([{ animal: 'Cat' }, { animal: 'Dog' }, { animal: 'Cat' }])
  .aes({ x: 'animal' })
  .geom('bar')
  .renderTo(el);
// → Cat: 2, Dog: 1

// Weighted sums
ggpbi()
  .data([{ animal: 'Cat', w: 10 }, { animal: 'Dog', w: 20 }, { animal: 'Cat', w: 15 }])
  .aes({ x: 'animal', weight: 'w' })
  .geom('bar')
  .renderTo(el);
// → Cat: 25, Dog: 20
```

**stat_sum — row-level data:** With a y aesthetic and **several rows per
category** (× colour × facet), bars sum those rows into one rectangle per
group, like `stat_summary(fun = sum)`:

```typescript
// Six rows per dose, two supp groups → 3 × 2 = 6 rectangles
.aes({ x: 'dose', y: 'len', color: 'supp' })
.geom('bar', { position: 'stack' })
```

ggplot2's `geom_col()` instead draws one rectangle **per observation** and
lets `position_stack` pile them up. The bar reaches the same total, but the
segment seams are visible, and under `position = 'dodge'` the rectangles
land on top of each other and show the largest single row instead of the
sum. Power BI routinely delivers exactly this shape — a column set to
*Don't summarize*, or one row per Detail item — so summing is the
sensible default. Pass `stat: 'identity'` for the ggplot2 stacking
behaviour:

```typescript
.geom('bar', { stat: 'identity' })   // one rect per row, ggplot2-style
```

With one row per group nothing changes: `identity` and `sum` are identical.

**What does a raw value column show?** Dragging a numeric column into Y
without summarization (Power BI: *Don't summarize*) makes the bar show the
**sum of that column per category** — the same number the field would
produce with its aggregation pill set to *Sum*. Bars have no other
sensible reading: a category maps to one bar, so several rows have to be
combined. Use the pill (Sum / Average / Min / Max) or a measure when you
want a different aggregate; the visual never second-guesses an explicit
one.

**Stacking order** follows ggplot2's `position_stack()`: all rows of one
colour group form a contiguous block, regardless of the order the rows
arrive in. (Stacking in raw data order would interleave the groups and
turn a two-colour bar into stripes.)

All parameters match ggplot2 `geom_bar()` / `geom_col()`:

| Option | ggplot2 Equivalent | Default | Description |
|--------|-------------------|---------|-------------|
| `alpha` | `alpha` | 0.85 | Transparency (0–1) |
| `color` | `fill` | `#4682B4` | Fill color (static, overrides `aes.color` and `aes.fill`, like `geom_col(fill = "grey")`) |
| `position` | `position` | `'stack'` | `'stack'`, `'dodge'`, `'dodge2'`, `'fill'`, `'identity'`, `'nudge'` |
| `width` | `width` | 0.9 | Bar width as fraction of bandwidth |
| `nudgeX` / `nudgeY` | `position_nudge(x =, y =)` | 0 | Shift with `position: 'nudge'` — see below |
| `just` | `just` | 0.5 | Alignment: 0=left, 0.5=center, 1=right |
| `orientation` | `orientation` | `'x'` | `'x'` (vertical) or `'y'` (horizontal) |
| `stat` | `stat` | `'identity'` | `'identity'` (y from data) or `'count'` (counting) |
| `stroke` | `colour` | — | Border color (ggplot2: `NA` = no border) |
| `strokeWidth` | `linewidth` | 0 | Border width in px |
| `linetype` | `linetype` | `'solid'` | Border style — all 6 ggplot2 linetypes |
| `lineend` | `lineend` | `'butt'` | Border cap: `'butt'`, `'round'`, `'square'` |
| `linejoin` | `linejoin` | `'miter'` | Border join: `'miter'`, `'round'`, `'bevel'` |
| `naRm` | `na.rm` | `false` | Silently remove NA values |

**Position Types:**

- **`stack`** — Bars stacked per category (default, totals visible)
- **`dodge`** — Bars side by side per category (grouped bar chart)
- **`dodge2`** — Side by side with padding between sub-bars
- **`fill`** — Stacked + normalized to 100% (compare proportions, like `position_fill()`)
- **`identity`** — Bars overlap (rarely useful)
- **`nudge`** — Every bar of the layer shifted by `nudgeX` / `nudgeY`
  (`position_nudge()`), see the next section

**Examples:**

```typescript
// Stacked (default)
.geom('bar')
.geom('bar', { position: 'stack' })

// Side by side
.geom('bar', { position: 'dodge' })

// Side by side with padding
.geom('bar', { position: 'dodge2' })

// 100% stacked (proportions)
.geom('bar', { position: 'fill' })

// With border (ggplot2: colour + linewidth)
.geom('bar', { stroke: 'black', strokeWidth: 1 })

// Dashed border with round corners
.geom('bar', { stroke: '#333', strokeWidth: 0.5, linetype: 'dashed', linejoin: 'round' })

// Narrower bars
.geom('bar', { width: 0.6 })

// Left-aligned bars
.geom('bar', { width: 0.5, just: 0 })

// Horizontal bars (orientation: 'y')
ggpbi()
  .data(data)
  .aes({ x: 'value', y: 'category' })
  .geom('bar', { orientation: 'y' })
  .renderTo(el);

// Silently remove NA values
.geom('bar', { naRm: true })

// Explicit stat_count (even when y is present)
.geom('bar', { stat: 'count' })
```

#### Bar in front of a shifted bar — `width` + `position_nudge()`

Two measures per category, one bar drawn in front of the other and both
offset a little — actual in front of previous year, the business-chart
staple — is two bar layers, each narrower than the band and each nudged
half the offset to its side. ggplot2:

```r
ggplot(sales, aes(month)) +
  geom_col(aes(y = py), width = 0.55, fill = "#A6A6A6",
           position = position_nudge(x = -0.08)) +
  geom_col(aes(y = ac), width = 0.55, fill = "#404040",
           position = position_nudge(x = 0.08))
```

ggpbi takes the same three pieces, `width`, `position: 'nudge'` and
`nudgeX`:

```typescript
ggpbi()
  .data(sales)
  .aes({ x: 'month', y: 'ac' })
  .layer({ geom: { type: 'bar', width: 0.55, position: 'nudge', nudgeX: -0.08, color: '#A6A6A6' }, aes: { y: 'py' } })
  .layer({ geom: { type: 'bar', width: 0.55, position: 'nudge', nudgeX: 0.08, color: '#404040' }, aes: { y: 'ac' } })
  .renderTo(el);
```

The later layer is drawn on top. **Units** are ggplot2's: on a category
axis one unit is the distance from one category to the next, so
`nudgeX: 0.08` moves the bar by 8 % of it, whatever the chart width. On a
numeric axis a unit is a data value, on a time axis a day; on log and
sqrt axes the nudge counts in transformed units, as in ggplot2. A
positive `nudgeY` moves up. A continuous axis trains on the nudged
positions, as ggplot2's does — labels nudged half a unit past the longest
bar widen the axis by half a unit (plus their own width, see
[room for labels](#room-for-labels)), not by more; a category axis already
has half a category of room on each side.

`position: 'nudge'` works on every geom — a text layer with `nudgeY`
puts labels above their bars, a point layer with `nudgeX` sets dots next
to a bar. It replaces stacking and dodging: a nudged layer is not
stacked.

**In Power BI:** two measures in **Y** (first = previous year, second =
actual), Layer 1 and Layer 2 of type **Bar**, each with **Position &
Layout → Width** = 0.55, **Position** = *Nudge* and **Nudge X** = −0.08
for layer 1, 0.08 for layer 2. See the
[gallery sample](gallery.md#actual-in-front-of-previous-year-width--position_nudge).

### `col` — Alias for `bar` (stat_identity)

`geom('col')` is an alias for `geom('bar')` that forces `stat = "identity"`.
In practice you rarely need it: `geom('bar')` auto-detects the stat — when `y`
is mapped it uses `stat_identity`, when `y` is absent it uses `stat_count`.

In ggplot2, `GeomCol` is an empty subclass of `GeomBar` with `stat = stat_identity()`.
Same here: all styling/position options are identical.

In the Power BI Format Pane there is only one **"Bar"** entry. The visual
automatically uses stat_identity when a Y measure is present, and stat_count
when only an X category is assigned.

```typescript
// These are equivalent when y is mapped:
.geom('bar')    // auto-detects stat_identity
.geom('col')    // explicitly stat_identity
```

| Option | ggplot2 equivalent | Default | Description |
|--------|---------------------|---------|-------------|
| `alpha` | `alpha` | 0.85 | Transparency (0–1) |
| `color` | `fill` | `#4682B4` | Fill color (static, overrides `aes.color` and `aes.fill`, like `geom_col(fill = "grey")`) |
| `position` | `position` | `'stack'` | `'stack'`, `'dodge'`, `'dodge2'`, `'fill'`, `'identity'` |
| `width` | `width` | 0.9 | Bar width as share of band width |
| `just` | `just` | 0.5 | Alignment: 0=left, 0.5=center, 1=right |
| `orientation` | `orientation` | `'x'` | `'x'` (vertical) or `'y'` (horizontal) |
| `stroke` | `colour` | — | Border color (ggplot2: `NA` = no border) |
| `strokeWidth` | `linewidth` | 0 | Border width in px |
| `linetype` | `linetype` | `'solid'` | Border style — all 6 ggplot2 linetypes |
| `lineend` | `lineend` | `'butt'` | Border ends: `'butt'`, `'round'`, `'square'` |
| `linejoin` | `linejoin` | `'miter'` | Border corners: `'miter'`, `'round'`, `'bevel'` |
| `patternAngle`, `patternSpacing`, `patternDensity`, `patternColour` | ggpattern `pattern_*` | 45, 6, 0.35, ink | Stripes for the `pattern` aesthetic — see [Fill Patterns](#fill-patterns-scale_pattern_manual) |
| `naRm` | `na.rm` | `false` | Silently remove NA values |

**Examples:**

```typescript
// Simple bars with explicit values
ggpbi()
  .data([
    { month: 'Jan', revenue: 120 },
    { month: 'Feb', revenue: 180 },
    { month: 'Mar', revenue: 150 },
  ])
  .aes({ x: 'month', y: 'revenue' })
  .geom('col')
  .renderTo(el);

// Grouped (dodge)
.geom('col', { position: 'dodge' })

// 100% stacked (shares)
.geom('col', { position: 'fill' })

// With border
.geom('col', { stroke: 'black', strokeWidth: 1 })

// Negative values (bars go below zero)
ggpbi()
  .data([
    { q: 'Q1', profit: 50 },
    { q: 'Q2', profit: -30 },
  ])
  .aes({ x: 'q', y: 'profit' })
  .geom('col')
  .renderTo(el);

// Horizontal bars
ggpbi()
  .data(data)
  .aes({ x: 'value', y: 'category' })
  .geom('col', { orientation: 'y' })
  .renderTo(el);
```

### `area` — Area Chart

```typescript
ggpbi()
  .data(timeseries)
  .aes({ x: 'month', y: 'revenue' })
  .geom('area', { alpha: 0.3 })
  .renderTo(el);
```

| Option | Default | Description |
|--------|---------|-------------|
| `alpha` | 0.3 | Transparency |
| `color` | `#4682B4` | Fill and line color. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `naRm` | `false` | Silently remove NA values |

Rows with missing x/y are removed (with a console warning unless `naRm: true`) —
a single missing value never blanks the whole area.

### `text` — Text Labels

```typescript
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y', label: 'name' })
  .geom('text', { size: 12 })
  .renderTo(el);
```

If no `aes.label` is set, the y value is displayed as text.
When `aes.label` is set, blank or null labels are skipped. This makes selective
annotation easy: fill the label field only for the points that should be named.

A label with a line break draws over several lines, as in ggplot2
(`"Jan\n2026"`): `vjust` places the whole block — `0` puts its last line
on the position, `1` its first, the default its middle. In Power BI a
text column with `UNICHAR(10)` in it does the same.

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `size` | `size` | 12 | Font size in px |
| `color` | `colour` | `#333333` | Text color. Set on the layer, it wins over a Color mapping, as a ggplot2 parameter (`geom_text(colour = "grey20")`) overrides the aesthetic — dark series names while the values map their colour |
| `position` | `position` | `'identity'` | `'stack'` / `'fill'`: labels stack like the bars (see [labels at the data](#labels-at-the-data-stacked-dodged-beside-the-last-column)); `'dodge'` / `'dodge2'`: over dodged bars; `'nudge'`: shifted by `nudgeX` / `nudgeY` |
| `stackVjust` | `position_stack(vjust =)` | 1 | With `position: 'stack'` / `'fill'`: where in its segment a label sits — 0 the lower edge, 0.5 the middle, 1 the upper edge. Power BI: **Place in segment** |
| `width` | `position_dodge(width =)` | 0.9 | With `position: 'dodge'`: the width the labels dodge across — the bars' width. Power BI: **Width** |
| `nudgeX` / `nudgeY` | `position_nudge(x =, y =)` | 0 | With `position: 'nudge'`; on stacked text, a shift after stacking (`ggpp::position_stacknudge(x =, y =)`) |
| `textAnchor` | `hjust` | `'middle'` | `'start'`, `'middle'`, `'end'` (the SVG spelling; `hjust` overrides it) |
| `hjust` | `hjust` | — | Which point of the text sits on its position: `0` = its start (left-aligned), `0.5` = its centre, `1` = its end (right-aligned). `'inward'`: edge labels align toward the panel centre — text never protrudes past the sides. Overrides `textAnchor`. Power BI: **Horizontal justification** (Left, Center, Right, Inward) |
| `vjust` | `vjust` | — | `0` = the text's bottom on its position (text above it), `0.5` = its middle, `1` = its top (text below it), `-0.5` = half its height above. `'inward'`: upper-half labels go below their point, lower-half above. Overrides `dy`. `'outside'`: above a value of 0 or more, below a negative one (IBCS). Power BI: **Vertical justification** (Above, Bottom, Middle, Top, Below, Outside, Inward; Above = `-0.5`, Below = `1.5`, under Theme preset Business charts `-0.51` / `1.54` — see *Values over columns*) |
| `checkOverlap` | `check_overlap` | `false` | Hide labels that would overlap an earlier label; first in data order wins |
| `repel` | ggrepel `geom_text_repel` | `false` | Labels find their own non-overlapping spots (greedy ring search around each point); displaced labels get a thin connector line. Supersedes `hjust`/`vjust`/`checkOverlap`. **When space runs out, labels that find no free spot are hidden** (like ggrepel's `max.overlaps` — a console warning reports the count); above 250 labels the search degrades to first-wins hiding. Power BI: **Repel labels** toggle in the layer's Position & Layout group |
| `labelTemplate` | `aes(label = paste(...))` | — | Template for the label text, e.g. `'{label} {x:.1%}'` → `"Swift 8.5%"`. Placeholders `{label}`, `{x}`, `{y}` take the row's bound values; an optional [d3-format](https://d3js.org/d3-format) spec after the colon formats numbers (with [`bigMark`](#thousands-separator) set, `,` groups with it). Power BI: **Label template** input in the layer's Position & Layout group |
| `angle` | `angle` | 0 | Rotation in degrees |
| `fontFamily` | `family` | `'sans-serif'` | Font family |
| `naRm` | `na.rm` | `false` | Silently remove NA values |

**Repel across layers:** all repel text layers of a panel coordinate — labels
avoid the label boxes of earlier text layers and the marks of point layers, so
two text layers (e.g. min and max labels of a dumbbell) never collide.

```typescript
// Clean labelling: no overlaps, nothing outside the panel
.geom('text', { hjust: 'inward', vjust: 'inward', checkOverlap: true })

// Labels place themselves, like R's ggrepel (connector lines included)
.geom('text', { repel: true })
```

#### Justification: `hjust` and `vjust`

As in ggplot2, `hjust` and `vjust` say which point of the label sits on
its position. `0`, `0.5` and `1` are exact (the SVG anchors start, middle
and end; the baseline moved by 0, 0.35 or 0.7 em). Any other number
(`hjust = -0.1`, `1.2`) takes the nearest of those anchors and shifts the
text by the rest times its width — and that width is an *estimate*
(0.6 em per character; the scene is built without a DOM to measure in),
so in-between values are close, not exact. `vjust` maps linearly
(`-0.5` = 0.35 em above `vjust = 0`). `repel` places its labels itself
and ignores both.

**Values over columns.** ggplot2 keeps no distance between a label and
its column: `vjust = 0` stands the digits on the column end, they touch
it. Its usual way out is `vjust = -0.5`, half the text height above the
end (0.35 em in ggpbi), and `vjust = 1.5` the same below a negative
column. The Power BI pane offers these two as **Above, with a gap** and
**Below, with a gap**. IBCS 2.0 names no number, only the place (UN 2.3:
positive columns labelled above, negative below); its examples (Figures
EX 1.1-2 and UN 2.3-6) keep about 0.3 em between digits and column.
ggpbi takes half the height of the digits of the value font (0.36 em)
as the value gap, between values and columns and between the axis and
its labels. So under Theme preset **Business charts** the same two choices give
`vjust = -0.51` and `1.54`, and the R code shows those numbers. Bottom stays `vjust = 0`
under every preset.

**Outside** (`vjust: 'outside'`, `hjust: 'outside'`, ggpbi) puts each
label where IBCS UN 2.3 wants it: above a column of 0 or more and below
a negative one, or right of a bar and left of a negative one, half the
digit height off the end. It is the default of a text layer under the Power BI Theme
preset Business charts. In ggplot2 it is a mapped vjust:
`geom_text(aes(vjust = ifelse(value < 0, 1.54, -0.51)))`.

```r
geom_col() + geom_text(aes(label = value), vjust = -0.5)   # Above
```

**Right-aligned numbers in a column.** On a category axis a label sits
at the centre of its band; `hjust = 1` plus `position_nudge(x = 0.4)`
moves its *end* to 0.4 of a category step right of the centre, so the
digits of a column line up on the right — ggplot2's
`geom_text(hjust = 1, position = position_nudge(x = 0.4))`:

```typescript
.geom('text', { hjust: 1, position: 'nudge', nudgeX: 0.4 })
```

The [text table](gallery.md#text-table-cross-of-two-discrete-scales)
sample builds a whole table this way. In Power BI: the text layer's
Position & Layout group → **Horizontal justification** *Right*,
**Position** *Nudge*, **Nudge X** `0.4`. The pane offers 0, 0.5, 1 and
inward; other numbers only come from the code views (the ggplot2 view
writes and reads `geom_text(hjust = 1)`, the ggpbi view `hjust: 1`).

#### Labels at the data: stacked, dodged, beside the last column

IBCS wants labels close to the data (SI 3.1, UN 2.3): values in their
bar segments, labels over their bars, series names next to the last
column instead of a legend. A text layer takes the bars' position:

```typescript
ggpbi()
  .data(revenueMix)
  .aes({ x: 'period', y: 'value', fill: 'series' })
  .geom('col', { width: 0.6 })
  .layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5, color: '#FFFFFF' }, aes: { label: 'value' } })
  .renderTo(el);
```

ggplot2: `geom_text(aes(label = value), position = position_stack(vjust = 0.5))`.
The text rows stack exactly like the bar rows — same category, same
group order (Color / Fill), negative values in their own stack below
zero — and each label goes to `stackVjust` of its segment: `0` the lower
edge, `0.5` the middle, `1` the upper edge (the default, as in ggplot2).
`stackVjust` is a parameter of the *position*; the text's own `vjust`
still justifies the label on the point it picks (`stackVjust: 1, vjust:
0` puts each label just above its segment). `position: 'fill'` does the
same on the shares of a 100 % stack. The label shows the value, not its
stacked position — also `{y}` in a `labelTemplate`.

Labels over dodged bars take `position: 'dodge'` (ggplot2
`position_dodge(width = 0.9)`); the text layer's `width` is the width
the labels dodge across, so give it the bars' `width` when that is not
the default 0.9:

```typescript
.geom('col', { position: 'dodge', width: 0.6 })
.geom('text', { position: 'dodge', width: 0.6, vjust: 0 })
```

**Series names instead of a legend.** The last column's rows, stacked
like the values, left-aligned and moved right of the bar: `nudgeX` on a
stacked text layer shifts its labels *after* stacking.

```typescript
.layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5, hjust: 0, nudgeX: 0.35,
  color: '#333333', filter: (d) => d.period === 'FY26' }, aes: { label: 'series' } })
.legend(false)
```

ggplot2 has no position that stacks and then nudges; the ggpp package's
`position_stacknudge(vjust = 0.5, x = 0.35)` does, and the ggplot2 code
view writes and reads it. The category axis widens its outer padding so
the names stay in the panel. The full chart — values, totals above the
columns, names beside the last one — is the
[stacked labels gallery sample](gallery.md#stacked-columns-with-labels-at-the-data).

**In Power BI:** a Text layer with **Position** *Stacked* shows **Place
in segment** (0 … 1); with *Dodge* it shows **Width**. A stacked Text
layer also shows **Nudge X / Y**. The ggplot2 view writes
`position = position_stack(vjust = 0.5)`, `position_fill(vjust =)`,
`position_dodge(width = 0.9)` and `ggpp::position_stacknudge(vjust =, x
=, y =)`, and reads them back.

#### Room for labels

ggplot2 makes no room for text: a label past the panel edge is clipped,
and you widen the axis with `expand`. ggpbi keeps labels in, but only
where they reach past the data: each label's width (estimated, 0.6 em
per character) goes to the side its `hjust` puts it — `hjust = 1`
reaches left, `hjust = 0` right, centred text half each way — and a
continuous axis widens only by what reaches beyond the end of the
range. Right-aligned numbers at the top of their range need nothing on
the right, so a table column ends where ggplot2 ends it; labels inside
the range need nothing at all; `vjust = 0` labels above the highest
point get room at the top. `hjust` / `vjust` `'inward'` never leave the
panel. Rotated and repelled labels keep a fixed 2 em at both ends. On a
category axis the bands' outer padding already holds centred labels;
it grows only for labels that reach past the first or last band (series
names beside the last column).

`'outside'` labels get their room on the side their sign puts them:
above the highest column, below the lowest negative one. A line's end
values (`endLabel`, at the last point and at year ends) count too: the
panel keeps room above a rising or level end and below a falling one,
the spot the value tries first. Without it the value would dodge into
the line. A limit (Min / Max, or the value axis from zero under the
Business charts preset) still wins over this room at its end.

`'outside'` labels make way for the other layers. Where another layer
draws at a label's spot (a previous-year line, a marker, a second
series' columns or values), the label moves further out, away from its
column: up above a positive one, down below a negative one, right or
left beside a bar. The scale keeps room past the other layer's mark for
it. A label never moves into its own column; with no free room in the
panel it stays where it was. `repel` is the tool for scatter plots,
where labels may stand anywhere around their point.

#### Signed numbers: `+13`, `−7`

A [d3-format](https://d3js.org/d3-format) spec with a `+` gives every
number its sign — variance labels (IBCS: `+13`, `−7`):

```typescript
.geom('text', { labelTemplate: '{label:+,.0f}' })   // 13 → "+13", -7 → "−7", 1234 → "+1,234"
```

The R counterpart is
`aes(label = scales::label_number(style_positive = "plus", style_negative = "minus", big.mark = ",")(value))`.
d3 writes the minus as the typographic minus sign U+2212 (`−`), not the
hyphen `-`; `scales::label_number()` writes a hyphen unless
`style_negative = "minus"`. The template formats only *numbers*: in Power
BI it works on a numeric Label field (a measure, or a summarised column);
a text label — say a DAX `FORMAT()` measure — is shown as it comes. One
template applies to every label of the layer, so a table that signs only
its variance column needs two text layers (see the
[text table](gallery.md#text-table-cross-of-two-discrete-scales)).

### `boxplot` — Boxplot (Tukey)

```typescript
ggpbi()
  .data(measurements)
  .aes({ x: 'group', y: 'value', color: 'treatment' })
  .geom('boxplot', { boxNotch: true, boxStapleWidth: 0.5 })
  .renderTo(el);
```

Full ggplot2-compatible boxplot with all stat_boxplot parameters. Defaults match ggplot2 exactly.

**All parameters match ggplot2 `geom_boxplot()` / `stat_boxplot()`:**

| Option | ggplot2 Equivalent | Default | Description |
|--------|-------------------|---------|-------------|
| `color` | `fill` | `'#FFFFFF'` | Box fill color (ggplot2 default: white). Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `alpha` | `alpha` | 1.0 | Transparency (0–1) |
| `width` | `width` | 0.9 | Box width as fraction of bandwidth |
| `stroke` | `colour` | `'#333333'` | Base border/line color |
| `strokeWidth` | `linewidth` | 0.5 | Base line width |
| `boxCoef` | `coef` | 1.5 | Whisker length as IQR multiplier. `Infinity` = full range. |
| `boxNotch` | `notch` | `false` | Show notched box (confidence interval around median) |
| `boxNotchWidth` | `notchwidth` | 0.5 | Notch width relative to box width |
| `boxVarWidth` | `varwidth` | `false` | Box width proportional to √n |
| `boxStapleWidth` | `staplewidth` | 0 | Whisker cap width (0 = no caps, like ggplot2 default) |
| `boxFatten` | `fatten` | 2 | Median line thickness multiplier |
| `boxOutlierShow` | `outliers` | `true` | Show outlier points |
| `boxOutlierShape` | `outlier.shape` | `'circle'` | Outlier point shape |
| `boxOutlierSize` | `outlier.size` | 1.5 | Outlier point size |
| `boxOutlierStroke` | `outlier.stroke` | 0.5 | Outlier border width |
| `boxOutlierColor` | `outlier.colour` | inherits | Outlier border color |
| `boxOutlierFill` | `outlier.fill` | inherits | Outlier fill color |
| `boxOutlierAlpha` | `outlier.alpha` | inherits | Outlier transparency |

**Per-component styling** (each falls back to base `stroke`/`strokeWidth`/`linetype`):

| Component | Color | Line Style | Line Width |
|-----------|-------|------------|------------|
| Box border | `boxBorderColor` | `boxBorderLineStyle` | `boxBorderLineWidth` |
| Whisker | `boxWhiskerColor` | `boxWhiskerLineStyle` | `boxWhiskerLineWidth` |
| Staple (cap) | `boxStapleColor` | `boxStapleLineStyle` | `boxStapleLineWidth` |
| Median line | `boxMedianColor` | `boxMedianLineStyle` | `boxMedianLineWidth` |

**stat_boxplot algorithm:**
- Q1, Q2 (median), Q3 via type-7 quantiles (same as R default)
- IQR = Q3 − Q1
- Whisker bounds: Q1 − coef×IQR / Q3 + coef×IQR
- Whisker endpoints: most extreme data point still inside fence
- Outliers: values outside whisker range
- Notch: median ± 1.58 × IQR / √n

**Rendering order** (matches ggplot2, bottom → top):
1. Outlier points
2. Staple lines (only if stapleWidth > 0)
3. Whisker segments (two per box: lower + upper)
4. Box (rect or notched polygon)
5. Median line (fattened)

**Examples:**

```typescript
// Basic boxplot
ggpbi()
  .data(data)
  .aes({ x: 'category', y: 'value' })
  .geom('boxplot')
  .renderTo(el);

// Notched boxplot with whisker caps
.geom('boxplot', { boxNotch: true, boxStapleWidth: 0.5 })

// Variable width (wider = more data)
.geom('boxplot', { boxVarWidth: true })

// No outliers displayed
.geom('boxplot', { boxOutlierShow: false })

// Extended whiskers (3× IQR)
.geom('boxplot', { boxCoef: 3 })

// Full range whiskers (no outliers)
.geom('boxplot', { boxCoef: Infinity })

// Custom component colors
.geom('boxplot', {
  boxBorderColor: '#333',
  boxWhiskerColor: '#666',
  boxMedianColor: 'red',
  boxStapleColor: '#666',
})

// Dodged boxplots (color groups side by side)
ggpbi()
  .data(data)
  .aes({ x: 'category', y: 'value', color: 'group' })
  .geom('boxplot')
  .renderTo(el);
```

**Power BI Format Pane:**

The Boxplot card appears in the Format Pane with these essential settings:
- Whisker length (IQR ×), Notch, Notch width, Variable width
- Staple width, Median line thickness
- Box width, Fill color
- Show outliers, Outlier size, Outlier shape

### `violin` — Violin Plot

Mirrored density per category, like ggplot2's `geom_violin()` /
`stat_ydensity()`. Needs a categorical `x` and a numeric `y`:

```typescript
ggpbi()
  .data(data)
  .aes({ x: 'group', y: 'value' })
  .geom('violin')
  .renderTo(el);

// Classic combo: violin + jittered raw points
.geom('violin')
.geom('point', { position: 'jitter', jitterWidth: 0.2, alpha: 0.5 })

// Every violin spans the full width (ggplot2 scale = "width")
.geom('violin', { violinScale: 'width' })
```

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `violinScale` | `scale` | `'area'` | `'area'` = equal areas, `'count'` = area ∝ n, `'width'` = full width each |
| `bw` | `bw` | Silverman per group | Fixed kernel bandwidth |
| `adjust` | `adjust` | `1` | Bandwidth multiplier |
| `n` | `n` | `512` | KDE evaluation points along y |
| `trim` | `trim` | `true` | Clip each violin to its group's data range |
| `width` | `width` | `0.9` | Violin width as fraction of the band |
| `fill` | `fill` | `'#FFFFFF'` | Fill when no colour aesthetic is mapped (colour-mapped groups use the palette and dodge side by side) |
| `stroke` | `colour` | `#333333` | Outline colour |
| `strokeWidth` | `linewidth` | `0.5` | Outline width in px |
| `alpha` | `alpha` | `1` | Opacity |

The density estimate is the same Gaussian KDE as [`density`](#density--kernel-density-estimate);
groups with fewer than 2 observations are skipped with a console warning.

**Power BI:** layer type **Violin**, plus the **Distribution
(Density / Violin)** card for smoothing (`adjust`), trimming and width
scaling. The card has separate trim toggles because the ggplot2 defaults
differ: *Trim violin to data range* is **on** (untrimmed tails extend
3 bandwidths past min/max and get clipped at the panel edge), *Trim
density to data range* is off. The classic combo — violin with jittered
raw points on top — is Layer 1 `violin` + Layer 2 `point` with Position
`jitter`.

### `histogram` — Histogram

```typescript
ggpbi()
  .data(measurements)
  .aes({ x: 'height' })
  .geom('histogram', { bins: 20 })
  .renderTo(el);
```

Bins continuous data into equal-width intervals and counts observations per bin.
Matches ggplot2 `geom_histogram()` / `stat_bin()` exactly.

**stat_bin:** Automatically bins data — no pre-aggregation needed. Just map a numeric field to `x`.
Height defaults to count; density and normalized variants are available as computed variables.

> **Power BI:** put a unique field (an ID or date column) into the
> **Detail** well alongside X. Power BI collapses rows that share the
> same field values *before* the visual sees them, so without a row
> identity the histogram counts **distinct X values** per bin instead of
> rows — for one-decimal data that caps every bar at 10.

```typescript
// Basic histogram (30 bins, default)
ggpbi()
  .data(data)
  .aes({ x: 'value' })
  .geom('histogram')
  .renderTo(el);

// Custom bin width
ggpbi()
  .data(data)
  .aes({ x: 'value' })
  .geom('histogram', { binwidth: 5 })
  .renderTo(el);

// Explicit breaks
ggpbi()
  .data(data)
  .aes({ x: 'value' })
  .geom('histogram', { breaks: [0, 10, 20, 50, 100] })
  .renderTo(el);

// Stacked histogram with color grouping
ggpbi()
  .data(data)
  .aes({ x: 'value', color: 'group' })
  .geom('histogram', { bins: 15, position: 'stack' })
  .renderTo(el);

// Dodged histogram (side by side)
ggpbi()
  .data(data)
  .aes({ x: 'value', color: 'group' })
  .geom('histogram', { bins: 15, position: 'dodge' })
  .renderTo(el);

// Horizontal histogram: map only y, the bins run up the y axis
ggpbi()
  .data(data)
  .aes({ y: 'value' })
  .geom('histogram', { bins: 15, orientation: 'y' })
  .renderTo(el);

// One histogram per group, bins shared across the panels
ggpbi()
  .data(data)
  .aes({ x: 'value' })
  .geom('histogram', { binwidth: 5 })
  .facet({ wrap: 'group' })
  .renderTo(el);
```

**In facets** each panel bins and counts its own rows, over the same
breaks: with ggplot2's default fixed scales the bins span the range of all
panels, so the bars line up from panel to panel. With `freeX: true`
(`freeY: true` for a horizontal histogram) each panel bins its own range
instead, like ggplot2's `scales = "free_x"`.

**All parameters match ggplot2 `geom_histogram()` / `stat_bin()`:**

| Option | ggplot2 Equivalent | Default | Description |
|--------|-------------------|---------|-------------|
| `bins` | `bins` | 30 | Number of bins |
| `binwidth` | `binwidth` | — | Bin width in data units (overrides `bins`) |
| `breaks` | `breaks` | — | Explicit break points (overrides `bins` and `binwidth`) |
| `center` | `center` | — | Center of one bin (aligns bins) |
| `boundary` | `boundary` | — | Boundary between two bins (aligns bins). Unset: ggplot2's default alignment, see below |
| `closed` | `closed` | `'right'` | Which side is closed: `'right'` = (a,b], `'left'` = [a,b) |
| `pad` | `pad` | `false` | Add zero-count bins at range boundaries |
| `drop` | `drop` | `'none'` | Empty-bin handling: `'none'`, `'all'`, or `'extremes'` |
| `yAxis` | `after_stat(...)` | `'count'` | Y statistic: `'count'`, `'density'`, `'ncount'`, or `'ndensity'` |
| `alpha` | `alpha` | 0.85 | Transparency (0–1) |
| `color` | `fill` | `#4682B4` | Fill color. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `position` | `position` | `'stack'` | `'stack'`, `'dodge'`, `'dodge2'`, `'fill'`, `'identity'` |
| `stroke` | `colour` | `'#333333'` | Border color |
| `strokeWidth` | `linewidth` | 0.5 | Border width in px |
| `linetype` | `linetype` | `'solid'` | Border style |
| `orientation` | `orientation` | `'x'` | `'x'` (vertical) or `'y'` (horizontal: map only `y`, the count goes to x) |
| `naRm` | `na.rm` | `false` | Silently remove NA values |

**Binning priority** (matches ggplot2): `breaks` > `binwidth` > `bins`.

**Bin edges** (match ggplot2's `bin_breaks_bins()` and `bin_breaks_width()`):

- With `bins`, the width is `(max - min) / (bins - 1)`: the first bin is
  centred on the minimum, the last on the maximum. `bins: 5` on the values
  1–10 gives edges −0.125, 2.125, 4.375, 6.625, 8.875, 11.125. With a
  `boundary` on whose grid the minimum or maximum lies, the width becomes
  `(max - min) / bins` instead, so there are still `bins` bins.
- With `binwidth` and neither `boundary` nor `center`, the edges sit at odd
  multiples of half the width (ggplot2's default `boundary = width / 2`):
  `binwidth: 2` on 1–10 gives 1, 3, 5, 7, 9, 11. Set `boundary: 0` for
  edges at 0, 2, 4, …
- The last bin ends at the first edge at or past the maximum: a maximum on
  an edge closes the last bin rather than opening an empty one.
- Setting both `boundary` and `center` is an error in ggplot2; ggpbi uses
  `center`.

**Computed variables** (available in stat_bin output):

| Variable | Description |
|----------|-------------|
| `count` | Number of observations in bin |
| `density` | count / (total × width) — integrates to 1 |
| `ncount` | count / max(count) — normalized to [0, 1] |
| `ndensity` | density / max(density) — normalized to [0, 1] |
| `width` | Bin width |
| `x` | Bin midpoint |
| `xmin` | Left bin edge |
| `xmax` | Right bin edge |

**Auto-detection:** When you map only a numeric field to `x` (no `y`), ggpbi automatically
picks `histogram` (like ggplot2's `qplot(x)` behavior).

**Power BI Format Pane:**

The Histogram card appears in the Format Pane with these settings:
- Number of bins, Bin width, Boundary, Center — 0 in Boundary or Center
  means "not set" (ggplot2's default alignment). For edges on multiples of
  the bin width, enter the bin width itself as Boundary: Bin width 5 with
  Boundary 5 gives edges 0, 5, 10, …
- Closed side (right/left), Pad with empty bins, Drop empty bins
- Y-axis statistic
- Fill color

### `smooth` — Smoothed Conditional Means

Adds a smoothing line with optional confidence band.
Matches ggplot2 `geom_smooth()` / `stat_smooth()`.

```typescript
// Scatter + smooth (most common use case)
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y' })
  .geom('point', { alpha: 0.5 })
  .geom('smooth')
  .renderTo(el);

// Linear regression without confidence band
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y' })
  .geom('smooth', { method: 'lm', se: false, color: '#E66C37' })
  .renderTo(el);

// LOESS with custom span
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y' })
  .geom('smooth', { method: 'loess', span: 0.5 })
  .renderTo(el);

// Grouped smooth (one curve per color group)
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y', color: 'group' })
  .geom('point', { alpha: 0.3 })
  .geom('smooth')
  .renderTo(el);
```

**All parameters match ggplot2 `geom_smooth()` / `stat_smooth()`:**

| Option | ggplot2 Equivalent | Default | Description |
|--------|-------------------|---------|-------------|
| `method` | `method` | `'auto'` | `'auto'`, `'loess'`, `'lm'`, or `'movingAverage'` |
| `se` | `se` | `true` | Show confidence band |
| `level` | `level` | `0.95` | Confidence level (0–1) |
| `span` | `span` | `0.75` | LOESS smoothing parameter (0–1, smaller = more detail) |
| `n` | `n` | `80` | Number of evaluation points along x |
| `fullrange` | `fullrange` | `false` | Extend smooth to full axis range |
| `color` | `colour` | `'#3366FF'` | Line color. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `fill` | `fill` | same as color | Confidence band fill color |
| `fillAlpha` | `alpha` | `0.4` | Band transparency (0–1) |
| `lineWidth` | `linewidth` | `2` | Line width in px (ggplot2: 2× base) |
| `linetype` | `linetype` | `'solid'` | Line style |
| `window` | — | `5` | Window size (only for `movingAverage`) |

**Method auto-detection** (matches ggplot2):
- < 1000 observations → `loess`
- ≥ 1000 observations → `lm`

**Methods:**

| Method | Description |
|--------|-------------|
| `loess` | Local polynomial regression (tricube weighting, like R's `loess()`) |
| `lm` | Ordinary Least Squares linear regression with t-distribution confidence bands |
| `movingAverage` | Centered rolling window average (Power BI extension, not in ggplot2) |

**Rendering** (matches ggplot2 `draw_group`):
1. Confidence ribbon — filled area, no border, semi-transparent (alpha=0.4)
2. Smooth line — fully opaque, drawn on top of ribbon

### `density` — Kernel Density Estimate

Smooth distribution curve, like ggplot2's `geom_density()`. Only needs an
`x` mapping — the y axis becomes the estimated density:

```typescript
ggpbi()
  .data(data)
  .aes({ x: 'value' })
  .geom('density')
  .renderTo(el);

// One curve per group, filled with the group colour
ggpbi()
  .data(data)
  .aes({ x: 'value', color: 'species' })
  .geom('density', { fill: true })
  .renderTo(el);

// Smoother / wigglier curves
.geom('density', { adjust: 2 })     // double bandwidth
.geom('density', { bw: 0.5 })       // fixed bandwidth
```

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `bw` | `bw` | Silverman (R `bw.nrd0`) | Fixed kernel bandwidth |
| `adjust` | `adjust` | `1` | Bandwidth multiplier — `0.5` wigglier, `2` smoother |
| `n` | `n` | `512` | Evaluation points along x |
| `trim` | `trim` | `false` | Clip the curve to the data range instead of extending by 3·bw |
| `fill` | `fill` | — | `true` = fill with the line/group colour, string = explicit colour |
| `fillAlpha` | `alpha` | `0.3` | Fill opacity when `fill` is enabled |
| `color` | `colour` | steel blue | Line colour (per group when colour-mapped and none is set). Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `size` | `linewidth` | `2` | Line width in px |
| `linetype` | `linetype` | `'solid'` | All 6 ggplot2 linetypes |

The estimate uses a Gaussian kernel; groups with fewer than 2 observations
are skipped with a console warning, like ggplot2.

**Power BI:** layer type **Density**, plus the **Distribution
(Density / Violin)** card for smoothing (`adjust`), trimming (*Trim
density to data range*, off by default like ggplot2) and the fill under
the curve.

### `hline` / `vline` / `abline` — Reference Lines

Lines across the whole panel, like ggplot2's `geom_hline()`,
`geom_vline()` and `geom_abline()`. `hline` and `vline` come in ggplot2's
two forms:

- **At a fixed position** — `yintercept` / `xintercept` as an option. The
  rows play no part: the same line(s) in every panel, an overlay on any
  chart.
- **From the data** — the `yintercept` / `xintercept` aesthetic on the
  layer, ggplot2 `geom_hline(aes(yintercept = target))`. One line per
  row with a value, so the line is a layer like any other: facets split
  it (a target per facet), and a layer whose rows exist in one facet only
  draws its line there alone.

```typescript
// Horizontal target line on a bar chart
ggpbi()
  .data(data)
  .aes({ x: 'month', y: 'revenue' })
  .geom('col')
  .geom('hline', { yintercept: 10000, linetype: 'dashed', color: 'red' })
  .renderTo(el);

// Several intercepts at once
.geom('hline', { yintercept: [8, 12] })

// Vertical line — Date values work on time axes
.geom('vline', { xintercept: new Date('2024-01-01') })

// A year separator on a category axis: a number counts levels, so 3.5
// falls between the 3rd and the 4th month (ggplot2 geom_vline(xintercept = 3.5))
.geom('vline', { xintercept: 3.5 })

// From the data: each region's own target, one line per facet
ggpbi()
  .data(data)                        // rows: region, month, revenue, target
  .aes({ x: 'month', y: 'revenue' })
  .geom('col')
  .layer({ geom: { type: 'hline', linetype: 'dashed' }, aes: { yintercept: 'target' } })
  .facet({ wrap: 'region' })
  .renderTo(el);

// A zero line in one facet only: the layer keeps that facet's rows
// (ggplot2: geom_vline(data = ~ subset(.x, column == "ΔPL bar"), aes(xintercept = zero)))
.layer({ geom: { type: 'vline', filter: d => d.column === 'ΔPL bar' }, aes: { xintercept: 'zero' } })

// Diagonal y = intercept + slope · x (continuous scales only)
.geom('abline', { slope: 1, intercept: 0, linetype: 'dotted' })
```

`.geom('vline', { aes: { xintercept: 'zero' } })` is the same layer as
`.layer({ geom: { type: 'vline' }, aes: { xintercept: 'zero' } })` — the
spelling the code view writes.

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `yintercept` | `yintercept` | — | `hline` only: fixed y position(s) — number or array |
| `xintercept` | `xintercept` | — | `vline` only: fixed x position(s) — number, Date, or array; on a category axis a number counts levels (`3.5` between the 3rd and 4th) |
| `aes: { yintercept }` | `aes(yintercept =)` | — | `hline` only: the field holding the y position, one line per row |
| `aes: { xintercept }` | `aes(xintercept =)` | — | `vline` only: the field holding the x position, one line per row |
| `slope` | `slope` | `1` | `abline` only: slope of the line |
| `intercept` | `intercept` | `0` | `abline` only: y value at x = 0 |
| `color` | `colour` | `#333333` | Line colour |
| `size` | `linewidth` | `1` | Line width in px |
| `linetype` | `linetype` | `'solid'` | All 6 ggplot2 linetypes |
| `alpha` | `alpha` | `1` | Opacity |
| `naRm` | `na.rm` | `false` | Aesthetic form: drop rows without a value silently instead of with a console warning |

Behaviour notes:

- **Lines from the data** (the aesthetic): rows without a value draw
  nothing ("removed N rows containing non-finite values (geom_vline)" in
  the console, as other geoms). Identical positions in a panel draw one
  line — ggplot2's `GeomVline` also draws `unique()` rows, so ten rows at
  0 are one line, not ten stacked ones. The field **trains the position
  scale**, as in ggplot2 (`xintercept` is one of its x aesthetics): a
  target above every bar widens the axis to show it, per panel with free
  scales. On a category axis a text value that is one of the axis levels
  sits in the middle of its band, and a number counts levels as in
  ggplot2: `1` is the middle of the first band, `3.5` the gap between the
  third and the fourth. The colour stays the
  layer's — the plot's `color` field does not apply (ggplot2's reference
  lines do not inherit the plot's aesthetics), and there is no per-row
  colour.
- If both are given, the fixed position wins (ggplot2 ignores the mapping
  then).
- **Fixed positions** do **not** affect the axis limits: an intercept
  outside the data range is clipped by the panel. ggplot2 does train on
  them (`geom_hline(yintercept = 50)` widens the axis to 50); ggpbi keeps
  its old behaviour so saved reports do not change — use the aesthetic, or
  a `blank` layer, to widen the axis. On a band (category) axis a number
  counts levels, as in ggplot2: level k sits at k, so `xintercept = 3.5`
  draws between the third and the fourth category — the year
  separator between December and January — and positions past the ends
  extrapolate (the panel clips them). `abline` on a category axis draws
  nothing.
- Reference lines are not selectable and show no tooltip.

**Power BI — a line from a field:** layer type **Vertical line** draws at
the layer's **X field** (General → X field; Auto = the first X measure),
**Horizontal line** at its **Y field**. Colour, transparency, size (the
width) and line type come from the layer card. A measure that is blank
where no line belongs gives a line in some facets only — the
[table with a bar column](gallery.md#table-with-a-bar-column-facets-as-columns)
draws its zero line with `Table zero line = IF(SELECTEDVALUE('regionTable'[column]) = "ΔPL bar", 0)`
in X field 4. To try it: put a category in Y, two measures in X, Layer 1
Point, Layer 2 Vertical line with X field 2 — one line per distinct value
of the second measure. The code view writes the layer as
`geom_vline(aes(xintercept = <field>))` / `.geom('vline', { aes: { xintercept: '<field>' } })`
and reads it back.

**Power BI — lines at fixed positions:** the **Reference Lines** card — an overlay that does *not*
consume one of the three layer slots. Enter positions as numbers or the
keywords `mean` / `median` (also `avg`), computed from the mapped X/Y
values, so "show the average" needs no DAX measure:

| Field | Example | Result |
|-------|---------|--------|
| Horizontal line(s) at | `mean` | one line at the average of the Y values |
| Horizontal line(s) at | `mean, 30` | average **and** a fixed line at 30 |
| Vertical line(s) at | `median` | one line at the median of the X values |

Unparsable entries are skipped rather than failing the render; colour,
line type and width apply to all reference lines. On a category X axis a
number counts categories: **Vertical line(s) at** `3.5` separates the
third from the fourth month — a year separator (set Line type *Solid*
and a dark colour for the business-chart look).

### `segment` — Line Segments (geom_segment)

Straight segments from `(x, y)` to `(xend, yend)` — the mapped-data
counterpart to reference lines, and the natural geom for dumbbells built
from **pre-aggregated data** ([gallery](gallery.md#dumbbell-from-pre-aggregated-data-geom_segment)):

```typescript
// One row per group with lo/hi columns (in Power BI: DAX measures)
ggpbi()
  .data(stats) // { category, lo, hi }
  .aes({ x: 'lo', y: 'category', xend: 'hi' })
  .geom('segment', { color: '#C8D0D9', size: 2 })
  .geom('point', { size: 5 })                      // dot at lo
  .geom('point', { aes: { x: 'hi' }, size: 5 })    // dot at hi
  .renderTo(el);
```

A missing `xend`/`yend` falls back to the start value, so mapping only
`xend` draws horizontal segments and only `yend` vertical ones. Segment
ends **extend the axis domain** — a segment to `xend` never leaves the
panel. Arrows work exactly like `line` (`arrowShow`, `arrowEnds`,
`arrowType`, `arrowLength`, `arrowAngle`):

```typescript
// Flow arrows from (x,y) to (xend,yend)
.geom('segment', { arrowShow: true, arrowType: 'closed' })
```

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `color` | `colour` | `#333333` | Segment colour; without it `aes.color` colours each segment. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `size` | `linewidth` | `2` | Line width in px |
| `linetype` | `linetype` | `'solid'` | All 6 ggplot2 linetypes |
| `alpha` | `alpha` | `1` | Opacity |
| `arrowShow` … | `arrow` | `false` | Same arrow options as `line` |

**Power BI:** set a layer to **Segment** and drag a second measure into the
well: X well → `x1` (start) and `x2` (end) for horizontal segments; two Y
measures → `y1`/`y2` for vertical ones.

### `pointrange` — Point with Range (geom_pointrange)

A midpoint dot plus a range line — the classic mean-with-error-bars mark
([gallery](gallery.md#point-range-mean--sd)). Vertical with `ymin`/`ymax`,
horizontal with `xmin`/`xmax`; the range bounds extend the axis domain:

```typescript
ggpbi()
  .data(stats) // { cyl, mean, lo, hi } — pre-computed (in Power BI: DAX)
  .aes({ x: 'cyl', y: 'mean', ymin: 'lo', ymax: 'hi' })
  .geom('pointrange', { size: 1.5 })
  .scale({ x: 'category' })
  .renderTo(el);
```

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `size` | `linewidth` | `1` | Range-line width in px |
| `fatten` | `fatten` | `4` | Dot radius = `size * fatten` |
| `shape` | `shape` | `'circle'` | Midpoint shape |
| `color` | `colour` | `#333333` | Colour; without it `aes.color` colours each mark. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `alpha` | `alpha` | `1` | Opacity |

Rows without range bounds draw only the dot. There is no `stat_summary`
yet — the centre and bounds must exist in the data (see the
[roadmap](roadmap.md), #213).

**Power BI:** layer type **Point range** with three measures — Y well
`y1` = centre, `y2` = min, `y3` = max (vertical), or the same in the X
well for the horizontal version.

**Model or visual?** These two geoms are the model-first counterpart to the
[per-layer filter](#per-layer-filter--dumbbell-charts). The rule of thumb
ggpbi follows: **computations that create new numbers belong in the model
(DAX), selecting and emphasising rows belongs in the visual, and statistics
tied to the drawn geometry (count, bin, boxplot, density, smooth) live in
the visual like ggplot2 stats.** For a DAX-first dumbbell compute per group

```dax
Lowest share  = MINX ( VALUES ( Product[Name] ), [Share %] )
Highest share = MAXX ( VALUES ( Product[Name] ), [Share %] )
```

and connect the two measures with a `segment` layer — the filter-based
dumbbell computes the same ends in the visual from row-level data. Both
respond to slicers; the DAX way scales better (the visual only receives
one row per group), the filter way needs no model work.

### `linerange` / `errorbar` / `crossbar` — Intervals (geom_linerange, geom_errorbar, geom_crossbar)

The close relatives of `pointrange`: the same `ymin`/`ymax` (or
`xmin`/`xmax`) without the dot.

- `linerange` draws the range line alone.
- `errorbar` adds caps at both ends.
- `crossbar` draws a box from `ymin` to `ymax` with a middle line at `y`.

Caps and boxes are as wide as a bar of the same `width`, so an error bar
or a crossbar sits exactly over a bar.

```typescript
// Mean with lower and upper bound per group — in Power BI three measures
ggpbi()
  .data(stats) // { g, mean, lo, hi }
  .aes({ x: 'g', y: 'mean', ymin: 'lo', ymax: 'hi' })
  .geom('col', { alpha: 0.4 })
  .geom('errorbar', { width: 0.3 })
  .renderTo(el);
```

**A waterfall** is a crossbar without middle line or outline. Each
step floats from its running total before the step (`start`) to the
one after it (`end`) and is filled by its kind
([gallery](gallery.md#waterfall-from-yminymax-geom_crossbar)):

```typescript
ggpbi()
  .data(bridge) // invented: { step, start, end, kind }
  .aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end', fill: 'kind' })
  .geom('crossbar', { width: 0.6, fatten: 0, size: 0 })
  .scale({ fill: { values: { total: '#404040', up: '#8CB400', down: '#E0301E' } } })
  .renderTo(el);
```

The cumulation belongs in the data or the model: in R
`end = cumsum(delta)` and `start = lag(end, default = 0)`, with the
totals on zero; in Power BI a running-total measure. ggpbi has no
waterfall stat and no `geom_waterfall`.

| Option | ggplot2 | Default | Description |
|--------|---------|---------|-------------|
| `width` | `width` | `0.9` | Cap / box width as a fraction of the band (of the x resolution on a continuous axis) |
| `size` | `linewidth` | `1` (`0.5` crossbar) | Line width in px; crossbar: outline width, `0` = no outline |
| `fatten` | `fatten` | `2.5` | Crossbar only: middle line = `size * fatten`; `0` = no middle line |
| `fill` | `fill` | none | Crossbar only: box colour without a fill aesthetic (ggplot2 `fill = NA`) |
| `color` | `colour` | `#4682B4` | Line / outline colour; without it `aes.color` colours each interval. Set on the layer, it wins over a Color mapping (ggplot2: a parameter overrides the aesthetic) |
| `linetype` | `linetype` | `'solid'` | Dash style |
| `patternAngle`, `patternSpacing`, `patternDensity`, `patternColour` | ggpattern `pattern_*` | 45, 6, 0.35, ink | Crossbar only: stripes for the `pattern` aesthetic over the box — see [Fill Patterns](#fill-patterns-scale_pattern_manual) |

Rows without both bounds are skipped. Dodging error bars over grouped
bars (`position_dodge()`) is not supported yet (#213).

**Power BI:** layer type **Line range**, **Error bar** or **Crossbar**.

- **Three measures** in Y: `y1` = middle, `y2` = min, `y3` = max (as
  Point range).
- **Two measures:** min and max. A crossbar then floats without a middle
  line, which is the waterfall step.
- The same in the X well gives the horizontal version.
- A crossbar's layer colour paints the box; the **Fill** well colours it
  by level instead.
- **Size** sets the crossbar's outline width; 0 means no outline.

### `blank` — Scale Only (geom_blank)

Draws nothing. Its values still train the scales, so the axes reach
them. ggplot2's `expand_limits()` is this layer under another name: a
blank layer with its own `y` widens the y axis, one with its own `x` the
x axis (horizontal bars, or `expand_limits(x = 0)` with a field that is 0
in every row).
The use: several charts sharing one value scale (see
[Same Scale Across Visuals](#same-scale-across-visuals)).

```typescript
ggpbi()
  .data(units) // invented: { month, north, south, scaleMax }
  .aes({ x: 'month', y: 'south' })
  .geom('col')
  .layer({ geom: { type: 'blank' }, aes: { y: 'scaleMax' } })
  .renderTo(el);
```

A blank layer has no marks, tooltips, selection or legend keys and is
left out of the chart description. A blank value only widens a scale;
to narrow one, set limits. The code views show the layer as
`geom_blank()` / `.geom('blank')` without its own `aes()`: per-layer
`aes()` is not in the code views yet.

**Power BI:** layer type **Blank (scale only)**, pointed at a Y field
with *Y field*, or at an X measure with *X field*.

### Combining Multiple Layers

This is the core of the Grammar of Graphics — layers are independent:

```typescript
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y' })
  .geom('area', { alpha: 0.2 })    // area in background
  .geom('line', { color: 'red' })  // line on top
  .geom('point', { size: 6 })      // points on top of that
  .renderTo(el);
```

**Each layer can map its own position**, like ggplot2's
`geom_text(aes(x = ...))`. A scale trains on every field mapped to its
axis, the plot's and each layer's — on x as on y, with or without
facets. A position only the layers map is fine: the first layer's field
types the axis.

```typescript
// ggplot(tbl, aes(y = region)) + geom_text(aes(x = x, label = label)) +
//   geom_col(aes(x = bar), orientation = "y")
ggpbi()
  .data(tbl)                       // invented long table: region, x, label, bar
  .aes({ y: 'region' })
  .geom('text', { aes: { x: 'x', label: 'label' } })
  .geom('col', { aes: { x: 'bar' }, orientation: 'y' })
  .renderTo(el);
```

A layer draws the rows where its own position is present, so a long
table can hold rows for each layer. Bar orientation is inferred per
layer: a bar layer with its own continuous x on a discrete y turns
horizontal without `orientation`. The code views do not show a layer's
own `aes()` yet (see [`blank`](#blank--scale-only-geom_blank)) — except a
reference line's position, `geom_vline(aes(xintercept = …))`, without
which the line would have none.

**Power BI:** each layer picks its Y with **Y field** and its X with
**X field** (General group): with up to four measures in the X well,
*1. X field* … *4. X field* give the layer that measure as its x; *Auto*
keeps the first. The table with a bar column
([gallery](gallery.md#table-with-a-bar-column-facets-as-columns)) puts
four X measures in: the text position (layer 1, Auto), the variance
(the bar layer, X field 2), a zero (a blank layer, X field 3) and the
zero line (a Vertical line layer, X field 4).

**Colour per layer**, the ggplot2 way:

- **A colour mapped on one layer** gets a scale of its own, with
  `.scale({ color: { values } })` and a legend, while the other layers
  stay unmapped — `geom_text(aes(colour = series))` on stacked bars:
  white values in the dark segments, dark ones in the light segments,
  and no outline on the bars (which a plot-wide Color mapping would
  draw). Where the plot maps Color itself, its field trains the scale.
- **A colour set on a layer wins over the mapping**, on every geom:
  `geom_point(colour = "grey20")` draws grey points whatever
  `aes(colour = …)` says; on bars the set colour fills over Fill and
  Color, like `geom_col(fill = "grey")`.

```typescript
// revenueMix is invented data: period, series, value
ggpbi()
  .data(revenueMix)
  .aes({ x: 'period', y: 'value', fill: 'series' })
  .geom('col', { alpha: 1 })
  .layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5 },
    aes: { label: 'value', color: 'series' } })                // geom_text(aes(colour = series))
  .scale({ fill: { values: { Hardware: '#404040', Services: '#666666', Licences: '#C0C0C0' } },
           color: { values: { Hardware: '#FFFFFF', Services: '#FFFFFF', Licences: '#333333' } } })
  .renderTo(el);
```

**Power BI:** the Color and Fill wells map for the whole visual (a
mapping on one layer only exists in code). A layer's own **Color**
picker wins over both wells for that layer — the way to keep a layer
out of the Color mapping, for example dark pin heads over pins coloured
by sign.

### Per-Layer Filter — Dumbbell Charts

Every geom accepts a `filter` option — ggplot2's layer-local
`data = subset(...)`. It restricts **this layer's rows only**; scales, stats
and all other layers still see the full data, so the axes don't shrink.

| Value | Meaning |
|-------|---------|
| function | Keep the rows it returns `true` for (JS API only) |
| `'min'` | Per discrete-axis group, keep the row with the **lowest** value on the continuous axis |
| `'max'` | …the **highest** value |
| `'extremes'` | Both ends — a dumbbell's two dots in one layer |

The group axis is whichever axis is discrete (ordinal/category); with two
continuous axes, rows group by the `group`/`color` aesthetic instead. Rows
with NA on the value axis never win.

The classic use is a **dumbbell chart** — best and worst value per category
([gallery](gallery.md#dumbbell--min-and-max-per-category)):

```typescript
ggpbi()
  .data(shares) // { category, product, share } — many products per category
  .aes({ x: 'share', y: 'category', label: 'product' })
  .geom('line', { color: '#C8D0D9', size: 2 })                    // segment min → max
  .geom('point', { filter: 'min', color: '#4E79A7', size: 5 })    // lowest
  .geom('point', { filter: 'max', color: '#F28E2B', size: 5 })    // highest
  .geom('text', { filter: 'min', repel: true, color: '#4E79A7', labelTemplate: '{label} {x:.1%}' })
  .geom('text', { filter: 'max', repel: true, color: '#F28E2B', labelTemplate: '{label} {x:.1%}' })
  .scale({ x: { labels: 'percent' } })
  .renderTo(el);
```

The line layer needs no filter: with a categorical y, lines connect all rows
of a category sorted by x — visually the min→max segment.

**Power BI:** each layer card has a **Filter rows** dropdown (All rows / Min /
Max / Extremes) in Position & Layout. With the three available layers use:
Layer 1 `line`, Layer 2 `point` + Filter rows `Extremes`, Layer 3 `text` +
Filter rows `Extremes` + Repel labels + a Label template like
`{label} {x:.1%}`. Try it: field with the category → Y, measure → X, name
field → Label.

---

## Scales

Scales are automatically detected:

| Data Type | Detected Scale |
|-----------|---------------|
| `number` | `linear` |
| `string` | `ordinal` |
| `Date` | `time` |

### Expand (ggplot2 behavior)

- **Continuous axes** (linear, log, sqrt, time): 5% padding on each side (like ggplot2 `expansion(mult = 0.05)`), widened where a mark needs more room — a point's radius, a line's cap, half a bar, a text label
- **A single value** (all data at one x, or a free facet panel with one value) has no range to take 5 % of. As in ggplot2 (`scales::expand_range(zero_width = 1)`) the axis spans the value ± 0.05 — `1` gives `0.95 … 1.05`, `0` gives `−0.05 … 0.05` — so the value sits in the middle of the panel. To pin it to an edge, widen the scale with a [blank layer](#blank--scale-only-geom_blank) (`expand_limits()`)
- **Discrete axes** (ordinal, category): outer padding via `d3.scaleBand()` (like ggplot2 `expansion(add = 0.6)`)

This ensures data points and bars never sit directly on the axis line. It happens automatically — no code needed.

Because the room depends on the marks, a line chart and a bar chart over
the same dates map them to slightly different pixels. The x scale's
`expand` (ggplot2 `scale_x_*(expand =)`) replaces that with a fixed rule:

| `expand` | ggplot2 | Continuous x | Category x |
|----------|---------|--------------|------------|
| `'auto'` (default) | `expansion(mult = 0.05)`, plus room for marks | as above | as above |
| `'halfStep'` | `expansion(add = resolution(x) / 2)` | half the smallest gap between x values on each side — the room a bar takes | bands split the width evenly, centres at (i + ½) of a share |
| `'none'` | `expansion(0)` | first and last value on the panel edges | first and last category centred on the panel edges |

```typescript
.scale({ x: { expand: 'halfStep' } })   // Format Pane: X Axis → Expand → Half a step
```

`'halfStep'` and `'none'` depend only on the data range and the panel
width. With `'none'`, marks at the ends are cut at the panel edge (half a
point, half a bar). `min`/`max` limits still win. Only the x axis takes
`expand` for now.

### Panel Clipping (ggplot2 behavior)

Geom elements are clipped to the panel area (the grey background rectangle), matching ggplot2's default `panel.clip = TRUE`. Points, bars, and other marks that would extend beyond the panel boundary are cut off at the edge. This prevents overflow into axis labels or margins.

### Size Scale (ggplot2 `scale_size()`)

When using `aes({ size: 'fieldName' })`, data values are mapped to pixel
radii the way ggplot2's `scale_size()` does: **by area, not by radius**.
The value is normalised to `[0, 1]`, the square root taken, and the result
mapped into a radius range of **2–12 px**.

- **Area proportional to the value** — twice the value draws twice the
  ink, which is how the eye reads a bubble. A linear radius map instead
  makes big values shout (area grows with r²) and crushes the small ones
  together: on `mtcars` `hp` it left 17 of 32 cars below r = 2.5, which
  reads as "all bubbles the same size".
- **Wider range than ggplot2's `c(1, 6)`** — those are millimetres on a
  7-inch device, these are pixels. With a default point radius of 4, a
  bubble maximum of 6 was barely larger than an ordinary point.
- Sizes stay within a readable range regardless of the data magnitude.

**In Power BI:** drop a numeric field into the **Size** well — as a
measure or as a raw column, both bind. The mapped field always wins over
the layer's *Size* slider, which stays the size for marks with no size
mapping.

There is **no size legend yet**, so a bubble chart shows relative
magnitudes but no scale to read them against; put the value in the
tooltip meanwhile.

**Configuring discrete axes:**

```typescript
// More outer padding (bars further from edge)
.scale({ x: { paddingOuter: 1.0 } })

// More space between bars
.scale({ x: { paddingInner: 0.3 } })

// Both together
.scale({ x: { paddingInner: 0.2, paddingOuter: 0.8 } })
```

| Parameter | Default | Description |
|-----------|---------|-------------|
| `paddingInner` | 0.1 | Space between bars (fraction of step, like ggplot2 `width=0.9`) |
| `paddingOuter` | 0.5 | Outer padding (fraction of step, like ggplot2 `expansion(add=0.6)`) |

**Adjusting bar width:**

```typescript
// Narrower bars (60% of bandwidth)
.geom('bar', { width: 0.6 })

// Very narrow bars
.geom('bar', { width: 0.3 })
```

### Manual Overrides

```typescript
.scale({ x: 'time', y: 'log' })
```

### Manual Colour Scales (`scale_fill_manual()`)

`color` and `fill` take ggplot2's manual scale: a colour per level of
the mapped field, by name or by order.

```typescript
// Variances green or red by sign — sales is invented data
const variance = sales.map(d => ({ ...d, delta: d.ac - d.py, sign: d.ac >= d.py ? 'pos' : 'neg' }));
ggpbi()
  .data(variance)
  .aes({ x: 'month', y: 'delta', fill: 'sign' })
  .geom('col')
  .scale({ fill: { values: { pos: '#8CB400', neg: '#E0301E' } } })   // scale_fill_manual(values = c(pos = …, neg = …))
  .renderTo(el);

.scale({ color: { values: ['#404040', '#A6A6A6'] } })                // scale_colour_manual(values = c(…, …)), in level order
```

See it in the gallery: [Variance coloured by sign](gallery.md#variance-coloured-by-sign-scale_fill_manual).

- **Named values** pick by level, **unnamed values** by level order —
  the order the data delivers the levels, which is also the legend order.
- **Levels without a colour** are drawn grey50 (`#7F7F7F`), ggplot2's
  `na.value`. Without values the report palette colours the levels.
- **A logical field** (`true` / `false`) matches the names `TRUE` / `FALSE`,
  as in ggplot2.
- **Fill and Color on one bar:** `fill` fills, `color` draws the outline,
  as in ggplot2. With Color alone, Color still fills the bars.
- **Legends:** one guide per field. A Fill field other than the Color
  field gets its own guide below; one field in both shares a guide.
- **`lastFill`** stays the shortcut for one highlighted last bar
  (`aes(fill = month == max(month))` in ggplot2). It recolours the last
  bar after the Fill scale.

`fill` is used by bars (`bar`, `col`) for now; other geoms ignore it.
Continuous colour scales are not available yet.

**In Power BI:** a column, or a measure that returns a text such as
`IF([AC] - [PY] >= 0, "pos", "neg")`, in the **Fill** well; then
**Fill scale** → **Values** `pos = #8CB400, neg = #E0301E`. **Color
scale** → **Values** does the same for the Color well. Entries are
separated by commas, semicolons or line breaks; quotes around a name are
dropped (`'AC < PY' = #E0301E`). A numeric measure in Fill is read as
discrete levels, one colour per distinct value, not as a gradient.

| ggpbi | Format Pane | ggplot2 |
|-------|-------------|---------|
| `.aes({ fill: 'sign' })` | **Fill** well | `aes(fill = sign)` |
| `.scale({ fill: { values: { pos: '#8CB400' } } })` | Fill scale → **Values** `pos = #8CB400` | `scale_fill_manual(values = c(pos = "#8CB400"))` |
| `.scale({ color: { values: ['#404040'] } })` | Color scale → **Values** `#404040` | `scale_colour_manual(values = c("#404040"))` |

### Fill Patterns (`scale_pattern_manual()`)

`pattern` hatches bars by a field — ggplot2 itself has no pattern
aesthetic; ggpbi follows the de-facto extension, ggpattern. Business
charts (IBCS) mark a forecast with stripes, a plan with an outline and
the actual solid; outline and fill are ordinary colours, the stripes are
the pattern.

```typescript
// salesScenarios is invented: one row per month and scenario (AC, PL, FC),
// the plan in pl, actual or forecast in acfc
ggpbi()
  .data(salesScenarios)
  .aes({ x: 'month', y: 'acfc', fill: 'scenario', pattern: 'scenario' })
  .layer({ geom: { type: 'col', width: 0.55, position: 'nudge', nudgeX: -0.08, strokeWidth: 1, alpha: 1 }, aes: { y: 'pl' } })
  .layer({ geom: { type: 'col', width: 0.55, position: 'nudge', nudgeX: 0.08, strokeWidth: 1, alpha: 1 }, aes: { y: 'acfc' } })
  .scale({
    fill: { values: { AC: '#404040', PL: '#FFFFFF', FC: '#FFFFFF' } },   // scale_fill_manual()
    pattern: { values: { FC: 'stripe' } },                                // scale_pattern_manual(values = c(FC = "stripe"))
  })
  .theme(themeBusiness())
  .renderTo(el);
```

See it in the gallery: [Actual, plan and forecast](gallery.md#actual-plan-and-forecast-scale_pattern_manual).

- **Patterns:** `'none'`, `'stripe'`, `'crosshatch'`. Named values pick
  by level, unnamed values by level order; levels without a value, and
  unknown names, are drawn plain.
- **Without values** the levels take `none`, `stripe`, `crosshatch` in
  level order, then again — the first level stays plain. (ggpattern's
  own default starts with `stripe`.)
- **The bar keeps its fill** under the stripes: a white forecast bar is
  `fill` white plus `pattern` stripe. Stripes over a dark fill need a
  light `patternColour`.
- **Layer parameters:** `patternAngle` (degrees, counter-clockwise,
  default 45), `patternSpacing` (px between stripe centres, default 6),
  `patternDensity` (stripe width as a share of the spacing, default
  0.35), `patternColour` (default the theme's ink).
- **Legend:** one field in `fill` (or `color`) and `pattern` gives one
  guide whose keys show the pattern, outlined like the bars. A pattern
  field of its own gets a guide below the others (right-hand legend
  only).
- **Geoms:** bars (`bar`, `col`), stacked, dodged and nudged, and
  crossbars draw patterns. Areas and other geoms ignore `pattern` for
  now; with no bar or crossbar layer there is no pattern legend.
- **Selection:** unselected patterned bars fade like any other; in the
  grey style they turn plain grey and get their pattern back when the
  selection clears.

The pattern is an SVG `<pattern>` referenced by `fill="url(#…)"`, one
per combination of pattern, parameters and fill colour, with ids unique
on the page (several visuals on one report page do not collide).

**In Power BI:** a column, or a measure returning a text such as
`"FC"`, in the **Pattern** well; then **Pattern scale** → **Values**
`FC = stripe, PL = none`. The layer card's **Pattern** group (bar,
crossbar and auto layers) holds Pattern angle, spacing, density and
color. For the chart above: month in X, `pl` and `acfc` (Sum) in Y,
scenario in Fill **and** Pattern, two Bar layers with Width 0.55,
Position Nudge, Nudge X −0.08 / 0.08 and **Stroke width** 1 (the white
bars need an outline); Fill scale → Values
`AC = #404040, PL = #FFFFFF, FC = #FFFFFF`, Theme preset *Business charts*. Each
layer draws the rows where its own value is present. The demo report has
it on the page *Gallery: Business Charts (Scenarios)*.

**ggplot2 code view:** a bar layer is written as ggpattern's
`geom_col_pattern()` (`geom_bar_pattern()`, `geom_crossbar_pattern()`)
when a pattern is mapped or set, with `pattern_angle`,
`pattern_spacing`, `pattern_density`, `pattern_colour`, and the scale as
`scale_pattern_manual(values = c(FC = "stripe"))`; both are read back.
The values are ggpbi's: `pattern_spacing = 6` means 6 px, while
ggpattern counts spacing in fractions of the panel — paste into R and
the stripes look different.

| ggpbi | Format Pane | ggplot2 (ggpattern) |
|-------|-------------|---------|
| `.aes({ pattern: 'scenario' })` | **Pattern** well | `aes(pattern = scenario)` |
| `.scale({ pattern: { values: { FC: 'stripe' } } })` | Pattern scale → **Values** `FC = stripe` | `scale_pattern_manual(values = c(FC = "stripe"))` |
| `.geom('col', { patternAngle: 30 })` | Layer → Pattern → **Pattern angle** | `geom_col_pattern(pattern_angle = 30)` |
| `.geom('col', { patternSpacing: 8 })` | **Pattern spacing** | `pattern_spacing = 8` (px here) |
| `.geom('col', { patternDensity: 0.5 })` | **Pattern density** | `pattern_density = 0.5` |
| `.geom('col', { patternColour: '#000000' })` | **Pattern color** | `pattern_colour = "#000000"` |

### Axis Limits

Set axis limits manually — like `scale_x_continuous(limits = ...)` in ggplot2:

```typescript
// Start X axis at 0
.scale({ x: { min: 0 } })

// Limit Y axis to 0–100
.scale({ y: { min: 0, max: 100 } })

// Combine with scale type
.scale({ x: { type: 'log', min: 1 } })

// Mix: X with limits, Y only type
.scale({ x: { min: 0 }, y: 'log' })
```

Unset limits are still computed automatically from the data (with 5% expand).
A set limit is exact: it is not expanded.

Bars stand on zero the ggplot2 way: zero and the stack tops join the data
range before the 5 % expansion, and the zero end stays on the panel edge.
So bars up to 120 get the axis 0–126, however small the smallest bar is.

**In Power BI:** X Axis / Y Axis → **Min** and **Max**. Empty is
automatic; one end may stay empty (`limits = c(0, NA)`). Type a number
with a dot or a comma as decimal separator, without thousands separators.
Min not below Max, and any limit on a date axis, are ignored.

### Same Scale Across Visuals

Charts of the same unit on one page should share one scale, so a bar
twice as tall means twice the value (IBCS: identical scale for the same
unit). Each ggpbi visual trains its own scale, so the shared top has to
come from outside, in one of two ways:

- **Fixed:** the same **Max** (and Min) on the value axis of every
  visual. Simple, but it does not follow filters.
- **From a measure:** a "scale max" measure in Y and a layer of type
  **Blank (scale only)** on it, in every visual. The layer draws nothing
  but widens the scale to the measure, ggplot2's `geom_blank()` /
  `expand_limits()`. The measure must ignore what the visual groups by
  but keep the slicers: `ALLSELECTED`, not `ALL` (which would also
  ignore the slicers and stay constant until the next refresh), for
  example

  ```
  Scale max = MAXX(ALLSELECTED(units), MAX(units[north], units[south]))
  ```

  Bound the same way in both visuals, both axes end at the same number
  and follow slicers
  ([gallery: big unit](gallery.md#same-scale-across-charts-the-big-unit-geom_blank),
  [small unit](gallery.md#same-scale-across-charts-the-small-unit-geom_blank)).

Equal domains give equal pixels per unit only in equally tall visuals
(the same plot height, the same axis titles). Charts sized to their data
(IBCS "size charts to given data"), scaling markers and outlier markers
are not supported.

### Axis Position and Order

**X axis at the top** — ggplot2 `scale_x_discrete(position = "top")`
(`scale_x_continuous(position = "top")` on a numeric axis). Ticks, labels
and the axis title move above the panel; an `axisLineX` line goes with
them. A subtitle stays above the axis title, a top legend above both.

```typescript
.scale({ x: { position: 'top' } })
```

With facets the axis sits above the top panel of each column, outside its
strip (ggplot2 `strip.placement = "inside"`); a free x scale gives every
row its axis above its strip.

**Reverse order of a discrete axis** — ggplot2
`scale_y_discrete(limits = rev)`. Discrete levels come in data order
(first appearance; in Power BI the sort order of the field, *Sort by
column* included). On the y axis ggplot2 puts the first level at the
bottom, ggpbi too; reversed, the first level is at the top and a table
reads down:

```typescript
.scale({ y: { reverse: true } })   // also x: { reverse: true }
```

Only the order of the bands changes: dodged and stacked bars keep their
order inside a band, the legend keeps its order, and clicking an axis
label selects that category as before. Every facet panel is reversed, with
free scales too. On a continuous axis `reverse` is ignored (ggplot2's
`scale_y_reverse()` is not supported).

**In Power BI:** X Axis → **Position** *Bottom* / *Top*; X Axis / Y Axis →
**Reverse order**. Both are in the code views as shown above, and editing
either code view writes them back to the pane.

Both together make a text table: see
[gallery: text table](gallery.md#text-table-cross-of-two-discrete-scales).

### Tick Labels Over Two Lines

A category written with a line break draws over two lines, as in ggplot2
(`"Jan\n2026"` in a factor level): the month on top, the year under it —
the way to mark where a new year starts. The x axis grows by the
extra line; a y axis centres the lines on the tick, a top axis stacks
them upwards towards the panel.

```typescript
const rows = [
  { month: 'Nov', v: 101 }, { month: 'Dec', v: 125 },
  { month: 'Jan\n2026', v: 88 }, { month: 'Feb', v: 79 },
];
ggpbi().data(rows).aes({ x: 'month', y: 'v' })
  .geom('col')
  .geom('vline', { xintercept: 2.5 })   // the year separator
  .renderTo(el);
```

**In Power BI:** a column whose text holds a line break, e.g.
`Month label = FORMAT([Date], "MMM") & IF(MONTH([Date]) = 1, UNICHAR(10) & YEAR([Date]))`
(sort it by the date). Line breaks in the text are what count; there is
no setting.

### Tick Label Format

Format continuous axis tick labels — like `scale_x_continuous(labels = scales::percent)` in ggplot2:

```typescript
// 1200000 → "1.2M" — the usual fix for a revenue axis
.scale({ y: { labels: 'compact' } })

// Group separators: 1200000 → "1,200,000" (or "1.200.000")
.scale({ y: { labels: 'thousands' } })

// Fractions as percent: 0.05 → "5%", 0.125 → "12.5%"
.scale({ x: { labels: 'percent' } })

// Currency, symbol and placement from the locale
.scale({ y: { labels: 'currency' } }).format({ currency: 'CHF' })

// Custom formatter function
.scale({ x: { labels: (v) => `${v} pcs` } })
```

| Value | Behavior |
|-------|----------|
| `'auto'` (default) | Plain numbers, minimal decimals, no group separators — ggplot2's look (`format()`) |
| `'thousands'` | Group separators — `scales::label_comma()` |
| `'compact'` | Short scale: `1.2M`, `450K` — `scales::label_number(scale_cut = cut_short_scale())` |
| `'currency'` | Currency symbol; the code comes from `.format({ currency })` |
| `'percent'` | Value × 100 with `%` suffix; decimals computed on the percent values |
| function | Called with each break value, returns the label string |

Only applies to continuous scales — category axes always show their category
values. The dynamic left margin (see Themes) accounts for the formatted labels.

Every format takes its decimals from the breaks, like `scales::precision()`:
as many as it takes to tell neighbouring breaks apart, the same for every
label. `compact` picks the unit per value and the decimals per unit, as
`cut_short_scale()` does — `0, 2.5M, 5.0M, 7.5M`; `1.29M … 1.33M` on a narrow
range; `0, 500K, 1.0M, 1.5M` across a unit boundary. Unlike scales it never
rounds a lone break in its unit away (`0, 2.5M`, not `0, 2M`).

The unit letters are ggplot2's too: K, M, B, T, whatever the report
language. `unitSuffix` picks another naming, per axis:

| `unitSuffix` | German report | Like |
|--------------|---------------|------|
| `'short'` (default) | `7,6M` | `scales::cut_short_scale()` |
| `'shortSpace'` | `7,6 M` | a Power BI format string `#,0,,.0 M` |
| `'locale'` | `7,6 Mio.` | the language's own word (`Intl` compact) |

```typescript
.scale({ y: { labels: 'compact', unitSuffix: 'shortSpace' } })   // "7,6 M" in German
```

#### Locale

Every format goes through `Intl`, so the **report language decides** the
decimal mark, the group separator, the compact suffix and the currency
placement:

| Format | `en-US` | `de-AT` |
|--------|---------|---------|
| `auto` | `1234.5` | `1234,5` |
| `thousands` | `1,200,000` | `1.200.000` |
| `compact` | `1.2M` | `1,2M` (`unitSuffix: 'locale'`: `1,2 Mio.`) |
| `currency` (EUR) | `€1,000` | `1.000 €` |

In Power BI the locale comes from the host automatically — nothing to
set. In the browser it defaults to the runtime locale, and
`.format({ locale: 'de-AT' })` overrides it.

#### Thousands Separator

`bigMark` sets the group mark instead of the locale's, like scales'
`label_number(big.mark = " ")`. IBCS writes thousands with a thin space,
`1 040`; a narrow no-break space (`'\u202F'`) does that and never breaks a
number across lines. The decimal mark stays the locale's.

```typescript
.scale({ y: { labels: 'thousands' } })
.format({ bigMark: '\u202F' })          // 1 040 — in German 1 040,5
.format({ bigMark: '' })                // 1040, no mark at all
```

It applies to every number that has groups: the axis formats `thousands`,
`currency` and display units, and label templates that ask for groups
(`{y:,}` — with a mark set, their decimal mark follows the locale too:
`1 040,5` in a German report). `auto` axis labels and a bare
`aes(label =)` have no groups, as in ggplot2; give a label layer
`labelTemplate: '{label:,}'` to group its numbers.

**In Power BI:** Theme → **Thousands separator**: *Report locale*
(default), *Narrow space (1 040)*, *Space (1 040)* (a no-break space),
*None (1040)*. Like the locale, the setting lives in the pane; the code
views do not show it, and editing them keeps it.

#### Date axes

Time axes are formatted the same way, so month names follow the report
language rather than d3's English defaults:

```typescript
.scale({ x: { dateLabels: 'monthYear' } })   // "Mär 2015"
```

| Value | Example (`de-AT`) |
|-------|-------------------|
| `'auto'` (default) | granularity follows the tick spacing |
| `'year'` | `2015` |
| `'monthYear'` | `Mär 2015` |
| `'monthDay'` | `15. Mär` |
| `'date'` | `15.03.2015` |
| `'dateTime'` | `15.03.2015, 14:30` |

**In Power BI:** Format Pane → *X Axis* / *Y Axis* → **Label format** and
**Date format**; the currency code sits under *Theme → Currency code*.
Try it: bind a revenue measure to Y and set Label format to *Compact* —
`1200000` becomes `1.2M`, in the report's own language.

### Available Types

| Scale | When to use |
|-------|-------------|
| `linear` | Numeric data (default) |
| `log` | Exponential growth, large ranges |
| `sqrt` | Right-skewed distributions |
| `time` | Time series (Date objects) — axis labels use calendar formats (years, months), never raw epoch values |
| `ordinal` | Categories (strings) |
| `category` | Force a discrete axis, also for numeric fields (like `factor(x)` in R) |

### Error Messages

When data doesn't fit the scale:

```
ggpbi: No positive values in field "revenue" for log scale
```

---

## Themes

The theme system works like ggplot2: **one parameter (`baseSize`) determines everything**.

### Built-in Themes

```typescript
import { themeGrey, themeMinimal, themeDark, themeBusiness } from 'ggpbi';

// Default (like ggplot2 theme_grey)
.theme(themeGrey())       // baseSize = 11
.theme(themeGrey(16))     // larger for presentations
.theme(themeGrey(7))      // smaller for dashboard tiles
.theme(themeGrey(40))     // a page laid out at 3× device pixels (≈ 13 px on the phone)

// Minimal (fewer axis elements)
.theme(themeMinimal())

// Dark mode
.theme(themeDark())

// Business charts: white, no grid, no ticks, x axis line
.theme(themeBusiness())
```

`themeBusiness()` is an ordinary theme built from ggplot2 elements. ggplot2
itself has no `theme_business()`; the equivalent is

```r
theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.line.x = element_line(colour = "black"),
        axis.text = element_text(size = 11, colour = "grey20"),
        plot.title = element_text(size = 11), plot.title.position = "plot")
```

Tick labels and the title are as large and as dark as the value labels
a `text` layer draws (12 px at base size 11; in R the size `geom_text()`
draws by default), as in the chart examples of IBCS 2.0; the title starts at
the plot's left edge.

The preset also sets three theme elements of business charts: the x axis
line lies on the zero line once values go below zero (`axisLineAtZero`,
EX 1.1-2), a short line separates
the years of a month axis (`axisGroupLines`, UN 3.3), and the tick
labels keep the value gap off the axis (`axisTextPadding`): half the
digit height of the value font, as the values keep off their columns.
In Power BI that font is the first text layer's size (else the axis
text, in which line end values are written); a report that sets Axis
text gap keeps its own.

With the axis on the zero line its labels go there too, as in Figure
EX 1.1-2: the month names stand right under the zero line, and a month
whose column points down has its name above the line, the same gap off
it, so no name stands on a column. With month names over years
(`periodMonths`) only the month moves; the year row stays below the
line, or goes below the panel when a year would lie on a column. With
only negative values the line is at the top, with every name above it.
Where one category has columns on both sides of zero, all names go below
the panel. Bars have an upright line at zero and none under the panel.

For the whole picture (what the preset is for, recipes, limits and
sources) see [Business charts](business-charts.md).

The rest of a business chart uses the general pieces. Label the values
with a `text` layer and drop the y labels with
`.scale({ y: { showLabels: false } })`. Put the unit in the axis title or
in `labelUnit`. See the
[gallery sample](gallery.md#business-chart-theme-theme_business).

#### Power BI: Theme preset Business charts sets the rules until the report does

In Power BI, Theme → Preset **Business charts** applies the rules below by
itself. Each holds until the report sets the property. A property
counts as set when the report's `visual.json` carries it, whatever its
value. A report that wants the plain behaviour back writes that value
down, for example Vertical justification Middle.

| Rule | IBCS 2.0 | Property that overrides it |
|---|---|---|
| Value labels above positive columns, below negative ones, half the digit height off the end; on bars right / left (`vjust` / `hjust` `'outside'`) | UN 2.3 | Layer → Vertical / Horizontal justification |
| Stacked labels centred in their segments (`position_stack(vjust = 0.5)`) | UN 2.3 | Layer → Place in segment |
| Columns and bars 2/3 of their category (`width` 0.74: a width is a share of the band, which is 0.9 of the category) | UN 3.1 | Layer → Width |
| The value axis starts at zero (`limits = c(0, NA)`, or `c(NA, 0)` for negative values) | no truncated axes | Y Axis → Min / Max |
| No numbers on the value axis, with or without values at the data | SI 3.1 | Y Axis → Show labels |
| The legend in stacking order, top segment first | UN 2.3 | Legend → Reverse |
| A line or area with a Legend label names itself at its end | UN 2.3 | Layer → Legend at end |
| Values written for reading: thousands grouped with a space (1 040), the report language's decimal mark, at most two decimals and the same number for the whole layer (three significant digits when all values are below 1) | SI 5.2, examples | Layer → Label template; Theme → Thousands separator for the mark |
| A date axis: month names over years, a line between two years, each year just right of its line | UN 3.3, EX 1.1-2 | X Axis → Date format, Date breaks or Label position (any one) |
| Year separators and axis text gap, see above | UN 3.3 | Theme → Lines between label groups / Axis text gap |

A value wider than its column moves up by one line at most to clear a
neighbour. Is it still covered, it is left out, like `check_overlap`, so
no value stands over the wrong column. Fewer digits bring it back, for
example the label template `{y:.3s}`.

Columns are the values up the y axis with categories or dates on x;
bars the other way round. A scatter (numbers on both axes) gets no
value-axis rule.

The axis lines are theme elements of their own (ggplot2 `axis.line.x` /
`axis.line.y`), off by default as in `theme_grey()`:

```typescript
.theme({ ...themeMinimal(), axisLineX: true })   // theme(axis.line.x = element_line())
```

**In Power BI:** Theme → **Preset** → *Business charts*, or the
style preset of the same name from `ggpbi-theme.json`. Theme → **X axis
line** / **Y axis line** add the lines to any preset.

### Custom Theme

```typescript
.theme({
  baseSize: 11,
  axisTextOverlap: 'rotate',  // 'hide' | 'rotate' | 'none'
  nBreaks: 5,
  colorPalette: ['#e41a1c', '#377eb8', '#4daf4a'],
})
```

Single text elements, ggplot2's `element_text()` settings:

| ggpbi | ggplot2 | Default |
|-------|---------|---------|
| `axisTextSize: 12` | `theme(axis.text = element_text(size =))` | `0.8 × baseSize` |
| `axisTextColor: '#333333'` | `theme(axis.text = element_text(colour =))` | 30 % from ink to paper (grey30) |
| `axisTextPadding: 8` | `theme(axis.text = element_text(margin =))` | `3` px between the axis and its tick labels |
| `axisGroupLines: true` | — (ggplot2 has no such element) | `false` |
| `titleSize: 12` | `theme(plot.title = element_text(size =))` | `1.2 × baseSize` |
| `titlePosition: 'plot'` | `theme(plot.title.position = "plot")` | `'panel'` |

The axis room grows with `axisTextSize` and `axisTextPadding`, so larger
or lower labels are not cut.

`axisGroupLines` draws a short line across the x axis before every tick
label that carries a second line (`"Jan\n2026"`), halfway between its
band and the one before: such a label starts a group, and the line
separates it from the group before. On a month axis whose January names
the year, that is the separator between two years — wherever the
year end falls in the data, with no position to set. A time axis with
`dateLabelPosition: 'period'` gets the line between two neighbouring
periods instead, between December and January. The line reaches past
the axis as high as a label above it, and runs down through the labels.
As in IBCS Figure EX 1.1-2, each year then stands where it begins: just
right of its line ("2026" under January). The period before the first
line has no line, so it gets no label either. A period without room for
its label up to the next line stays unlabelled and keeps its line. A
single year has no line and keeps its label centred. `showLabels:
false` on the x scale takes the period labels and their lines away with
the tick labels.

```typescript
ggpbi()
  .data(rolling)                 // invented: Jul … Dec, "Jan\n2026", Feb … Jun
  .aes({ x: 'month', y: 'ac' })
  .geom('col', { width: 0.6 })
  .theme({ ...themeBusiness(), axisTextPadding: 8, axisGroupLines: true })
  .renderTo(el);
```

Category axes, and time axes with period labels; the first label gets no
line, nothing precedes it.

**In Power BI:** Theme → **Axis text size** (0 = from the font size),
**Axis text gap** and **Lines between label groups**.

**Stacked visuals that take turns.** Two visuals on one spot, each fed
by measures that are blank unless its slicer choice is active, show one
chart at a time — but the idle one draws "No data to display", and that
shows through. Theme → **Notice when no data**, off, keeps a visual
without rows blank.

### Derived Values

Everything derives proportionally from `baseSize`:

| Element | Formula | Default (baseSize=11) |
|---------|--------|----------------------|
| Axis text | `0.8 × baseSize` (or `axisTextSize`) | 8.8px |
| Plot title | `1.2 × baseSize` (or `titleSize`) | 13.2px |
| Axis title | `1.0 × baseSize` | 11px |
| Tick length | `0.25 × baseSize` | 2.75px |
| Margins | `0.5 × baseSize` | 5.5px |

**3× layouts.** A Power BI mobile layout is laid out in device pixels at 3×,
so every pixel size there is three times what the phone shows. Set
`baseSize` to three times the size you want: `33` reads like ggplot2's
default 11, `40` like 13. The Format Pane accepts 6–72.

### Color Palette

Default: **Power BI standard colors** (`#118DFF`, `#12239E`, `#E66C37`, ...).
In Power BI, the visual automatically uses the report theme palette.

```typescript
// Custom colors
.theme({ colorPalette: ['#e41a1c', '#377eb8', '#4daf4a', '#984ea3'] })
```

### Label Overlap

| Mode | Behavior |
|------|----------|
| `'hide'` (default) | Hide overlapping labels (like ggplot2 `check.overlap`) |
| `'rotate'` | Rotate labels by -45° |
| `'none'` | Show everything (allow overlap) |

### Dynamic Left Margin

The left margin grows automatically to fit the widest y-axis tick label,
so long category names (e.g. `Home Furnishing` on a horizontal strip plot)
are never clipped at the left edge. Like ggplot2, the panel shrinks and the
labels stay fully visible; the y-axis title moves with the margin.

- Applies to categorical, numeric, and time y-axes (label width is estimated
  from the actual category values or the computed axis breaks).
- The margin never shrinks below the theme default and is capped at 40% of
  the chart width, so extreme labels can't squeeze out the plot panel.
- Passing an explicit `margin` to `render()`/`renderWithState()` disables
  the automatic sizing — your margin is used verbatim.
- `showLabels: false` on a scale (ggplot2 `theme(axis.text.y =
  element_blank())`) draws no tick labels and reserves no room for them;
  the ticks stay. A `labelColor` that matches the background only hides
  the text — its room stays, and it depends on what the labels say.

Try it: bind a text field with long category names to Y and a numeric field
to X (a horizontal point/strip plot). The category names now render fully
inside the visual instead of being cut off.

---

## The Power BI Look

Native Power BI charts have a look of their own: the value axis on the
right, labels in fixed display units ("1,500M"), a light horizontal grid,
no tick marks, the report's Segoe UI. ggpbi reproduces it exactly, with the
ggplot2 vocabulary for every piece — a ggpbi chart next to a native one
reads as one report.

| Option | Where | ggplot2 | Power BI |
|--------|-------|---------|----------|
| `position: 'right'` | `.scale({ y })` | `scale_y_continuous(position = "right")` | Switch axis position |
| `labelUnit: 'millions'` | `.scale({ x / y })` | `label_number(scale = 1e-6, suffix = "M")` | Display units |
| `labelDecimals: 1` | `.scale({ x / y })` | `label_number(accuracy = 0.1)` | Value decimal places |
| `labelColor` | `.scale({ x / y })` | `theme(axis.text.y = element_text(colour =))` | Label colour |
| `dateBreaks: '6 months'` | `.scale({ x })` | `scale_x_date(date_breaks = "6 months")` | — (Power BI picks) |
| `dateLabelPosition: 'period'` | `.scale({ x })` | — (labels at mid-period `breaks`) | Hierarchy axis, years centred |
| `dateLabelPosition: 'periodMonths'` | `.scale({ x })` | — | Hierarchy axis, months above the years while every month has room |
| `gridX`, `gridY` | `.theme()` | `panel.grid.major.x/y = element_blank()` | Gridlines on/off |
| `gridMinor` | `.theme()` | `panel.grid.minor = element_blank()` | — (none) |
| `ticks` | `.theme()` | `axis.ticks = element_blank()` | — (none) |
| `fontFamily` | `.theme()` | `theme_grey(base_family =)` | Font family |
| `.labels(' ', ' ')` | builder | `labs(x = NULL, y = NULL)` | Title off |
| area `size` | `geom_area` layer | `geom_area(colour =, linewidth =)` | Line with area shade |
| `strips: false` | `.facet()` | `theme(strip.text = element_blank())` | — |
| `rowAxes: ['xy', 'none']` | `.facet()` | — (ggpbi) | — |

`labelDecimals` fixes the decimals of every label — `7.0M, 8.0M,
9.0M` instead of `7M, 8M, 9M` — and the end labels follow it
(`6.6M`); without it the breaks decide. In the pane: X / Y Axis →
**Decimal places**.
`labelUnit` divides every label by one unit — `0M, 500M, 1,000M, 1,500M`
— where `compact` picks a unit per value (`500M, 1.0B, 1.5B`). It applies
to the `auto` and `thousands` formats; with `thousands` the digits group.
The letter follows `unitSuffix` like `compact` does: "1.500M", "1.500 M"
or "1.500 Mio." in German. A blank title (`' '`)
takes no room, so the panel reaches the plot margin. An area layer with a
`size` draws its upper edge as a line in the layer colour — `alpha` thins
the fill only, as in ggplot2 — so a shaded LTM line is one layer. Dash
patterns grow with the line width, so a thick dashed line stays dashed.

```typescript
// LTM over three years: area from 0, dashed prior-year reference,
// right axis in fixed millions, labels every six months.
ggpbi()
  .data(rows)                                   // month, ltm, priorYear
  .aes({ x: 'month', y: 'ltm' })
  .layer({ geom: { type: 'area', color: '#416B84', alpha: 0.15, size: 2 }, aes: { y: 'ltm' } })
  .layer({ geom: { type: 'line', color: '#8A8886', size: 1, linetype: 'dashed' }, aes: { y: 'priorYear' } })
  .scale({
    x: { dateLabels: 'monthYear', dateBreaks: '6 months', labelColor: '#8A8886' },
    y: { position: 'right', labels: 'thousands', labelUnit: 'millions', labelColor: '#8A8886' },
  })
  .theme({ ...themeMinimal(), gridColor: '#E1DFDD', gridX: false, gridMinor: false, ticks: false })
  .labels(' ', ' ')
  .renderTo(el);
```

**Line over flat columns.** The two-part chart of a stock app — the LTM
line on top, the month labels between, flat month columns below without a
scale — is one facet with a panel column ("LTM", "Per month"), one measure
per layer, and three facet options: `heights` for the proportions,
`strips: false`, and `rowAxes: ['xy', 'none']`. Both panels share the x
scale, so every column stands exactly under its point of the line.

```typescript
ggpbi()
  .data(rows)                                   // month, panel, ltm, perMonth, priorYear
  .aes({ x: 'month', y: 'ltm' })
  .layer({ geom: { type: 'line', color: '#416B84', size: 2 }, aes: { y: 'ltm' } })
  .layer({ geom: { type: 'bar', color: '#C8C6C4' }, aes: { y: 'perMonth' } })
  .layer({ geom: { type: 'line', color: '#8A8886', size: 1, linetype: 'dashed' }, aes: { y: 'priorYear' } })
  .facet({ wrap: 'panel', ncol: 1, freeY: true, heights: [120, 19], strips: false, rowAxes: ['xy', 'none'] })
  .scale({
    x: { dateLabels: 'monthYear', dateBreaks: '6 months', labelColor: '#8A8886' },
    y: { position: 'right', labels: 'compact', labelColor: '#416B84' },
  })
  .theme({ ...themeMinimal(), gridX: false, gridY: false, gridMinor: false, ticks: false })
  .labels(' ', ' ')
  .renderTo(el);
```

**Direct labels — what a native chart cannot do.** Three layer options
label the chart where the eye already is, instead of an axis lookup or a
legend:

| Option | Layers | ggplot2 |
|--------|--------|---------|
| `endPoint: true` | line, area | `geom_point(data = ~ slice_max(.x, month))` |
| `endLabel: true` | line, area | `geom_text(data = ~ slice_max(.x, month), aes(label = …))` |
| `endMarksAt: 'yearEnds'` | line, area | the same on `slice_max(.x, month, by = year(month))` |
| `lastFill: '#416B84'` | bar | `aes(fill = month == max(month))` + `scale_fill_manual()` |
| `selectedFill: '#416B84'` | bar | — (the selection, by colour) |

The end label shows the last value in the y axis's format and unit, one
digit finer than the axis — the axis reads `4M … 7M`, the end `7.6M`;
`95% … 100%` and `96.5%`. With a `labelTemplate` it shows that text
instead — `'Prior year'` names a dashed reference line in place. The label
takes the first free spot around its point (above, below, beside, one line
further out), free meaning no line of the panel and no other end label runs
through it; when another line crosses every spot at the end, it slides
left along its own line. `lastFill` colours the last
bar along the axis: the reporting month among the monthly columns.
`endMarksAt: 'yearEnds'` puts the end point and end label on the last
point of every completed calendar year instead — the December values of a
monthly LTM line, each centred above its dot, none for the running year;
`'both'` adds the line's own end. The values of one line share one
precision: `6.6M`, `7.8M`, `9.0M`. In the pane: Layer → Line → **Mark
at**.
`selectedFill` shows a selection by colour: the tapped bars — or the
months of a tapped year label — turn blue, the other bars keep their own
look at full strength (they neither fade nor turn grey), and the line is
left alone. Clearing the selection gives every bar its own colour back.

```typescript
.layer({ geom: { type: 'line', color: '#416B84', size: 2, endPoint: true, endLabel: true }, aes: { y: 'ltm' } })
.layer({ geom: { type: 'bar', color: '#C8C6C4', lastFill: '#416B84' }, aes: { y: 'perMonth' } })
.layer({ geom: { type: 'line', color: '#8A8886', linetype: 'dashed', endLabel: true, labelTemplate: 'Prior year' }, aes: { y: 'priorYear' } })
```

**The whole stock-app chart in one visual.** Line, year row and month
strip in one ggpbi visual line up by construction — one x scale — and
one visual decides how a tap looks. The recipe: the line-over-columns
facet from above, a dotted reference line, the year-end values on the
line, years centred over their months, an axis with one decimal, and a
grey month strip whose tapped year turns blue. Nothing else changes on a
tap — no dots, no outline, the line and its values stay as they are.

```typescript
ggpbi()
  .data(rows)                     // month, panel, ltm, ref, perMonth
  .aes({ x: 'month', y: 'ltm' })
  .layer({ geom: { type: 'line', color: '#8A8886', size: 1, linetype: 'dotted' }, aes: { y: 'ref' } })
  .layer({ geom: { type: 'line', color: '#416B84', size: 2, endPoint: true, endLabel: true, endMarksAt: 'yearEnds' }, aes: { y: 'ltm' } })
  .layer({ geom: { type: 'bar', color: '#C8C6C4', selectedFill: '#416B84' }, aes: { y: 'perMonth' } })
  .facet({ wrap: 'panel', ncol: 1, freeY: true, heights: [118, 20], strips: false, rowAxes: ['xy', 'none'] })
  .scale({
    x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period', labelColor: '#8A8886' },
    y: { position: 'right', labels: 'compact', labelDecimals: 1, labelColor: '#416B84' },
  })
  .theme({ ...themeMinimal(), gridX: false, gridY: false, gridMinor: false, ticks: false })
  .labels(' ', ' ')
  .renderTo(el);
```

In the Format Pane: Layer 1 = the reference measure, line, **Line type**
*Dotted*; Layer 2 = the LTM measure, line, Line → **End point** and **End
label** on, **Mark at** → *Each year end*; Layer 3 = the monthly measure,
bar, Appearance → **Selected bar color**. X Axis → **Date format** *Year*,
**Date breaks** `1 year`, **Date label position** → *Centred on the
period*. Y Axis → **Position** *Right*, **Label format** *Compact*,
**Decimal places** *1*. Facets as in *Line over flat columns*. Tapping a
year selects its months, so the cards on the page filter to that year;
tapping it again clears. (`tests/stock-chart.test.ts` runs this recipe.)

**Years over their months.** With `dateBreaks: '1 year'` and
`dateLabelPosition: 'period'` each year's label sits in the middle of its
own months instead of under 1 January — the way a Power BI hierarchy axis
centres its years. A partial year at the start gets its label over the
months it has ("2023" over November and December). The tick marks stay
on the year boundaries. Tapping a year selects all of its rows, so the
rest of the report filters to that year; tapping it again clears.

```typescript
.scale({ x: { dateLabels: 'year', dateBreaks: '1 year', dateLabelPosition: 'period' } })
// Format Pane: X Axis → Date label position → Centred on the period
```

**In Power BI:** X Axis / Y Axis → **Position**, **Display units**, **Date
breaks**, **Label color**; Layer → Line & Arrow → **End point**, **End
label** (with **Label template**), Layer → Appearance → **Last bar color**; Theme → **Font family**, **Vertical / Horizontal
grid lines**, **Minor grid lines**, **Tick marks**; Facets → **Panel
labels**, **Axes per row**. An axis title of a single space removes the
title and its room.

---

## Stacking Charts on One Page

A mobile report often stacks separate visuals that read as one chart: a
line over three years, a strip of monthly bars under it, a row of year
labels below. They are separate visuals because each needs its own
category column for click-filtering. They only work if every date lands on
the same pixel in each of them.

By default it does not: the y tick labels take room by their text width
("4000000" is wider than "40", even when painted in the background
colour), and every chart pads its x range for its own marks (a point's
radius, a line's cap, a text label, half a bar). Two settings remove both:

| Setting | Where | ggplot2 | Effect |
|---------|-------|---------|--------|
| `showLabels: false` | `.scale({ y })` · Y Axis → **Show labels** off | `theme(axis.text.y = element_blank())` | no y labels, no room — the panel starts at the same pixel in every chart |
| `expand: 'halfStep'` | `.scale({ x })` · X Axis → **Expand** → Half a step | `expansion(add = resolution(x) / 2)` | the x mapping depends only on the dates and the width |

`expand: 'none'` aligns too and runs the data to the panel edges (an area
that fills the width). See [Expand](#expand-ggplot2-behavior) for both.

**On every chart of the stack:**

1. Same left edge and width (Format → General → Properties → Size and
   position), and the same dates on x — one row per month in each, even
   the label row.
2. Y Axis → **Show labels** off. Keep the axis titles alike: all with a
   title or all blank (an axis title of a single space). Keep the y axis
   on the same side in all.
3. X Axis → **Expand** → **Half a step** (or **None**) in all.
4. No legend beside the panel (Legend off, or the same legend in all).

X labels may stay on the bottom chart only (X Axis → **Show labels** off
on the others) — that changes heights, not the x mapping, on either side
of the y axis.

**The label row.** A text layer prints only the rows that have a label,
so the row of years is a bar or point chart over the same month rows with
a label measure that returns the year on one month per year and blank on
the others.

```typescript
const stack = { x: { expand: 'halfStep' }, y: { showLabels: false } } as const;

ggpbi().data(rows).aes({ x: 'month', y: 'sales' })          // the line
  .layer({ geom: { type: 'line' } })
  .layer({ geom: { type: 'point' } })
  .scale({ ...stack, x: { ...stack.x, showLabels: false } })
  .size(1152, 240).renderTo(top);

ggpbi().data(rows).aes({ x: 'month', y: 'orders', label: 'year' })
  .layer({ geom: { type: 'bar' } })                          // the bar strip
  .layer({ geom: { type: 'text' } })                         // year labels
  .scale(stack)
  .size(1152, 240).renderTo(bottom);
```

In a PBIR `visual.json` the same two settings are, per visual:

```json
"objects": {
  "scaleX": [{ "properties": { "expand": { "expr": { "Literal": { "Value": "'halfStep'" } } } } }],
  "scaleY": [{ "properties": { "showLabels": { "expr": { "Literal": { "Value": "false" } } } } }]
}
```

Line + points, bars, and bars with text then put each of 30 month-ends on
the same pixel to within half a pixel at 1152 px wide — on a time axis and
on a category axis, with the y axis left or right
(`tests/stacked-alignment.test.ts`). With the defaults the same three
charts sit up to a month apart.

---

## Faceting

Small multiples — a separate panel per category:

```typescript
ggpbi()
  .data(data)
  .aes({ x: 'month', y: 'revenue' })
  .geom('bar')
  .facet({ col: 'region' })           // columns by region
  .renderTo(el);

// Rows + columns
.facet({ row: 'year', col: 'region' })

// Free scales (each panel its own axis)
.facet({ col: 'region', freeY: true })

// Wrap one variable into a grid (ggplot2 facet_wrap)
.facet({ wrap: 'region' })              // ~square grid: ceil(sqrt(n)) columns
.facet({ wrap: 'region', ncol: 2 })     // fixed column count
.facet({ wrap: 'region', nrow: 2 })     // fixed row count (ncol derived)

// Relative row heights: a flat bar panel under a tall line panel
.facet({ wrap: 'panel', ncol: 1, freeY: true, heights: [4, 1] })

// Relative column widths: three narrow columns and a wide one
.facet({ col: 'column', freeX: true, widths: [1, 1, 1, 3] })
```

**Power BI:** the visual has a single **Facet** well, so a field dropped
there becomes `facet_wrap` — a roughly square grid, exactly like
ggplot2's `wrap_dims`: 4 levels → 2 × 2, 6 → 3 × 2, 9 → 3 × 3. (Using
`facet_grid` here would line every level up in one row and squeeze each
panel to a sliver.) The **Facets (Small Multiples)** card overrides it:

| Setting | Effect |
|---------|--------|
| **Columns** | `0` = automatic (the grid above); any other value fixes the column count |
| **Free X scale** | Each panel scales X to its own data (ggplot2 `scales = "free_x"`) |
| **Free Y scale** | Same for Y |
| **Row heights** | Relative row heights as text, e.g. `4,1` — empty = equal rows |
| **Column widths** | Relative column widths as text, e.g. `1,1,1,3` — empty = equal columns |
| **Panel labels** | The strip label above each panel; off removes it and its room |
| **Axes per row** | `x`, `y`, `xy` or `none` per row, e.g. `xy,none` — empty = outer axes |

Free scales matter whenever the panels cover **different ranges** — one
decade per panel, one region per panel with very different magnitudes.
With shared scales each panel would only occupy the slice of the axis its
own data falls into.

**Statistics run per panel**, as in ggplot2: a histogram counts, a
density curve smooths, and count and sum bars add up only the rows of
their own panel. Histogram bins are shared across panels unless the
binned axis is free (see [`histogram`](#histogram--histogram)).

| Option | Default | Description |
|--------|---------|-------------|
| `row` | — | Field for row facets (grid layout) |
| `col` | — | Field for column facets (grid layout) |
| `wrap` | — | Wrap a single field into a grid (like `facet_wrap`); takes precedence over `row`/`col` |
| `ncol` | `ceil(sqrt(n))` | Grid columns for `wrap` |
| `nrow` | — | Grid rows for `wrap` (used when `ncol` is not set) |
| `freeX` | `false` | Each panel gets its own X scale |
| `freeY` | `false` | Each panel gets its own Y scale |
| `heights` | equal | Relative row heights, e.g. `[4, 1]`; recycled over the rows like patchwork's `heights` |
| `widths` | equal | Relative column widths, e.g. `[1, 1, 1, 3]`; recycled over the columns like patchwork's `widths` |
| `strips` | `true` | `false` removes the strip labels and their room |
| `rowAxes` | — | Axes per row, `'x'`, `'y'`, `'xy'` or `'none'`, e.g. `['xy', 'none']`; rows without an entry keep the outer axes |

Panels are ordered like ggplot2 factor levels: numerically when all level
values are numbers (`4, 6, 8` — not first-appearance order), alphabetically
otherwise.

**Panels and scales come from every layer.** Each layer draws the rows where
its own value is present — ggplot2 drops missing values per layer. A panel
exists when any layer has rows there, and a panel's value scale trains on
all of its layers (bars put zero in, a dashed reference line its own range).
That is the Power BI shape of a "line over bars" chart: one measure per
layer, each non-blank in its own panel:

```typescript
// Panel "LTM": sales LTM (line) + prior-year reference (dashed);
// panel "Per month": monthly sales (bars) — flat, under the line.
ggpbi()
  .data(rows)                               // month, panel, ltm, perMonth, priorYear
  .aes({ x: 'month', y: 'ltm' })
  .layer({ geom: { type: 'line', size: 2, color: '#416B84' }, aes: { y: 'ltm' } })
  .layer({ geom: { type: 'bar', color: '#C8C6C4' }, aes: { y: 'perMonth' } })
  .layer({ geom: { type: 'line', linetype: 'dashed', color: '#8A8886' }, aes: { y: 'priorYear' } })
  .facet({ wrap: 'panel', ncol: 1, freeY: true, heights: [4, 1] })
  .renderTo(el);
```

**Axes sit outside the grid**, as in ggplot2: the x axis under the bottom
panel of each column (a panel above an empty cell draws its own), the y
axis left of the first column. A free scale gives every panel its own axis.
An x axis at the top (`position: 'top'`) sits above the top panel of each
column, outside its strip.
Strip height, axis room and the gap between panels derive from `baseSize`.

**Row heights** fix the panels' relative height — patchwork's
`plot_layout(heights = c(4, 1))`, or for facets
`ggh4x::force_panelsizes(rows = c(4, 1))`, which is what the R code view
writes. ggplot2's own `facet_grid(space = "free_y")` sizes rows by their
data range instead; `heights` is the fixed ratio.

**Column widths** do the same for the columns of a `facet_grid` or of a
`facet_wrap` grid — `ggh4x::force_panelsizes(cols = c(1, 1, 1, 3))`.
With both set the R code view writes one call,
`ggh4x::force_panelsizes(rows = c(4, 1), cols = c(1, 3))`, and reads
either argument back. The width goes to the panels; the room for interior
y axes and strips stays fixed.

---

## Highlighting (gghighlight)

Data-driven highlighting, like R's [gghighlight](https://yutannihilation.github.io/gghighlight/)
package: rows (or whole colour groups) matching a predicate keep their
colours — everything else turns grey, drops out of the legend, and is
drawn underneath the highlighted marks.

```typescript
// Group mode (colour aesthetic mapped): a group is highlighted when any
// of its rows passes the predicate
ggpbi()
  .data(data)
  .aes({ x: 'date', y: 'value', color: 'series' })
  .geom('line')
  .highlight({ filter: (d) => d.value > 20 })
  .renderTo(el);

// Row mode (no colour aesthetic): each row judged individually
.highlight({ filter: (d) => d.profit < 0, color: '#DDDDDD' })
```

| Option | gghighlight | Default | Description |
|--------|-------------|---------|-------------|
| `filter` | predicate expression | — | Row predicate; with a colour aesthetic the group verdict is "any row passes" |
| `color` | `unhighlighted_colour` | `#BEBEBE` | Colour for unhighlighted marks |

Highlighted groups keep **exactly** the colours they would have without
highlighting (scales and legend train on the full data first).

**Text layers get direct labeling** (like gghighlight): with a highlight
active, a text layer labels only the highlighted rows — grey labels on
grey points are noise, and the repel search gets room. Combine
`.geom('text', { repel: true })` with a highlight for the classic
"one named hero, grey crowd" chart.

**Per-layer control:** any layer can opt out with `highlight: false` in
its geom config — an exempted layer keeps its full colours (text layers:
all labels). In Power BI this is the **Apply highlight** toggle in each
layer's Position & Layout group.

```typescript
.geom('point')                          // greys out normally
.geom('text', { repel: true })          // labels highlighted rows only
.geom('smooth', { highlight: false })   // trend stays over ALL data
.highlight({ filter: (d) => d.name === 'Valiant' })
```

**Same field in two wells is fine:** using one column (e.g. `name`) for
both Color and Label works — the converter binds the label to the shared
field instead of stealing it from the colour role. The same goes for a
column that serves Y (raw, "Don't summarize") or Detail **and** Color,
Facet or Label at the same time (e.g. `Category` in Y and Color): the
converter restores the shared column under both names so every role
binds to real data.

**Power BI:** the **Highlight** card in the Format Pane — enable it and
list the Color-field values to highlight (comma-separated, e.g.
`North, South`); everything else turns grey. Requires a field in the
Color well.

## Interactivity

### Tooltips

Active by default. Hovering over points/bars shows data values.

```typescript
// Show specific fields
.tooltip({ fields: ['revenue', 'region'] })

// Custom format
.tooltip({
  format: (d) => `${d.region}: ${d.revenue} EUR`
})

// Disable
.tooltip({ enabled: false })
```

### Selection

Click on elements to select them. Shift+click for multi-select.
Click on the background to deselect all. Unselected marks fade to 30 %
of their own opacity, or turn grey (below); a bar layer with
`selectedFill` shows the selection by colour instead, in either style
(Layer → Appearance → **Selected bar color**). A tap leaves no outline —
the keyboard focus ring appears only when navigating with the keyboard.

```typescript
.selection({
  mode: 'multi',
  onSelectionChange: (selected) => {
    console.log('Selected:', selected);
  }
})
```

A selection shows only through transparency or colour — nothing is added
to the chart. Selected marks keep their own look; the others change:

```typescript
.selection({ style: 'fade', alpha: 0.3 }) // default: others fade to 30 % of their own opacity
.selection({ style: 'grey' })             // others turn grey (#BEBEBE)
```

`alpha` multiplies each mark's own opacity, so a bar drawn at 0.85 fades
to 0.255 and keeps fading in step with its own transparency. Clearing the
selection gives every mark back exactly its own opacity, fill and outline.

### Drill-Down

Double-click on an element triggers a callback:

```typescript
.drilldown({
  onDrill: (datum) => {
    console.log('Drill-down on:', datum);
  }
})
```

---

## Power BI Integration

For the full PBI guide see [examples/powerbi-integration.md](../examples/powerbi-integration.md).

### Quick Summary

1. `npx pbiviz package` → `.pbiviz` file
2. Import into Power BI Desktop
3. Assign fields (see data roles below)

**Want a ready-made report?** Every
[release](https://github.com/efelcie/ggpbi/releases) carries a
`GgpbiDemo-<version>.zip` under **Assets** — a text-based Power BI project
with the classic gallery datasets inlined and the ggpbi visual
**embedded**. Extract it and open the `.pbip` in Desktop, done (click
**Refresh** once on first open to build the local model cache). It has one
dashboard page per dataset (ggpbi visuals mixed with native slicers), two
showcase pages and the whole sample gallery grouped by topic, all on
1800×750 canvases.
4. Format Pane: configure geometry, style, scales, legend

### Data Roles (Aesthetics)

The field wells follow ggplot2's aesthetic vocabulary:

| Well | Role Name | Type | Description |
|------|-----------|------|-------------|
| **X** | `x` | GroupingOrMeasure | X axis — categories or measures. Use "Don't summarize" for raw numeric values. |
| **Y** | `y` | GroupingOrMeasure | Y axis values. **Drag two fields → second goes to Layer 2.** |
| **Color** | `color` | Grouping | Color grouping (legend) |
| **Fill** | `fill` | GroupingOrMeasure | Bar fill by level (own legend) — a column, or a measure returning a text; colours from **Fill scale** → Values. See [Manual Colour Scales](#manual-colour-scales-scale_fill_manual) |
| **Pattern** | `pattern` | GroupingOrMeasure | Bar and crossbar hatching by level — a column, or a measure returning a text; patterns from **Pattern scale** → Values. See [Fill Patterns](#fill-patterns-scale_pattern_manual) |
| **Size** | `size` | GroupingOrMeasure | Point size for bubble charts |
| **Tooltips** | `tooltip` | GroupingOrMeasure | Additional tooltip fields: each one adds a row after the mapped fields (see [Tooltips (PBI native)](#tooltips-pbi-native)) |
| **Facet** | `facet` | Grouping | Small multiples (one panel per category) |

**Multi-layer via Y:** When you drag two measures to the Y well, the first maps to
Layer 1 and the second to Layer 2. This is how you create combo charts (e.g. bars + line).

**Auto-detection:** ggpbi detects the chart type from the data:
- Categorical X + numeric Y → bar chart
- Numeric X + numeric Y → scatter plot (use "Don't summarize" on X)
- Time X + numeric Y → line chart
- Only X (no Y) → bar chart with count
- Only Y (no X) → boxplot

**Tooltips never pick the chart.** Fields in the Tooltips well are not
drawn, so the chart is the one you get without them: a category in X
with a measure in Tooltips still shows counted bars, a numeric column in
X still a histogram, a lone Y measure still a boxplot. A visual with
nothing but Tooltips fields shows the landing page.

Counted bars and histogram bins each stand for many rows, while a
Tooltips value belongs to one row. Their tooltips therefore list no
Tooltips field.

To try it, with iris loaded:

1. Drag `Species` into X and `row` into Detail. The visual counts rows:
   three bars of 50.
2. Drag `SepalLength` into Tooltips and leave it summed. The three bars
   stay as they were.

**Don't summarize:**
Measure fields (Y, Size, Tooltips) support the "Don't summarize" option.
Right-click the field in the well → select "Don't summarize".
This shows raw data without aggregation (no SUM/AVG) — each data point
keeps its original value. Especially important for scatter plots where each point
should represent an individual observation.

**Date/DateTime:** Date fields can be dragged to X with "Don't summarize"
as raw values. The time scale is automatically detected.

The visual has:
- **Landing page** when no data is assigned
- **Error page** with error message on problems
- **Rendering events** for PDF/PPT export
- **Host palette** — colors match the report theme
- **Format Pane** via FormattingModel API (`getFormattingModel`)
- **Cross-filtering** — click on a data point filters other visuals
- **ThemeDataColor** — PBIR template colors are automatically resolved
- **Accessibility** — ARIA, keyboard navigation, focus ring, high contrast
- **Style presets** — Grey/Minimal/Dark via PBI native style selection

### Format Pane (FormattingModel API)

The Format Pane uses the new `getFormattingModel()` API (instead of `enumerateObjectInstances`).
The settings use Grammar of Graphics vocabulary with a native Power BI look & feel.

#### Layer Cards (CompositeCard with Groups)

Each layer (1–3) is a **CompositeCard** with collapsible groups.
The top-level toggle switch activates/deactivates the layer.

**Auto is never a black box:** once the data resolves a layer, its card
title shows what is actually drawn — `Layer 1 · Auto (Bar)` for the auto
choice, `Layer 2 · Line` for an explicit type. The specialized cards
(Boxplot, Histogram, Smooth) appear only while their geom is really
active after auto resolution, keeping the pane short.

| Group | Slices | Visibility |
|-------|--------|------------|
| **General** | Type, Y field, X field | Always |
| **Appearance** | Transparency, Size, Color, Stroke width, Line type, Orientation | Always (some slices conditional) |
| **Point** | Shape, Fill color | Only when Type = Point or Auto |
| **Position & Layout** | Position, Bar alignment, Width, Jitter width/height, Nudge X/Y, Filter rows, Repel labels, Horizontal/Vertical justification, Label template | Always (sub-slices conditional) |
| **Pattern** | Pattern angle, spacing, density, color | Only when Type = Bar, Crossbar or Auto |
| **Line & Arrow** | Line cap, Line join, Show arrow, Arrow position/type/length/angle | Only when Type = Line, Area, Smooth or Auto |

**Conditional visibility:** Slices and groups appear only when relevant:
- Point group: visible for `point` and `auto` geom types
- Line & Arrow group: visible for `line`, `area`, `smooth` and `auto`
- Bar alignment & Orientation: visible for `bar`, `col`, `histogram` and `auto`
- Jitter width/height: visible only when Position = `jitter`
- Width: visible for `bar`, `col`, `histogram` and `auto`
- Nudge X/Y: visible only when Position = `nudge`
- Stroke width: visible for `point`, `pointrange`, `bar`, `col` and `auto` — the
  outline of two-tone points and of bars. A bar draws an outline
  (`#333333`) only once the report sets Stroke width
- Pattern group: visible for `bar`, `col`, `crossbar` and `auto`; it
  draws only with a field in the **Pattern** well
- Horizontal/Vertical justification: visible for `text` while Repel labels is off
- Arrow detail slices: visible only when "Show arrow" is toggled on
- Line type: visible for line-like geoms and point (borders)

#### Other Cards

| Card | Slices | Type |
|------|--------|------|
| **X Axis** (`scaleX`) | Scale Type, Axis Title, Position (Bottom/Top), Reverse order, … | AutoDropdown + TextInput + ToggleSwitch |
| **Y Axis** (`scaleY`) | Scale Type, Axis Title, Position (Left/Right), Reverse order, … | AutoDropdown + TextInput + ToggleSwitch |
| **Color scale** (`scaleColor`) | Values (`scale_colour_manual`) | TextInput |
| **Fill scale** (`scaleFill`) | Values (`scale_fill_manual`) | TextInput |
| **Pattern scale** (`scalePattern`) | Values (ggpattern `scale_pattern_manual`) | TextInput |
| **Legend** (`legend`) | Show Legend, Position | ToggleSwitch + AutoDropdown |
| **Theme** (`theme`) | Background, Grid, Text, Paper, Font Size | ColorPicker + NumUpDown |
| **Boxplot** (`boxplot`) | Whisker length, Notch, Notch width*, Variable width, Staple width, Fatten, Box width, Fill color, Outlier show/size*/shape* | Conditional: * only when toggle on |
| **Histogram** (`histogram`) | Bins*, Bin width, Boundary, Closed side, Pad, Fill color | Conditional: * hidden when binwidth > 0 |
| **Smooth** (`smooth`) | Method, Show CI, Level*, Span*, Output points, Full range, Ribbon color*/opacity*, Line width | Conditional: * based on method/SE toggle |

**Context-dependent cards:** Boxplot, Histogram and Smooth cards only appear
when at least one active layer uses that geom type (or when a layer is set to Auto).

The settings classes are defined in `src/formatting-settings.ts`.

### Multi-Layer (3 Layers)

ggpbi supports **3 independent geometry layers** in the Format Pane.
Each layer has its own type (bar, point, line, area, text, boxplot, histogram, smooth)
and its own style options organized in collapsible groups.

**How it works:**

1. **Layer 1** is active by default (auto) — data from first **Y** field
2. **Layer 2** is disabled by default — data from second **Y** field (drag two measures to Y)
3. **Layer 3** is disabled by default — data from third **Y** field
4. Activate a layer = **toggle on** in the respective layer card
5. Each layer has its own settings organized in collapsible groups: General, Appearance, Point, Position & Layout, Pattern, Line & Arrow
6. **Render order**: Layer 1 is drawn first (bottom), Layer 2 in the middle, Layer 3 on top

**Example: Combo chart (bar + line)**

1. Layer 1: Type = bar, Transparency = 0.85
2. Layer 2: Toggle on, Type = line, Size = 2, Linetype = dashed

**Example: Scatter + trend (points + smooth)**

1. Layer 1: Type = point, Size = 5, Shape = diamond
2. Layer 2: Toggle on, Type = smooth, Transparency = 0.5

**Example: Grouped bar chart**

1. Layer 1: Type = bar, Position = dodge
2. Assign color field (series) → bars side by side per category

**Auto-Geom:** Layer 1 defaults to "Auto" — the chart type
is detected based on the assigned data fields (see [Auto-Geom](#auto-geom)).

### Tooltips (PBI native)

In the Power BI context, native PBI tooltips are used (`host.tooltipService`).
In browser mode (demo), DOM-based tooltips appear as usual.

PBI tooltips automatically show all mapped fields (x, y, color, size,
label) and support cross-filtering via SelectionId.

Each tooltip row is named by its field as it appears in the field well:
the column name for a "Don't summarize" field (`mpg`), the measure name
for an aggregated one (`Average of mpg`), and a field you renamed in the
well under its new name. A bar chart that counts rows (only a category in
X) names its height `count`, like the y axis.

To try it, with mtcars loaded:

1. Put `wt` on X, `mpg` on Y and `hp` on Size, each set to "Don't summarize".
2. Hover a point. The tooltip lists `wt`, `mpg` and `hp` with that car's
   values.
3. Switch `mpg` back to an aggregation (say Average). The row now reads
   `Average of mpg`.

Fields in the **Tooltips** well add rows of their own, after the mapped
fields: first the "Don't summarize" columns, then the measures. Each row
is named like the others, by its field (`qsec`, `Sum of hp`), and shows
the value of the hovered mark's row. A field that already has a row, such
as `mpg` in both Y and Tooltips, is listed once. Counted bars and
histogram bins stand for many rows, so they list no Tooltips field (see
*Tooltips never pick the chart* under [Data Roles](#data-roles-aesthetics)).

To try it, with mtcars loaded:

1. Put `wt` on X and `mpg` on Y, both set to "Don't summarize".
2. Drag `qsec` into Tooltips and set it to "Don't summarize".
3. Drag `hp` into Tooltips as well and leave it summed.
4. Hover a point. Below `wt` and `mpg` the tooltip lists `qsec` and
   `Sum of hp` with that car's values.

### Cross-Filtering (SelectionManager)

Click on any mark → the ggpbi visual tells Power BI which rows it stands
for. Other visuals in the same report react accordingly.

| Click on | Selects |
|---|---|
| a point, a label, a segment, a point-range, a bar | its own row |
| a counted or summed bar (several rows per bar) | every row it adds up |
| a histogram bin | exactly the rows it counted |
| a line | its whole series — the rows with its colour and group, inside its facet panel |
| an area band, a density curve, a smooth line or band | its whole series — the rows with its colour, inside its facet panel |
| a box (outliers included) or a violin | its category on the x axis, within its colour (a box with only a Y field: all its rows) |
| a legend entry, a categorical axis label | every row of that group |
| a reference line, a label connector, an axis title | nothing |

Thin lines are easy to hit: each line, area outline and curve carries an
invisible 24 px wide hit path (the WCAG minimum target size), so a tap on
a phone lands. Points always win: the click targets of lines, bands,
boxes and violins sit below every layer, so a point drawn under a trend
band keeps its click and its tooltip. With a field in Color, each
selection names the category **and** the colour series, so a click on one
line filters the report to that colour. To try it: draw a line chart with
a field in Color, click one line — the other lines fade and the report
filters to that series.

- **Single selection**: Click on a data point — clicking it again always
  deselects (the visual adopts the SelectionManager's resolved state after
  every call, so highlight and report cross-filter cannot drift apart)
- **Multi-selection**: Shift+click
- **Group selection**: Click a **legend entry** or a **categorical axis
  label** to select every data point of that group; clicking the same
  group again clears it, Shift+click adds further groups. Continuous and
  time axis labels are not clickable (a numeric tick is a scale position,
  not a data group).
- **Clear selection**: Click on the background
- **How it looks**: unselected marks fade, selected ones keep their own
  look — no outline, no extra marks. The **Selection** card in the Format
  Pane switches *Style* to **Grey** (unselected marks turn grey instead)
  and sets *Fade to* (default 0.3, a share of each mark's own opacity).
  To try it: click a bar, then switch *Style* to Grey — the selection
  redraws in grey.
- **Right-click**: opens Power BI's own data-point menu — *Drill through*,
  *Include* / *Exclude*, *Show as a table* — for the mark under the
  cursor when it stands for a single row, otherwise (a line, a box, a
  counted bar, a histogram bin) and on empty plot area for the visual as
  a whole. The host
  renders and positions the menu; ggpbi only reports where the click
  landed and which point it hit. Right-clicking never changes the
  selection.
- **Dashboards**: where Power BI disallows interaction (a pinned tile),
  clicks do nothing — no selection, no fading, no menu.

### Selections from other visuals

Click a column in another visual on the same page, and a ggpbi visual
shows which part of its data belongs to that selection — the way Power
BI's own visuals do. The selected share is drawn solid, with the same
geometry, over the full mark, and the full mark takes the selection look.
A bar of 100 of which 30 belong to the selection shows 100 faded and 30
solid. The axes stay where they are.

Power BI sends, next to each value, the part of it that is selected
(`null` when the row is not part of the selection):

| Power BI sends | The visual shows |
|---|---|
| nothing (no selection elsewhere) | the chart exactly as drawn |
| `null` for every row (the selection matches nothing here) | every mark faded |
| `null` | the row is not selected: faded |
| `0` | the row is selected with the value 0: nothing solid to draw, but a point or label keeps its look |
| a value below the full value | faded full mark, solid share |
| the full value | the solid share covers the faded mark |

| Chart | The selected part |
|---|---|
| bars and columns | a solid bar from 0 to the selected value, in the bar's own band (dodged bars: in their own slot) |
| stacked and filled bars | one solid share per colour series inside its segment, from the segment's base; never longer than the segment |
| counted and summed bars | the count or the sum of the selected rows |
| histogram | the count of the selected rows in each bin; the density and scaled variants divide by the full totals, so the share stays inside its bin |
| line | a solid line through the selected values over the faded line, with gaps where rows are not selected; a single selected row gets a dot |
| area | a solid area from 0 to the selected values over the faded area (and its outline); a single selected row gets a dot |
| points, labels (stacked and dodged too), segments, point ranges, line ranges, error bars, crossbars | selected rows keep their look, the others fade; an interval (its caps, box and middle line included) keeps or fades as a whole, it has no value from 0 to share |
| boxplot, violin, density, smooth | the whole mark keeps its look when any of its rows is selected, and fades when none is |

The last row is a first version: a box does not yet redraw for the
selected rows alone. A measure that is not a sum (an average) can select
more than its bar shows: a single bar then draws the taller share as it
is, up to the edge of the plot area; a stacked share stops at its
segment; and the axis does not move.

- **How it looks**: the faded part takes the **Selection** card — *Style*
  Fade or Grey, and *Fade to*. The solid share keeps the layer's own
  colour, and a hatched bar (`aes(pattern)`) keeps its hatch in the share
  and fades with it; *Grey* paints it plain grey, as a click does. A bar
  layer with a *Selected bar color* draws the share in that
  colour, and its bars keep their own look at full strength, as for a
  click in the visual itself. In high contrast mode the share of a bar
  has the same outline as the bar. Legends and end points or end labels
  do not change, as in Power BI's own visuals.
- **Tooltips**: hovering a mark adds a *Selected* row with the selected
  value, e.g. *Selected: 30* under *Sum of hp: 100*.
- **Your own selection wins**: click a mark in the ggpbi visual while
  another visual's selection is shown, and the ggpbi visual shows only its
  own selection (solid shares hidden). Clear it, and the other visual's
  selection shows again.
- **Edit interactions**: Power BI decides per target visual how a
  selection reaches it — *Format → Edit interactions*, then the icon above
  the ggpbi visual. **Highlight** sends the selected share as described
  here; **Filter** sends only the selected rows, and the visual redraws on
  them.

To try it: put a native clustered column chart with mtcars `cyl` and the
count of rows next to a ggpbi bar chart with `gear` in X and Sum of `hp`
in Y. Choose *Format → Edit interactions*, set the icon above the ggpbi
visual to **Highlight**, and click the 6-cylinder column: each ggpbi bar
shows the horsepower of its 6-cylinder cars solid over the faded total.
Switch the *Selection* card to *Grey* and the faded part turns grey.

### Guidance Pages (landing, empty data, errors)

The visual never shows raw exceptions to report users:

- **Landing page** (no fields assigned): explains that any field on X or Y
  produces a chart automatically, with quick examples.
- **No data page** (fields assigned, but filters return zero rows): says
  so explicitly instead of pretending fields are missing.
- **Error hints**: known rendering errors are translated into
  action-oriented messages — e.g. a non-numeric field on a numeric axis
  suggests swapping the field or setting the axis scale to Category. The
  raw technical message stays visible as a small muted detail line for
  debugging (`src/friendly-errors.ts`).

Two of those hints exist because the obvious message would send you after
the wrong problem:

- **"… is empty right now"** — the field is bound and of the right type,
  but every value is blank under the current filters: a measure returning
  BLANK, or a slicer selection with no matching rows. This is separated
  from the type errors on purpose; *"use a number field instead"* is bad
  advice for a measure that is simply empty at the moment. Widen the
  filter and the chart returns on its own.
- **"Not enough data for a … curve"** — density, violin and the other
  shape-computing geoms need at least two values per group. With a single
  observation there is no distribution to estimate, so the message names
  the stat instead of blaming the field.

Both are covered by `tests/empty-data.test.ts`, which also pins the
harmless cases: a single row, a constant value, mixed NaN, extreme
magnitudes and an empty data set all render rather than throw.

### Debug view: the code behind the chart

The Format Pane builds charts by clicking, which leaves nothing to read or
copy. **Theme → Show ggpbi code (debug)** overlays the fluent chain that
would produce the same chart:

```typescript
ggpbi()
  .data(data)
  .aes({ x: 'wt', y: 'mpg', color: 'cyl', label: 'name' })
  .geom('point', { size: 5, alpha: 0.8 })
  .geom('smooth', { method: 'lm' })
  .scale({ y: { labels: 'compact' } })
  .size(760, 460)
  .renderTo(element);
```

Three properties make it trustworthy:

- **Field names are the ones in your wells.** Power BI binds internal keys
  (`yRaw1`, `x`); the code names what you dragged in, so it runs as shown.
- **It is the mapping you made, not the one after computing.** A count bar
  rewrites `y` to `__count` internally — the code shows the `x` mapping
  that produces that count.
- **Only non-defaults appear.** A dump of every resolved option would bury
  the two lines that matter. What does appear, appears whole: arrays,
  the report palette included, are spelled out in full — the code hides
  nothing behind a summary.

It is an *overlay*: switching it on never resizes the chart underneath, and
switching it off leaves the plot exactly as it was. **Copy** puts the text
on the clipboard where the host allows it; the block is selectable either
way, so `Ctrl+C` always works. In the fluent API: `.showCode()`.

Use it to learn the API from a chart you built by clicking, to lift a
report chart into the library, or to attach a reproducible example to a
bug report.

### Editing the code

In Power BI the code is not just readable — the block itself is the
editor. Click into it and type: the syntax colours and the greyed lines
stay live while you edit, because the highlight re-renders on every
keystroke. As soon as the text differs from the chart, **Apply** and
**Cancel** appear. Apply re-renders the chart from your code; a mistake
shows up as an error line with a line number and nothing changes until it
parses. While an edit is applied the header reads *ggpbi code (edited)*.
Applied edits are durable: closing the panel keeps the chart exactly as
you left it — there is no reset. Deleting a line is an edit like any
other; the setting it carried returns to its Format Pane default and
stays there.

To try it: bind some fields, switch on **Theme → Show ggpbi code
(debug)**, click into the code, and change `.geom('col')` to
`.geom('line')` — or add a second layer like
`.geom('smooth', { method: 'lm' })`.

**Or open it from the visual's own menu.** The **…** menu in the visual
header carries an **Edit** entry (Power BI's advanced edit mode): it pops
the visual into focus view with the editor open, whatever the Format
Pane toggle says — the same door Deneb users know. Leaving the focus
view hands control back to the pane. In this mode the panel has no ✕;
the whole view is the editor.

**The panel carries its own controls.** In the header: a **language
switch** cycling ggpbi → ggplot2 → ggpbir, a **Vim** switch, and **✕**
to close the overlay. All three write the matching Format Pane property
(`codeSyntax`, `vimMode`, `showCode`) — the panel is pane state, so its
buttons are pane writes; reopen it any time via **Theme → Show ggpbi
code (debug)**.

**Or speak ggplot2.** **Theme → Code syntax** switches the block to R:

```r
ggplot(data, aes(x = wt, y = mpg, colour = cyl)) +
  geom_point(alpha = 0.6, size = 3) +
  geom_smooth(method = "lm") +
  facet_wrap(~ cyl, ncol = 3)
```

**Or read the report file itself.** The third language, **ggpbir**,
shows the visual as the `visual.json` this guide's
[ggpbir reference](ggpbir-reference.md) documents: `query.queryState`
(your wells) and `objects` (the Format Pane state, PBIR-literal encoded,
`"Value": "'point'"` and all). Only `objects` is editable — the rest is
greyed out, and applying validates every name against the pane before
persisting, so a typo cannot corrupt the report. Edit
`"alpha": { "expr": { "Literal": { "Value": "0.4D" } } }`, apply, and
the slider moves. A block copied from here pastes straight into a
`.pbip` report file, and back.

The same editor, the same apply — you can paste a chart from an R script
and watch it render against your Power BI data. The dialect covers what
ggpbi covers: the `geom_*` family above, `scale_x/y_log10 /
_continuous(limits = c(…), labels = …)`, `facet_wrap` / `facet_grid`
(with a formula or `vars()`: `facet_grid(cols = vars(column))`),
`ggh4x::force_panelsizes(rows =, cols =)`,
`theme_minimal()` / `theme_dark()` / `theme_ggpbi(…)`,
`labs(subtitle = …)`, `gghighlight(c(…))` — plus the spellings fingers
type: positional `aes(wt, mpg)`, `geom_bar(stat = "identity")`, numeric
shapes (`shape = 17`) and linetypes. Anything outside the dialect
(`stat_summary`, per-layer `aes()`, `labs(title = )`) fails loudly with
a line number rather than being silently dropped. Field names still
come from the wells, in both languages.

**Vim, optionally.** `Ctrl+M` in the editor toggles modal editing — no
button, just the `-- NORMAL --` / `-- INSERT --` badge next to the panel
title; whoever recognises it needs no more. The named switch lives in the
Format Pane (**Theme → Vim mode**), which also makes it report-wide
material: set `vimMode` for the ggpbi visual in a report theme's
`visualStyles` and every ggpbi visual in the report starts modal.
`Ctrl+M` always overrides for the session. And it is not a subset: the
editor is CodeMirror with its full vim emulation — the same one Replit
and Obsidian ship. Motions, operators, counts, text objects (`ciw`,
`di(`), visual mode (`v`, `V`), registers, marks, search (`/`, `n`,
`N`), the `.` repeat — if your fingers know it, it almost certainly
works. The badge next to the panel title names the mode
(`-- NORMAL --`, `-- INSERT --`, `-- VISUAL --`). In normal mode the
cursor is vim's block, sitting *on* a character. `Esc` leaves insert
mode — and because some hosts claim that key for themselves, `Ctrl+[`,
vim's own synonym, always works too.

Modal editing applies by itself: whenever the editor is back in normal
mode with changed text — `Esc` after typing, or any normal-mode edit
like `dd` — the chart re-renders immediately. In normal mode, what you
see *is* the chart. A parse error shows in the strip and leaves the
chart as it was. The plain editor (vim off) keeps its explicit
**Apply**/**Cancel** instead.

**Edits write back into the Format Pane.** Applying
`.geom('line', { alpha: 0.5 })` sets the layer card's type dropdown and
alpha slider — the edit becomes persisted report configuration, exactly
as if you had clicked it. Editor and pane are two doors into the same
room: change something in either, the other follows. Until the pane has
echoed the new values, a session overlay bridges the gap; the *(edited)*
label stays only for the parts the pane cannot hold —

- **field bindings** (`.aes(…)`, the facet field): wells are filled by
  drag and drop, no visual can write them;
- a **seventh layer** and beyond — a report holds six layers (the pane
  shows the cards of layers 4 to 6 only while they are on);
- **scale limits** (`min`/`max`) and free-text subtitles — no slice yet;
- geom-card details (histogram `bins`, smooth `method`, …) — v1 keeps
  them overlay.

Those parts remain session-only: closing the report drops them.
Everything else survives — it lives in the report now. That includes
deletions: removing `.theme({ panelFill: '#333333' })` writes the
default panel fill back to the pane, so the chart keeps its reverted
look after the overlay closes.

What editing can and cannot do:

- The chain is parsed, never executed — the same rules as the generated
  code: strings, numbers, booleans, arrays, nested objects and
  `new Date('…')`. Function bodies (like a `filter:` arrow) are accepted
  but not run; the chart keeps its live behaviour for them.
- Whatever the code cannot show is preserved: the data itself, the
  host services and the viewport.
  Applying the generated code unchanged changes nothing.
- Fields still come from the wells. `.aes({ x: 'Month' })` names what you
  dragged in; naming a field that is not bound draws nothing for it.
- A call you delete is gone: remove `.facet(…)` and the chart unfacets;
  remove a `.geom(…)` line and that layer disappears. `.data(…)`,
  `.size(…)` and `.renderTo(…)` are ignored — data and viewport belong to
  the host — and appear greyed out to say so.

### Moving the Visual (platform limitation)

Custom visuals can only be moved by grabbing their header/title area —
a Power BI platform limitation for sandboxed visuals, not a ggpbi
choice. An earlier experiment that made the visual body transparent to
the mouse (`pointer-events: none` on the container) backfired in
Desktop: the host then could not select the visual by clicking it at
all. The container therefore keeps normal pointer events; only the SVG
root stays pass-through so clicks reach the marks and the background.

### ThemeDataColor (PBIR Templates)

PBIR templates store colors as `{ ThemeDataColor: { ColorId: 0, Percent: 0 } }` instead of hex values.
ggpbi resolves these expressions automatically:

- **Hex string** → used directly
- **`{ solid: { color } }`** → Power BI standard format (the host resolves a
  report's expression to this before the visual sees it)
- **`{ expr: { Literal: { Value: "'#hex'" } } }`** → the PBIR expression,
  also inside `solid.color` — applied even when it arrives unresolved
- **`{ ThemeDataColor: { ColorId, Percent } }`** → color from host palette + brightness adjustment

In a report file (`visual.json`) write colours as the expression —
`{ "solid": { "color": { "expr": { "Literal": { "Value": "'#416B84'" } } } } }`,
the form Desktop writes. The bare `{ "solid": { "color": "#416B84" } }` is the
theme-file form; in `visual.json` the service drops it (see the
[ggpbir reference](ggpbir-reference.md#value-encoding)).

The function `resolveColor()` in `src/powerbi.ts` handles the resolution.
`adjustBrightness()` adjusts brightness by percent (positive = lighter, negative = darker).

In the Format Pane, the user can choose a **color** via the ColorPicker (Style → Color).
This overrides the default geom color.

### Accessibility (WCAG 2.1 AA)

ggpbi supports accessibility for EAA compliance and AppSource certification:

**ARIA attributes:**
- SVG: `role="img"`, `aria-label` (derived from axis titles)
- Geom layer: `role="list"`, `aria-label="Data points"`
- Individual marks (bars, points, text): `role="listitem"`, `aria-label` with data values, `tabindex="0"`

**What a mark reads:** each mark's `aria-label` gives its position and
value the way the axes print them, in the report language — what a
screen reader announces when the mark has focus.

| Mark | `aria-label` | Example (German report) |
|------|--------------|-------------------------|
| bar, column, point, text, pointrange | `x: y` | `Dez. 2025: 5,1` |
| horizontal bar | `category: value` | `South: 2350` |
| histogram bar | `bin start–bin end: count` | `7,5–12,5: 3` |
| boxplot | `x: median …, Q1 …, Q3 …, n=…` | `a: median 2,7, Q1 2, Q3 2,9, n=3` |
| segment | `x → xend` | `Jan. 2024 → März 2024` |

- **Dates** follow the axis's date format (**Date format** in the Format
  Pane, `dateLabels` in code, or what `auto` picks for the ticks), but
  never coarser than the data are spaced: monthly bars under an axis
  that labels whole years still read their month ("Dez. 2025"). A day
  always comes with its year ("31. Dez. 2025", "Dec 31, 2025").
- **Numbers** use the axis's label format, display unit and decimal mark,
  one digit finer than the axis, like an end label: 5.14159 on an axis
  of 0, 1 … 5 reads "5,1". Fixed decimal places on the axis
  (**Decimal places**, `labelDecimals`) hold for the marks too: "5,10".
  A whole number reads without padding: a count of 10 is "10", also on
  an axis that steps by 2.5. Bin edges are not rounded to the axis: a
  bin from 7.5 to 12.5 reads "7,5–12,5" under ticks of 10, 20, 30.
- **Filled bars** (`position: 'fill'`) read their share as the axis
  prints it — "a: 25%" on a percent axis — not the raw value, which the
  axis does not show.
- **Categories** read as the axis shows them.

Line and area layers draw one path per series and carry no per-point
label.

```typescript
// Try in the browser: monthly values, German report language
const monthly = Array.from({ length: 24 }, (_, i) => ({
  month: new Date(2024, i + 1, 0),       // month ends, Jan 2024 … Dec 2025
  value: 2 + (i % 4) + 0.14159,
}));
ggpbi()
  .data(monthly)
  .aes({ x: 'month', y: 'value' })
  .geom('col')
  .format({ locale: 'de-DE' })
  .renderTo(el);
el.querySelector('.ggpbi-bar')?.getAttribute('aria-label');  // → "Jan. 2024: 2,1"
```

In Power BI the report language sets the locale. To hear it, turn on
Narrator (`Ctrl + Win + Enter`), press `Tab` into the visual and walk the
marks with the arrow keys.

**Keyboard navigation:**
- `Tab` → focus on SVG, then on individual data points
- `Arrow right/left` → next/previous data point
- `Enter`/`Space` → select data point (toggle)
- `Escape` → clear selection

**Focus ring:**
- Keyboard-focused elements show a blue outline (`2px solid #118DFF`)
  once a key has been pressed; a mouse click or tap never draws it, also
  in Power BI Desktop, whose browser would otherwise show it on a click
- Mobile webviews (Power BI Mobile) show no grey tap flash over a tapped
  mark, line or label — the selection itself is the feedback

**High contrast:**
- Power BI high contrast mode is automatically detected
- Bars and points receive visible strokes (2px)
- Activation: `theme({ isHighContrast: true })` or automatically via `host.colorPalette.isHighContrast`

```typescript
// Try in the browser:
ggpbi()
  .data(data)
  .aes({ x: 'x', y: 'y' })
  .geom('bar')
  .theme({ isHighContrast: true })
  .renderTo(el);
// → Press Tab, then arrow keys for navigation
```

### Style Presets (PBI native style selection)

ggpbi supports the PBI native style selection (like tables/matrix). The theme properties
(background, grid, text, paper, font size) are exposed as `objects` in `capabilities.json`
and can be configured via PBI style presets.

**Included presets** (`ggpbi-theme.json`):

| Preset | Background | Grid | Text Color |
|--------|-----------|------|------------|
| **Grey (Default)** | `#EBEBEB` | `#ffffff` | `#333333` |
| **Minimal** | `#ffffff` | `#e0e0e0` | `#333333` |
| **Dark** | `#2d2d2d` | `#444444` | `#e0e0e0` |

**Setup:**

1. In Power BI Desktop: View → Themes → Browse → load `ggpbi-theme.json`
2. Select visual → Format Pane → Style Presets → choose preset

Alternatively, the theme properties can be adjusted directly in the Format Pane under "Theme".

**Color palette:** The color palette ALWAYS comes from the PBI report theme (host palette).
Style presets and manual theme settings never override the palette.

---

## Tests

```bash
npm test            # run all tests (currently ~349)
npm run test:watch  # vitest in watch mode
npm run build       # compile TypeScript

---

## Development

```bash
npm install          # dependencies
npm run build        # compile TypeScript
npm run dev          # watch mode
npm run demo:build   # build demo bundle
npm test             # tests
```

### Architecture

```
src/
├── types.ts        Types (DataPoint, AesMapping, GeomConfig, PlotSpec)
├── auto-geom.ts    Auto-geom selection (inferScaleLevel, inferGeom)
├── bind-data.ts    Bind data → aesthetics + validateAes()
├── scales.ts       Scales (linear, log, sqrt, time, band/ordinal)
├── geoms/          Geometries (point, line, bar, col, area, text, boxplot)
├── render.ts       Render pipeline (axes, layers, faceting)
├── facet-layout.ts Facet grid geometry (outer axes, row heights, column widths)
├── index.ts        Fluent API + exports
├── theme.ts        Theme system (ggplot2-style)
├── tooltip.ts      Tooltips
├── selection.ts    Selection/filtering
├── legend.ts       Legend
├── powerbi.ts      DataView conversion
├── pbi-visual.ts   Power BI IVisual class
└── formatting-settings.ts  FormattingModel settings (GoG vocabulary)
```
