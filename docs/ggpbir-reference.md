# ggpbir Syntax Definition

> **ggpbir** is ggpbi's subset of PBIR — everything you need to define a valid
> ggpbi visual in a Power BI Enhanced Report (`.pbir`).

This document is the **complete specification** and the editing contract for
tooling: if you can write a valid `visual.json` following this reference, you
can build or modify any ggpbi chart without opening Power BI Desktop. It is
written to be sufficient on its own — an editor (human or LLM) should not need
the general PBIR documentation for ggpbi work.

**JSON Schema**: [`ggpbir.schema.json`](ggpbir.schema.json) validates a whole
ggpbi `visual.json` — field wells, objects, container. Validate every edit
against it; property typos and wrong enum values fail there instead of
rendering as a silently-default chart. The schema is generated from
`capabilities.json` (the file the visual itself parses) by
`npm run ggpbir-schema`, and the test suite regenerates and compares it, so
it cannot drift from what ggpbi accepts. The same tests validate every
example in this document and every visual in the demo report against it.

---

## Table of Contents

1. [File Structure](#file-structure)
2. [visual.json — Top Level](#visualjson--top-level)
3. [Position](#position)
4. [Visual Type](#visual-type)
5. [Field Wells — query.queryState](#field-wells--queryquerystate)
6. [Objects (ggpbir)](#objects-ggpbir)
   - [Value Encoding](#value-encoding)
   - [Layer Objects](#layer-objects-layer1--layer6)
   - [Scale Objects](#scale-objects-scalex-scaley)
   - [Discrete Colour Scale Objects](#discrete-colour-scale-objects-scalecolor-scalefill)
   - [Pattern Scale Object](#pattern-scale-object-scalepattern)
   - [Legend Object](#legend-object)
   - [Theme Object](#theme-object)
   - [Highlight Object](#highlight-object-gghighlight)
   - [Selection Object](#selection-object)
   - [Facet Object](#facet-object-small-multiples)
   - [Distribution Object](#distribution-object-density--violin)
   - [Reference Lines Object](#reference-lines-object)
   - [Smooth Object](#smooth-object)
   - [Boxplot Object](#boxplot-object)
   - [Histogram Object](#histogram-object)
7. [visualContainerObjects](#visualcontainerobjects)
8. [Filters](#filters)
9. [Rules and Invariants](#rules-and-invariants)
10. [Editing Recipes](#editing-recipes)
11. [Enumerations Reference](#enumerations-reference)
12. [Auto-Detection Rules](#auto-detection-rules)
13. [Complete Examples](#complete-examples)
14. [Accessibility & Interactivity](#accessibility--interactivity)

---

## File Structure

In a PBIR report, every visual lives in its own folder:

```
MyReport.Report/
└── definition/
    └── pages/
        └── <pageId>/
            ├── page.json
            └── visuals/
                └── <visualId>/
                    └── visual.json      ← this is what ggpbir defines
```

Each `<visualId>` is a 20-character unique identifier (e.g. `8f1e206eb6ad1e8a421d`).

---

## visual.json — Top Level

A complete ggpbi `visual.json` (skeleton — `…` marks sections detailed below):

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "<visualId>",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 600,
    "height": 400
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": { "queryState": { ... } },
    "objects": { ... },
    "visualContainerObjects": { ... },
    "drillFilterOtherVisuals": true
  }
}
```

| Property | Required | Description |
|----------|:--------:|-------------|
| `$schema` | yes | PBIR visualContainer schema URL. Current reports use `2.11.0`; Desktop upgrades old versions on open |
| `name` | yes | Unique ID, max 50 chars, **must match the folder name** the file lives in |
| `position` | yes | Placement and size on the canvas |
| `visual` | yes | Visual configuration (type, data, formatting) |
| `filterConfig` | no | Visual-level filters — Desktop-managed; ggpbi never requires one |
| `howCreated` | no | Origin tracking (`"Default"`, `"DraggedToCanvas"`, etc.) |
| `parentGroupName` | no | Group membership |
| `isHidden` | no | Hidden visual (for bookmarks) |
| `annotations` | no | Metadata annotations |

Inside `visual`:

| Property | Required | Description |
|----------|:--------:|-------------|
| `visualType` | yes | Always `"ggpbiGrammarOfGraphics"` |
| `query.queryState` | for any data | The field wells — see [Field Wells](#field-wells--queryquerystate) |
| `objects` | no | ggpbi formatting — see [Objects](#objects-ggpbir); everything has a working default |
| `visualContainerObjects` | no | Container frame (title, background) — see [visualContainerObjects](#visualcontainerobjects) |
| `drillFilterOtherVisuals` | no | Standard PBIR cross-filter flag; Desktop writes `true` |

---

## Position

```json
"position": {
  "x": 40,
  "y": 40,
  "z": 0,
  "width": 600,
  "height": 400,
  "tabOrder": 0,
  "angle": 0
}
```

| Property | Type | Required | Description |
|----------|------|:--------:|-------------|
| `x` | number | yes | Left edge (pixels from page left) |
| `y` | number | yes | Top edge (pixels from page top) |
| `z` | number | yes | Stacking order (higher = on top) |
| `width` | number | yes | Width in pixels |
| `height` | number | yes | Height in pixels |
| `tabOrder` | number | no | Keyboard navigation order |
| `angle` | number | no | Rotation in degrees |

---

## Visual Type

ggpbi registers with this identifier:

```json
"visual": {
  "visualType": "ggpbiGrammarOfGraphics"
}
```

The `visualType` value must match the GUID from `pbiviz.json`. For ggpbi this
is always `ggpbiGrammarOfGraphics`.

---

## Field Wells — query.queryState

`query.queryState` **is** the field wells. Each key is a data role (a well),
each `projections` entry is one field dragged into it. This is the single
place data binding lives:

> **There is no `dataRoleBindings` in PBIR 2.x.** Older material (including
> earlier versions of this document) shows a `dataRoleBindings` section next
> to `query` — no working visual has one, and adding it does nothing.
> Desktop derives the wells entirely from `queryState`.

```json
"query": {
  "queryState": {
    "x": {
      "projections": [
        {
          "field": {
            "Column": {
              "Expression": { "SourceRef": { "Entity": "mtcars" } },
              "Property": "wt"
            }
          },
          "queryRef": "mtcars.wt",
          "nativeQueryRef": "wt",
          "active": true
        }
      ]
    },
    "y": {
      "projections": [
        {
          "field": {
            "Aggregation": {
              "Expression": {
                "Column": {
                  "Expression": { "SourceRef": { "Entity": "mtcars" } },
                  "Property": "mpg"
                }
              },
              "Function": 0
            }
          },
          "queryRef": "Sum(mtcars.mpg)",
          "nativeQueryRef": "Sum of mpg"
        }
      ]
    }
  }
}
```

### Anatomy of a projection

| Property | Required | Description |
|----------|:--------:|-------------|
| `field` | yes | Full field expression — one of the three kinds below |
| `queryRef` | yes | Canonical name of the field in this query. **Must be consistent everywhere it appears** (sorts, filters reference it) and unique per projection |
| `nativeQueryRef` | no | Display name Desktop shows in the well (e.g. `Sum of mpg`) |
| `active` | no | Marks the projection driving drill/axis behaviour; Desktop sets it on the first x projection |

### The three field expression kinds

**Column** — a raw model column. `queryRef` is `Table.Column`:

```json
{
  "Column": {
    "Expression": { "SourceRef": { "Entity": "mtcars" } },
    "Property": "wt"
  }
}
```

**Measure** — a model measure (DAX). Same shape, `queryRef` is `Table.Measure`:

```json
{
  "Measure": {
    "Expression": { "SourceRef": { "Entity": "Stats" } },
    "Property": "Mean MPG"
  }
}
```

**Aggregation** — a column with a summarization applied ("Sum of hp").
Wraps a Column expression; `queryRef` is `Function(Table.Column)`,
`nativeQueryRef` is `"Function of Column"`:

```json
{
  "Aggregation": {
    "Expression": {
      "Column": {
        "Expression": { "SourceRef": { "Entity": "mtcars" } },
        "Property": "hp"
      }
    },
    "Function": 0
  }
}
```

| `Function` | Aggregation | `queryRef` prefix |
|:----------:|-------------|-------------------|
| 0 | Sum | `Sum(…)` |
| 1 | Average | `Avg(…)` |
| 2 | Count (distinct) | `CountNonNull(…)` / `Count(…)` |
| 3 | Min | `Min(…)` |
| 4 | Max | `Max(…)` |
| 5 | Count | `Count(…)` |
| 6 | Median | `Median(…)` |

The demo report exercises `Function: 0`; the other codes follow Power BI's
standard `QueryAggregateFunction` enum. A raw column with *Don't summarize*
is a plain **Column** expression — no wrapper.

### Available Data Roles

| Role | Kind | Max Fields | Maps to | Description |
|------|------|:----------:|---------|-------------|
| `x` | GroupingOrMeasure | 4 | `aes(x=)` | X axis — category or measure; extra measures become `x2`/`x3` for segment ends and point ranges, and any of `x1` … `x4` can be a layer's own x (`xField`) or a vertical line's position (`vline`) |
| `y` | GroupingOrMeasure | 6 | `aes(y=)` | Y axis — multiple fields → one per layer |
| `color` | Grouping | 1 | `aes(color=)` | Color grouping (creates legend) |
| `fill` | GroupingOrMeasure | 1 | `aes(fill=)` | Bar fill by level (creates a fill legend). A column, or a measure that returns a text such as `"pos"` / `"neg"`; colours per level from `scaleFill.values`. With Color also bound, Color draws the bar outline |
| `pattern` | GroupingOrMeasure | 1 | `aes(pattern=)` (ggpattern) | Fill pattern by level for bar and crossbar layers: stripes or crosshatch over the bar's own fill. A column, or a measure that returns a text such as `"AC"` / `"FC"`; patterns per level from `scalePattern.values`. The same field in Fill (or Color) gives one merged legend |
| `size` | GroupingOrMeasure | 1 | `aes(size=)` | Point size (bubble charts). Binds as a measure or as a raw column — area-proportional, like ggplot2 `scale_size()` |
| `tooltip` | GroupingOrMeasure | ∞ | tooltip | Extra tooltip fields |
| `detail` | Grouping | 1 | detail identity | Row/item identity for one point per entity |
| `label` | GroupingOrMeasure | 1 | `aes(label=)` | Text labels for `geom_text`; blanks are skipped |
| `facet` | Grouping | 1 | `aes(facetCol=)` | Small multiples |

**Kind values:**
- `GroupingOrMeasure` — accepts both categories and measures
- `Grouping` — categories only. A Measure/Aggregation projection in a
  Grouping-only role (`color`, `detail`, `facet`) never reaches the visual

### Data Reduction

Power BI applies a data reduction algorithm when the dataset exceeds the limit:

```
dataReductionAlgorithm: { "sample": { "count": 30000 } }
```

Maximum **30,000 rows** are sent to the visual — **sampled across the
result**, not the first 30,000. Source tables are usually sorted by date,
region or amount, so `top` would hand the visual a systematically biased
slice. When the reduction bites, the plot says so above the panel
(*"showing a sample of 30,000 rows — the source has more"*), regardless
of the `theme.subtitle` setting.

---

## Objects (ggpbir)

The `objects` section is the heart of ggpbir. It controls all visual formatting:
layers, scales, legend, theme, boxplot parameters.

```json
"visual": {
  "visualType": "ggpbiGrammarOfGraphics",
  "objects": {
    "layer1": [{ "properties": { ... } }],
    "layer2": [{ "properties": { ... } }],
    "layer3": [{ "properties": { ... } }],
    "layer4": [{ "properties": { ... } }],
    "layer5": [{ "properties": { ... } }],
    "layer6": [{ "properties": { ... } }],
    "scaleX": [{ "properties": { ... } }],
    "scaleY": [{ "properties": { ... } }],
    "scaleColor": [{ "properties": { ... } }],
    "scaleFill": [{ "properties": { ... } }],
    "scalePattern": [{ "properties": { ... } }],
    "legend": [{ "properties": { ... } }],
    "theme":  [{ "properties": { ... } }],
    "highlight": [{ "properties": { ... } }],
    "selection": [{ "properties": { ... } }],
    "facet": [{ "properties": { ... } }],
    "distribution": [{ "properties": { ... } }],
    "referenceLines": [{ "properties": { ... } }],
    "smooth": [{ "properties": { ... } }],
    "boxplot": [{ "properties": { ... } }],
    "histogram": [{ "properties": { ... } }]
  }
}
```

These 21 names are the complete set — anything else under `objects` is
rejected by the schema. Each object is an **array of one element** containing
a `properties` map. Every property has a working default: an empty `objects`
(or none at all) renders the auto-detected chart.

### Value Encoding

All property values use Power BI's expression format:

| Data Type | Encoding | Example |
|-----------|----------|---------|
| String enum | `{ "expr": { "Literal": { "Value": "'value'" } } }` | `"'point'"` |
| Number | `{ "expr": { "Literal": { "Value": "number" } } }` | `"0.7D"` (`D` = decimal, `L` = whole number; bare `"0.7"` parses too) |
| Boolean | `{ "expr": { "Literal": { "Value": "bool" } } }` | `"true"` |
| Color (hex) | `{ "solid": { "color": { "expr": { "Literal": { "Value": "'#hex'" } } } } }` | `"'#e74c3c'"` |
| Color (theme) | `{ "solid": { "color": { "expr": { "ThemeDataColor": { "ColorId": n, "Percent": p } } } } }` | `ColorId: 0` |

**Important:** String values are wrapped in **single quotes** inside the JSON
string: `"Value": "'point'"` (not `"Value": "point"`). See
[Rules and Invariants](#rules-and-invariants) for the full encoding contract.

**Colours are expressions, too.** A hex colour in `visual.json` is a quoted
literal inside `solid.color` — exactly what Power BI Desktop writes. The
shorter `{ "solid": { "color": "#hex" } }` belongs to report **theme files**
(`visualStyles`) and to the `persistProperties` API; written into
`visual.json` it is dropped by the Power BI service, and the chart falls back
to its default colours (observed with ggpbi 0.5: every layer in the default
blue). The schema therefore rejects it. Whatever shape does reach the visual
— resolved, unresolved expression or bare literal — ggpbi applies.

**ThemeDataColor:**
- `ColorId`: Index in the report theme palette (0 = first color)
- `Percent`: Brightness adjustment (-100 to +100, 0 = no change)

ggpbi resolves theme colors automatically via `host.colorPalette`.

---

### Layer Objects (`layer1` … `layer6`)

Each layer is an independent geom with its own type and style.
Up to **6 layers** can be composed. `layer1` is enabled by default.

`layer4`, `layer5` and `layer6` are meant for report files: the Format
Pane always offers the cards of layers 1 to 3, and shows the card of a
later layer only while that layer is enabled. Set `enabled: true` in the
report file (or add a fourth `.geom(…)` in the code editor) and the card
appears with every setting; switch the layer off and it is gone again.
All six layers take the same properties.

#### All Layer Properties

| Property | Type | Default | Values | Format Pane | Description |
|----------|------|---------|--------|:-----------:|-------------|
| `enabled` | bool | L1: `true`, L2–L6: `false` | `true` / `false` | yes | Activate/deactivate layer |
| `type` | enum | `auto` | see [Geom Types](#geom-types) | yes | Geom type |
| `yField` | enum | `auto` | `auto`, `y1` … `y6` | yes | Which Y field this layer uses. An `hline` layer draws at it (`aes(yintercept =)`) |
| `xField` | enum | `auto` | `auto`, `x1` … `x4` | yes | Which X measure this layer uses (ggplot2 `aes(x =)` per layer). `auto` = the first; the others still feed segment ends and ranges. Only for measures in the X well (a category in X is every layer's x). A `vline` layer draws at it (`aes(xintercept =)`) |
| `legendLabel` | text | `""` | any text, `{Field}` | yes | The layer's own legend key, ggplot2 `aes(colour = "Plan")`: with no Color or Fill field, every labelled layer gets a key in its colour (`fill`), with its key shape (line → line, bar → square, point → circle) and `lineStyle`. In layer order; the same label on two layers is one key; a layer with no data has no key. `{Field}` takes the label from a field in the Tooltips well (blank → no key). See [Legend from layer labels](#legend-from-layer-labels) |
| `alpha` | number | `0.85` | 0–1 | yes | Transparency |
| `size` | number | `4` | 1–40 | yes | Point size / line width / font size. The default `4` means "auto": each geom keeps its own default (point 4, line 2, text 12, pointrange 1) — any other value overrides it. On an **area** layer it draws the upper edge as a line of that width in the layer colour (ggplot2 `geom_area(colour =, linewidth =)`); `alpha` then thins only the fill |
| `fill` | color | `""` (auto) | any color | yes | The layer's colour. Set, it wins over the Color and Fill wells for this layer (ggplot2: a parameter overrides the aesthetic); empty = the mapping's colour, else the geom default |
| `lineStyle` | enum | `solid` | see [Line Types](#line-types) | yes | Line dash pattern |
| `position` | enum | `identity` | see [Position Types](#position-types) | yes | Position adjustment |
| `orientation` | enum | `x` | `x`, `y` | yes | `x` = vertical, `y` = horizontal |
| `shape` | enum | `circle` | see [Shapes](#shapes) | no | Point shape |
| `pointFill` | color | `""` | any color | no | Fill for border shapes (21–25) |
| `strokeWidth` | number | `0.5` | 0–10 | no | Point layers: outline width of shapes 21–25. Bar layers: outline width in `#333333` — a bar draws no outline unless the report sets `strokeWidth` (`0.5` included); a white plan bar needs one |
| `just` | number | `0.5` | 0–1 | no | Bar alignment (0=left, 0.5=center, 1=right) |
| `width` | number | `0.9` | 0.01–1 | no | Bar layers: bar width as a fraction of the band (ggplot2 `width`). With `position: 'nudge'`, narrower bars let one bar stand in front of a shifted one. Text layers with `position: 'dodge'`: the dodge width, ggplot2 `position_dodge(width =)` — the same as the bars' width, so each label stands over its bar |
| `nudgeX` | number | `0` | any | no | `position: 'nudge'` (and text with `position: 'stack'` / `'fill'`, moved after stacking, `ggpp::position_stacknudge(x =)`): shift along x, ggplot2 `position_nudge(x =)`. Category axis: share of the distance between two categories (`0.08` = 8 %); numeric axis: data units; time axis: days; log/sqrt axes: transformed units |
| `nudgeY` | number | `0` | any | no | `position: 'nudge'` only: shift along y in the same units; positive = up |
| `patternAngle` | number | `45` | any | no | Bar and crossbar layers with a `pattern` field: stripe angle in degrees, counter-clockwise from horizontal (ggpattern `pattern_angle`) |
| `patternSpacing` | number | `6` | ≥ 2 | no | Distance between stripe centres in **px** (ggpattern `pattern_spacing` counts in fractions of the panel) |
| `patternDensity` | number | `0.35` | 0.05–1 | no | Stripe width as a fraction of the spacing (ggpattern `pattern_density`) |
| `patternColour` | color | `""` | any color | no | Stripe colour (ggpattern `pattern_colour`); empty = the theme ink |
| `stackVjust` | number | `1` | 0–1 | no | Text layers with `position: 'stack'` or `'fill'`: where a label sits in its bar segment, ggplot2 `position_stack(vjust =)` / `position_fill(vjust =)` — `0` the lower edge, `0.5` the middle, `1` the upper edge. A parameter of the position, apart from the text's own `vjust`. Pane: *Place in segment* |
| `jitterWidth` | number | `0.4` | 0–2 | no | Jitter width (fraction of bandwidth) |
| `jitterHeight` | number | `0` | 0–2 | no | Jitter height; fraction of bandwidth when Y is categorical |
| `lineEnd` | enum | `butt` | `butt`, `round`, `square` | no | SVG line cap |
| `lineJoin` | enum | `round` | `round`, `miter`, `bevel` | no | SVG line join |
| `step` | enum | `none` | `none`, `hv`, `vh`, `mid` | no | Line drawn as steps (`geom_step(direction =)`); line layers only |
| `arrowShow` | bool | `false` | `true` / `false` | no | Show arrowhead |
| `arrowEnds` | enum | `last` | `first`, `last`, `both` | no | Arrow position |
| `arrowType` | enum | `open` | `open`, `closed` | no | Arrow style |
| `arrowLength` | number | `8` | 2–30 | no | Arrow length (px) |
| `arrowAngle` | number | `30` | 5–90 | no | Arrow angle (degrees) |
| `repel` | bool | `false` | true/false | no | Text layers: labels find non-overlapping positions (like ggrepel); displaced labels get a connector line |
| `hjust` | enum | `center` | `left`, `center`, `right`, `inward` | no | Text layers: which point of the label sits on its position, ggplot2 `geom_text(hjust =)`: `left` = 0 (the text starts there), `center` = 0.5, `right` = 1 (the text ends there — right-aligned numbers, with `position: 'nudge'` and `nudgeX` into the column), `inward` = `hjust = "inward"`. Ignored with `repel` |
| `vjust` | enum | `middle` | `bottom`, `middle`, `top`, `inward` | no | Text layers: ggplot2 `geom_text(vjust =)`: `bottom` = 0 (the text stands above its position), `middle` = 0.5, `top` = 1 (it hangs below), `inward` = `vjust = "inward"`. Ignored with `repel` |
| `applyHighlight` | bool | `true` | true/false | no | Whether the Highlight object affects this layer; off = full colours (text layers: all labels) |
| `filter` | enum | `none` | `none`, `min`, `max`, `extremes` | no | Restrict the layer's rows: Min/Max keep the extreme row per category on the continuous axis, Extremes keeps both (dumbbell ends). Scales still train on the full data |
| `labelTemplate` | text | `""` | e.g. `{label} {x:.1%}` | no | Text layers: label template — placeholders `{label}`, `{x}`, `{y}`, optional d3-format spec after the colon. Line and area layers with `endLabel`: the end label's text (`Prior year`) |
| `endPoint` | bool | `false` | true/false | no | Line and area layers: a dot at the last point |
| `endLabel` | bool | `false` | true/false | no | Line and area layers: label the last point in the layer colour — the value as the y axis prints it, or `labelTemplate` |
| `endMarksAt` | enum | `last` | `last`, `yearEnds`, `both` | no | Line and area layers: where `endPoint` and `endLabel` mark the line — the last point, the last point of every completed calendar year on a time axis (values centred above their dots, none for the running year), or both. The values of one line share one precision (`6.6M`, `7.8M`, `9.0M`) |
| `endLegend` | bool | `false` | true/false | no | Line and area layers: the layer's `legendLabel` at its last point instead of in the legend (IBCS UN 2.3), right of the panel; values (`endLabel`) stay at their points, apart from the name |
| `lastFill` | color | `""` | any colour | no | Bar layers: colour of the last bar along the axis — the reporting month on a time axis (`aes(fill = month == max(month))`) |
| `selectedFill` | color | `""` | any colour | no | Bar layers: show a selection by colour — selected bars take this colour, the others keep their own look at full strength instead of fading or turning grey (Selection → Style); empty = the Selection style |

---

### Scale Objects (`scaleX`, `scaleY`)

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `type` | enum | `auto` | see [Scale Types](#scale-types) | Scale transformation. `category` / `ordinal` force a discrete axis (like R's `factor()`) — needed for bars and boxplots over numeric group codes |
| `min` | text | `""` (automatic) | a number, e.g. `'0'`, `'1.5'` or `'1,5'` | Lower axis limit, ggplot2 `limits = c(min, NA)`. Exact, not expanded. Empty or not a number = automatic. Ignored on date axes and when not below `max` |
| `max` | text | `""` (automatic) | a number | Upper axis limit, ggplot2 `limits = c(NA, max)`. The same `max` in several visuals gives them the same scale; for a limit from a measure use a `blank` layer |
| `label` | text | `""` (field name) | any string | Axis title |
| `labelFormat` | enum | `auto` | `auto`, `thousands`, `compact`, `currency`, `percent` | Number format for the tick labels. `auto` is ggplot2’s plain look (no group separators), `thousands` groups digits. Separators, symbols and compact suffixes follow the report locale — `1200000` renders as `1.2M` (en) or `1,2 Mio.` (de). Decimals come from the breaks (`scales::precision()`), the same for every label of a unit: `7.0M`, `7.5M` |
| `dateFormat` | enum | `auto` | `auto`, `year`, `monthYear`, `monthDay`, `date`, `dateTime` | Granularity of a time axis. `auto` follows the tick spacing; month names always come from the report locale |
| `labelUnit` | enum | `none` | `none`, `thousands`, `millions`, `billions` | One fixed display unit for every label, like Power BI's display units: `0M`, `500M`, `1,500M` (R `label_number(scale = 1e-6, suffix = "M")`). Applies to `auto` and `thousands` (which groups digits); `compact` picks its own units |
| `unitSuffix` | enum | `short` | `short`, `shortSpace`, `locale` | How `compact` and `labelUnit` name the unit (end labels follow): `short` = K, M, B, T as `scales::cut_short_scale()` (`7,6M` in German), `shortSpace` = with a space (`7,6 M`, like a Power BI format string `#,0,,.0 M`), `locale` = the report language's word (`7,6 Mio.`). Decimal and group marks always follow the locale |
| `labelDecimals` | enum | `auto` | `auto`, `0`, `1`, `2`, `3` | A fixed number of decimals on every tick label, like Power BI's value decimal places (ggplot2 `label_number(accuracy = 0.1)`): `7.0M`, `8.0M`. End labels use the same decimals. `auto` = as many as the breaks need |
| `dateBreaks` | text | `""` | e.g. `6 months`, `1 year`, `3 months`, `2 weeks` | Fixed spacing of a time axis's labels, ggplot2 `date_breaks`; empty = automatic |
| `dateLabelPosition` | enum | `break` | `break`, `period`, `periodMonths` | **scaleX only.** Where a time axis puts its labels: `break` on the break (ggplot2: "2025" under 1 January), `period` in the middle of the data between two breaks, like a Power BI hierarchy axis ("2025" over the months of 2025; a partial first year gets its own label). Tick marks stay on the breaks. Tapping a period label selects all rows of that period, tapping again clears. `periodMonths`: like `period`, with a line of short month names between the axis and the period labels whenever every month has room for its name (twelve months on a phone-wide chart, not thirty-six), so one chart serves a one-year and a three-year range; tapping a month name selects that month |
| `labelColor` | color | `""` | any colour | Tick label colour (ggplot2 `axis.text = element_text(colour =)`); empty = theme |
| `showLabels` | bool | `true` | true/false | `false` = no tick labels *and no room for them*, ggplot2 `theme(axis.text.y = element_blank())`; the ticks and grid stay |
| `position` | enum | `left` (scaleY), `bottom` (scaleX) | scaleY: `left`, `right`; scaleX: `bottom`, `top` | Side of the axis, ggplot2 `position = "right"` / `scale_x_discrete(position = "top")`. A top x axis takes its title along; with facets it sits above the top panels, outside their strips |
| `reverse` | bool | `false` | true/false | Reverse the order of a discrete axis, ggplot2 `scale_y_discrete(limits = rev)`. Levels come in data order (the field's sort order); a discrete y puts the first at the bottom, reversed at the top. Bars inside a band, the legend and axis-label selection are unchanged. Ignored on a continuous axis |
| `expand` | enum | `auto` | `auto`, `halfStep`, `none` | **scaleX only.** How far the axis reaches past the data, ggplot2 `expand`. `auto`: 5 % of the range, widened where points, lines, text or bars need room. `halfStep`: half the smallest gap between x values on each side, `expansion(add = resolution(x) / 2)`; on a category axis the bands split the width evenly. `none`: the first and last value on the panel edges, `expansion(0)`. `halfStep` and `none` depend only on the data and the width — see [Stacking charts](guide.md#stacking-charts-on-one-page) |

A `label` of a single space (`"' '"`) removes the axis title *and its room*
— ggplot2's `labs(y = NULL)`. An empty label falls back to the field name.

A `labelColor` that matches the background hides the labels but keeps
their room, which depends on the label text. Use `showLabels: false` when
charts must line up.

---

### Discrete Colour Scale Objects (`scaleColor`, `scaleFill`)

ggplot2's `scale_colour_manual(values =)` and `scale_fill_manual(values =)`
for the field in the Color or Fill well.

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `values` | text | `""` | `pos = #2E7D32, neg = #C62828`, or `#2E7D32, #C62828` | Colour per level. Named entries pick by level name, unnamed ones by level order (the order the data delivers the levels, which is also the legend order). Levels without a colour are drawn grey50 (`#7F7F7F`, ggplot2's `na.value`). Entries are separated by commas, semicolons or line breaks; quotes around a name are dropped (`'AC < PY' = #C62828`). A logical field's levels match `TRUE` / `FALSE`. Empty = the report palette |

```json
"scaleFill": [{ "properties": {
  "values": { "expr": { "Literal": { "Value": "'pos = #8CB400, neg = #E0301E'" } } }
} }]
```

Bars take the Fill colour inside; with a Color field as well, the Color
scale draws the outline, as in ggplot2 where `colour` is always the
outline. Without a Fill field, Color fills the bars as before. A colour
set on the layer (its `fill` property) wins over both fields, as a
ggplot2 parameter overrides the aesthetic — `geom_col(fill = "grey")`.
`lastFill` still recolours the last bar afterwards.

---

### Pattern Scale Object (`scalePattern`)

ggpattern's `scale_pattern_manual(values =)` for the field in the Pattern
well. Patterns: `none`, `stripe`, `crosshatch`.

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `values` | text | `""` | `FC = stripe, PL = none`, or `none, stripe` | Pattern per level. Named entries pick by level name, unnamed ones by level order. Levels without a pattern, and unknown pattern names, are drawn plain. Same text rules as `scaleFill.values`. Empty = `none`, `stripe`, `crosshatch` in level order, then again — the first level stays plain |

```json
"scalePattern": [{ "properties": {
  "values": { "expr": { "Literal": { "Value": "'FC = stripe'" } } }
} }]
```

The stripes are drawn over the bar's own fill, which stays the
background: a forecast bar is `FC = #FFFFFF` in `scaleFill` plus
`FC = stripe` here. Bar (`bar`) and crossbar layers draw patterns; other
geoms ignore the field, and without such a layer there is no pattern
legend. Stripe angle, spacing, width and colour are layer properties
(`patternAngle`, `patternSpacing`, `patternDensity`, `patternColour`).

---

### Legend Object

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `show` | bool | `true` | `true` / `false` | Show/hide legend |
| `position` | enum | `right` | `right`, `bottom`, `top`, `left`, `inside` | Legend placement, ggplot2 `legend.position`. `right`/`left`: a column of keys beside the panel; `top`/`bottom`: a row of keys (or `nrow` rows) above the panel or below the x title; `inside`: in the panel, which keeps its full size |
| `justification` | enum | `topRight` | `topRight`, `topLeft`, `bottomRight`, `bottomLeft`, `top`, `bottom`, `left`, `right`, `center` | **Inside only.** The corner of the panel the legend sits in. With `positionInside`, the point of the legend box placed on that position. ggplot2 `legend.justification` (`"top right"`) |
| `positionInside` | text | `""` | `x, y` in 0–1, e.g. `0.95, 0.9` | **Inside only.** Anchor point in the panel, relative from the left and from the bottom, ggplot2 `legend.position.inside = c(0.95, 0.9)`. Empty = the corner itself |
| `nrow` | numeric | `0` | `0`, `1`, `2`, … | Rows of keys, ggplot2 `guide_legend(nrow =)`. `0` = automatic: one row at the top or bottom, elsewhere as many as `ncol` needs. The room above or below the panel grows with the rows |
| `ncol` | numeric | `0` | `0`, `1`, `2`, … | Columns of keys, ggplot2 `guide_legend(ncol =)`. `0` = automatic: one column right, left or inside; at the top or bottom as many as `nrow` needs |
| `byrow` | bool | `false` | `true` / `false` | Fill the grid row by row, ggplot2 `guide_legend(byrow = TRUE)`. Off, as in ggplot2: column by column — with `nrow: 2`, keys 1 and 2 stand one above the other |
| `reverse` | bool | `false` | `true` / `false` | Keys in reverse order, ggplot2 `guide_legend(reverse = TRUE)` — the layer drawn last (on top) listed first |
| `endNamesAlways` | bool | `false` | `true` / `false` | Names at the line ends (`endLegend`) stay there even when two ends lie closer than a line of text. Off: the chart then shows every name in the legend instead |

The legend appears automatically when the `color` or `fill` aesthetic is
mapped. A Fill field other than the Color field gets its own guide below
the Color guide; the same field in both shares one guide. A Pattern
field on the same field as Color or Fill adds its patterns to that
guide's keys; a Pattern field of its own gets a guide below the others
(right-hand legend only — `top`, `bottom`, `left` and `inside` show the
first guide).

Without a Color or Fill field, layers with a `legendLabel` make the
legend instead — see [Legend from layer labels](#legend-from-layer-labels).

An inside legend has a background in the paper colour (ggplot2
`legend.background`), so marks pass behind it. The other way to name
series is **direct labels** at the line ends, with no legend box: the
layer properties `endLabel` and `labelTemplate`, with `legend.show: false`.

```json
"legend": [{ "properties": {
  "position": { "expr": { "Literal": { "Value": "'inside'" } } },
  "justification": { "expr": { "Literal": { "Value": "'top'" } } },
  "positionInside": { "expr": { "Literal": { "Value": "'0.55, 1'" } } }
} }]
```

Rows, columns and order apply to every guide (Color and Fill alike). A
grid too small for its keys gets more rows; each column is as wide as
its longest label. Below the panel in two rows, the last layer first:

```json
"legend": [{ "properties": {
  "position": { "expr": { "Literal": { "Value": "'bottom'" } } },
  "nrow":     { "expr": { "Literal": { "Value": "2D" } } },
  "reverse":  { "expr": { "Literal": { "Value": "true" } } }
} }]
```

---

### Theme Object

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `title` | text | `""` | any text | Title at the top of the chart, ggplot2 `labs(title =)`, left-aligned (with preset `business` from the plot's left edge). A line break starts a new line, `**text**` is bold (ggtext `element_markdown()`), `{Field}` takes the first value of a field in the Tooltips well — a line whose field is blank is left out. In the report file the line break is `\n` inside the literal: `"'**Sales** in mEUR\nAug 2025..Mar 2026'"` |
| `caption` | text | `""` | any text | Footnote at the bottom of the chart, ggplot2 `labs(caption =)` (IBCS UN 2.5), left-aligned like the title. A line break starts a new line, a line too long for the chart wraps at spaces, `**text**` is bold, `{Field}` takes the first value of a field — a line whose field is blank is left out. The axis title and a bottom legend stay above it |
| `subtitle` | enum | `auto` | `off`, `auto`, `always` | Line above the plot describing what is shown. `auto` appears only when the visual computed something itself (sum, count, bins, density, auto-picked geom) |
| `currency` | text | `EUR` | ISO 4217 code | Currency used when an axis `labelFormat` is `currency`. Symbol and placement follow the report locale |
| `bigMark` | enum | `locale` | `locale`, `narrow`, `space`, `none` | Thousands separator for numbers with groups (`labelFormat` `thousands`, `currency`, display units; label templates `{y:,}`), scales' `big.mark`. `narrow` is a narrow no-break space, `1 040`; `locale` keeps the report language's mark |
| `showCode` | bool | `false` | true/false | Debug view: overlay the ggpbi code that would produce this chart (field names as bound in the wells, pre-stat mapping, non-defaults only) |
| `vimMode` | bool | `false` | true/false | Modal (vim-style) editing in the code overlay's editor. A default — `Ctrl+M` in the editor overrides it for the session; set it in a report theme's `visualStyles` to hold for every ggpbi visual in the report |
| `codeSyntax` | enum | `ggpbi` | `ggpbi`, `ggplot2`, `ggpbir` | Which language the code overlay speaks: the fluent ggpbi chain, ggplot2 (R), or ggpbir — this document's own visual.json shape, objects editable and persisted, wells greyed read-only |
| `tooltips` | bool | `true` | true/false | Show the Power BI tooltip when pointing at or tapping a mark. Off: clicks and taps still select, no tooltip opens (useful on phones) |
| `warnAggregated` | bool | `true` | true/false | Warn above the panel when a row-counting chart runs on data where no bound field is unique per row — Power BI may have collapsed duplicates first. Data notices appear regardless of `subtitle` |
| `emptyNotice` | bool | `true` | true/false | Show "No data to display" when the filters leave no rows. `false` = the visual stays blank — for visuals stacked on one spot that take turns, where the idle one's notice would show through |
| `preset` | enum | `grey` | `grey`, `minimal`, `dark`, `business` | Base theme (see below); `business` also sets tick labels and title as large and dark as value labels (12 px at base size 11) and starts the title at the plot's left edge. The colour properties override individual parts of it — but only when they differ from the grey defaults, so untouched pickers never cancel a preset |
| `panelFill` | color | `#EBEBEB` | any color | Plot area background |
| `gridlineColor` | color | `#FFFFFF` | any color | Grid line color |
| `ink` | color | `#333333` | any color | Text color (axis labels, titles) |
| `paper` | color | `#FFFFFF` | any color | Outer background (margins) |
| `baseSize` | number | `11` | 6–72 | Base font size in px. Pages laid out at 3× device pixels (mobile layouts) need three times the intended size — `40` reads like 13 px on the phone |
| `endRoom` | number | `0` | 0–1000 | Room right of the panel for the names at the line ends (`endLegend`), in px; `0` fits the widest name. The same value on charts stacked above one another keeps their time axes in line, also on tiers without names |
| `fontFamily` | text | `""` | CSS font list | Font for every text (ggplot2 `base_family`); empty = Power BI's Segoe UI |
| `gridX` | bool | `true` | true/false | Vertical grid lines, major and minor (`panel.grid.major.x`) |
| `gridY` | bool | `true` | true/false | Horizontal grid lines, major and minor (`panel.grid.major.y`) |
| `gridMinor` | bool | `true` | true/false | Minor grid lines between the breaks (`panel.grid.minor`) |
| `ticks` | bool | `true` | true/false | Axis tick marks (`axis.ticks`) |
| `axisLineX` | bool | `false` | true/false | A line along the x axis in the ink colour (`axis.line.x = element_line()`). The `business` preset turns it on; this switch only adds it |
| `axisLineY` | bool | `false` | true/false | A line along the y axis (`axis.line.y`) |
| `axisTextSize` | numeric | `0` | 0–72 | Tick label size in px (`axis.text = element_text(size =)`); `0` = 0.8 × `baseSize`, or what the preset sets |
| `axisTextPadding` | numeric | `3` | 0–60 | Gap between the axis (or its tick marks) and the tick labels in px (`axis.text = element_text(margin =)`); the panel gives up the room |
| `axisGroupLines` | bool | `false` | true/false | A short line below the x axis before every tick label with a second line (`"Jan\n2026"`): the separator between two years on a month axis. Category axes; on a time axis with `scaleX.dateLabelPosition: 'period'`, a line between two neighbouring periods (between December and January under year labels); a period too narrow for its label then stays unlabelled, and `scaleX.showLabels: false` removes the period labels and their lines too |

#### Theme Presets

| Preset | `panelFill` | `gridlineColor` | `ink` | `paper` |
|--------|------------|-----------------|-------|---------|
| **Grey** (default) | `#EBEBEB` | `#FFFFFF` | `#333333` | `#FFFFFF` |
| **Minimal** | `#FFFFFF` | `#E0E0E0` | `#333333` | `#FFFFFF` |
| **Dark** | `#2D2D2D` | `#444444` | `#E0E0E0` | `#1A1A1A` |
| **Business charts** | `#FFFFFF` | — | `#000000` | `#FFFFFF` |

**Business charts** (preset `business`, based on ISO 24896 and IBCS 2.0, see
[Business charts](business-charts.md)) also switches off `gridX`, `gridY`,
`gridMinor` and `ticks`, and turns on `axisLineX`. ggplot2 has no such
theme; the equivalent is `theme_minimal() + theme(panel.grid =
element_blank(), axis.ticks = element_blank(), axis.line.x =
element_line())`. The rest of a business chart comes from the general
pieces:
- value labels from a `text` layer, with `scaleY.showLabels: false`
- a zero line from `referenceLines` or an `hline`
- the unit in the axis title or `labelUnit`
- colours from the layer fills

The report-theme style preset *Business charts* in
`ggpbi-theme.json` sets the same values.

#### Derived Values from `baseSize`

| Element | Formula | baseSize=11 | baseSize=16 |
|---------|---------|------------|------------|
| Axis text | `0.8 × baseSize` | 8.8px | 12.8px |
| Axis title | `1.0 × baseSize` | 11px | 16px |
| Tick length | `0.25 × baseSize` | 2.75px | 4px |
| Margins | `0.5 × baseSize` | 5.5px | 8px |
| Legend text | `0.9 × baseSize` | 9.9px | 14.4px |

---

### Highlight Object (gghighlight)

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `enabled` | bool | `false` | true/false | Turn data-driven highlighting on |
| `values` | text | `""` | comma-separated | Values of the Color field to highlight; all other groups turn grey and leave the legend |
| `color` | fill | `#BEBEBE` | any colour | Colour for unhighlighted marks |

---

### Selection Object

How a click shows what is selected. The selected marks always keep their
own look; only the others change, and nothing is added to the chart — no
outline, no marker.

The same look shows a selection made in another visual on the page (Edit
interactions → Highlight): the unselected part of each mark fades or turns
grey, and the selected share is drawn solid over it. See
[Selections from other visuals](guide.md#selections-from-other-visuals).

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `style` | enum | `fade` | `fade`, `grey` | Fade: unselected marks fade. Grey: unselected marks turn `#BEBEBE` (fill and outline), opacity unchanged |
| `alpha` | numeric | `0.3` | 0–1 | Fade style only: unselected marks show at this share of their own opacity (bars at 0.85 fade to 0.255) |

```json
"selection": [{ "properties": {
  "style": { "expr": { "Literal": { "Value": "'grey'" } } }
} }]
```

---

### Facet Object (Small Multiples)

A field in the **Facet** well becomes `facet_wrap`: a roughly square grid
(4 levels → 2 × 2, 6 → 3 × 2, 9 → 3 × 3), like ggplot2's `wrap_dims`.

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `columns` | number | `0` | 0–12 | Grid columns; `0` = automatic |
| `freeX` | bool | `false` | true/false | Each panel scales X to its own data (`scales = "free_x"`) |
| `freeY` | bool | `false` | true/false | Same for the Y axis |
| `heights` | text | `""` | e.g. `4,1` | Relative row heights, recycled over the rows; empty = equal rows. `4,1` makes a flat second row under a tall first one (patchwork `heights`, `ggh4x::force_panelsizes(rows = c(4, 1))`) |
| `widths` | text | `""` | e.g. `1,1,1,3` | Relative column widths, recycled over the columns; empty = equal columns. `1,1,1,3` makes the fourth column three times as wide (patchwork `widths`, `ggh4x::force_panelsizes(cols = c(1, 1, 1, 3))`) |
| `strips` | bool | `true` | true/false | Strip labels above the panels; `false` removes them and their room (`strip.text = element_blank()`) |
| `rowAxes` | text | `""` | e.g. `xy,none` | Axes per panel row: `x`, `y`, `xy` or `none`, comma-separated. `xy,none` puts the month labels between a line panel and a flat column panel that shows no scale. Empty = outer axes, like ggplot2 |

Each layer draws the rows where its own Y is non-blank, panels come from
every layer, and a panel's Y scale trains on all of its layers. The x axis
sits under the bottom panel of each column and the y axis left of the first
column unless the scale is free — like ggplot2.

---

### Distribution Object (Density / Violin)

Shared options for the two kernel-density geoms — visible when a `density`
or `violin` layer is active.

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `adjust` | number | `1` | 0.1–10 | Bandwidth multiplier: 0.5 = wigglier, 2 = smoother (ggplot2 `adjust`) |
| `trim` | bool | `false` | true/false | Density layers: clip the curve to the observed data range (ggplot2 `trim`) |
| `violinTrim` | bool | `true` | true/false | Violin layers: clip each violin to its group's data range (separate toggle because the ggplot2 defaults differ) |
| `densityFill` | bool | `false` | true/false | Density layers: fill the area under the curve |
| `fillAlpha` | number | `0.3` | 0–1 | Opacity of the filled area |
| `violinScale` | enum | `area` | `area`, `count`, `width` | Width scaling across violins (ggplot2 `scale`) |

---

### Reference Lines Object

Overlay lines that do **not** consume one of the three layer slots.
Positions accept plain numbers **and** the keywords `mean` / `median`
(also `avg`, `average`), computed from the mapped X/Y values — the
"show the average" case without a DAX measure.

| Property | Type | Default | Values | Description |
|----------|------|---------|--------|-------------|
| `show` | bool | `false` | true/false | Turn reference lines on |
| `hlineAt` | text | `""` | e.g. `mean` or `mean, 30` | Horizontal line(s) at these Y positions |
| `vlineAt` | text | `""` | e.g. `median, 3.5` | Vertical line(s) at these X positions |
| `lineColor` | fill | `#E15759` | any colour | Line colour |
| `lineStyle` | enum | `dashed` | see [Line Types](#line-types) | Dash pattern |
| `lineWidth` | number | `1` | 0.5–10 | Line width in px |

Unparsable entries are skipped rather than failing the render. These
lines do not extend the axis limits — unlike ggplot2, where
`geom_hline(yintercept = 30)` widens the scale to 30; kept so saved reports
do not change — and a continuous intercept cannot be placed on a discrete
(category) axis. A line per facet, or one from a measure, is a `vline` /
`hline` layer (see [Geom Types](#geom-types)), which does train the scale.

---

### Smooth Object

Options for the trend-line geom. Only relevant when a layer uses
`type: "smooth"`.

| Property | Type | Default | ggplot2 | Values | Description |
|----------|------|---------|---------|--------|-------------|
| `method` | enum | `loess` | `method` | `loess`, `lm`, `movingAverage` | Fitting method. `movingAverage` has no direct ggplot2 equivalent |
| `se` | bool | `true` | `se` | true/false | Draw the confidence ribbon |
| `level` | number | `0.95` | `level` | 0.5–0.999 | Confidence level for the ribbon |
| `span` | number | `0.75` | `span` | 0.1–2 | LOESS neighbourhood size (also the moving-average window fraction) |
| `n` | number | `80` | `n` | 10–500 | Number of points the curve is evaluated at |
| `fullrange` | bool | `false` | `fullrange` | true/false | Extend the fit across the full x range instead of the data range |
| `smoothFillColor` | color | `""` (line colour) | `fill` | any color | Ribbon colour |
| `fillAlpha` | number | `0.4` | `alpha` | 0–1 | Ribbon opacity |
| `lineWidth` | number | `1` | `linewidth` | 0.5–10 | Trend line width |

---

### Boxplot Object

Separate object for boxplot-specific stat parameters.
Only relevant when a layer uses `type: "boxplot"`.

| Property | Type | Default | ggplot2 | Values | Description |
|----------|------|---------|---------|--------|-------------|
| `coef` | number | `1.5` | `coef` | 0–100 | Whisker length as IQR multiplier |
| `notch` | bool | `false` | `notch` | `true` / `false` | Notched box (CI around median) |
| `notchWidth` | number | `0.5` | `notchwidth` | 0.1–1 | Notch width relative to box |
| `varWidth` | bool | `false` | `varwidth` | `true` / `false` | Box width proportional to √n |
| `stapleWidth` | number | `0` | `staplewidth` | 0–1 | Whisker cap width (0 = no cap) |
| `fatten` | number | `2` | `fatten` | 0.5–10 | Median line thickness multiplier |
| `boxWidth` | number | `0.9` | `width` | 0.1–1 | Box width as fraction of bandwidth |
| `boxFillColor` | color | `""` (white) | `fill` | any color | Box fill color |
| `outlierShow` | bool | `true` | `outliers` | `true` / `false` | Show outlier points |
| `outlierSize` | number | `1.5` | `outlier.size` | 0.5–10 | Outlier point size |
| `outlierShape` | enum | `circle` | `outlier.shape` | see [Shapes](#shapes) (subset) | Outlier shape |

### Histogram Object

Separate object for histogram-specific stat_bin parameters.
Only relevant when a layer uses `type: "histogram"`.

| Property | Type | Default | ggplot2 | Values | Description |
|----------|------|---------|---------|--------|-------------|
| `bins` | number | `30` | `bins` | 1–500 | Number of bins |
| `binwidth` | number | `0` | `binwidth` | 0–∞ | Bin width in data units (overrides bins; 0 = use bins) |
| `boundary` | number | `0` | `boundary` | any | Boundary between two bins (determines alignment; ignored when 0 — for edges on multiples of `binwidth`, use `binwidth` itself) |
| `center` | number | `0` | `center` | any | Center of one bin (determines alignment; ignored when 0) |
| `closed` | enum | `right` | `closed` | `right`, `left` | Which side of the interval is closed |
| `pad` | bool | `false` | `pad` | `true` / `false` | Add zero-count bins at range boundaries |
| `drop` | enum | `none` | `drop` | `none`, `all`, `extremes` | Keep empty bins, remove all empty bins, or trim empty edge bins |
| `histYAxis` | enum | `count` | `after_stat(...)` | `count`, `density`, `ncount`, `ndensity` | Computed statistic mapped to the Y axis |
| `histFillColor` | color | `""` | `fill` | any color | Histogram fill color |
| `histBorderColor` | color | `""` | `colour` | any color | Histogram bin border color |
| `histBorderWidth` | number | `0.5` | `linewidth` | 0–10 | Histogram bin border width |
| `histBorderStyle` | enum | `solid` | `linetype` | see [Line Types](#line-types) | Histogram bin border line type |
| `histTransparency` | number | `0` | `alpha` | 0–100 | Histogram transparency percentage |

**Binning priority**: `breaks` (programmatic only) > `binwidth` > `bins`.
Set only one of `center` and `boundary`; when both are non-zero, `center` takes precedence.

**Example:**

```json
"histogram": [{
  "properties": {
    "bins": { "expr": { "Literal": { "Value": "20" } } },
    "binwidth": { "expr": { "Literal": { "Value": "0" } } },
    "boundary": { "expr": { "Literal": { "Value": "0" } } },
    "center": { "expr": { "Literal": { "Value": "0" } } },
    "closed": { "expr": { "Literal": { "Value": "'right'" } } },
    "pad": { "expr": { "Literal": { "Value": "false" } } },
    "drop": { "expr": { "Literal": { "Value": "'none'" } } },
    "histYAxis": { "expr": { "Literal": { "Value": "'count'" } } },
    "histBorderColor": { "solid": { "color": { "expr": { "Literal": { "Value": "'#333333'" } } } } },
    "histBorderWidth": { "expr": { "Literal": { "Value": "1" } } },
    "histBorderStyle": { "expr": { "Literal": { "Value": "'dashed'" } } },
    "histTransparency": { "expr": { "Literal": { "Value": "25" } } }
  }
}]
```

---

## visualContainerObjects

`visualContainerObjects` (inside `visual`, next to `objects`) controls the
**visual container** — the frame around the chart. These are standard PBIR
properties, not ggpbi-specific. (Pre-2.x PBIR called this `vcObjects` at the
top level; in current reports it lives inside `visual` under this name.)

```json
"visual": {
  "visualType": "ggpbiGrammarOfGraphics",
  "query": { ... },
  "objects": { ... },
  "visualContainerObjects": {
    "title": [{
      "properties": {
        "show": { "expr": { "Literal": { "Value": "true" } } },
        "text": { "expr": { "Literal": { "Value": "'My Chart'" } } }
      }
    }],
    "background": [{
      "properties": {
        "show": { "expr": { "Literal": { "Value": "true" } } },
        "color": { "solid": { "color": { "expr": { "Literal": { "Value": "'#FFFFFF'" } } } } },
        "transparency": { "expr": { "Literal": { "Value": "0" } } }
      }
    }]
  }
}
```

Common container objects:

| Object | Properties | Description |
|--------|-----------|-------------|
| `title` | `show`, `text`, `fontColor`, `fontSize` | Visual title bar. The demo report titles every visual this way |
| `background` | `show`, `color`, `transparency` | Visual container background |
| `border` | `show`, `color`, `radius` | Visual border |
| `padding` | `top`, `bottom`, `left`, `right` | Inner padding |

The container title and ggpbi's own `theme.subtitle` are independent: the
title is drawn by Power BI outside the chart, the subtitle by ggpbi inside it.

---

## Filters

Visual-level filters restrict the data sent to the visual.

```json
"filterConfig": {
  "filters": [
    {
      "name": "Filter1",
      "field": { "Column": { "Expression": { "SourceRef": { "Entity": "DimDate" } }, "Property": "Year" } },
      "type": "Categorical",
      "filter": {
        "Version": 2,
        "From": [{ "Name": "d", "Entity": "DimDate", "Type": 0 }],
        "Where": [{
          "Condition": {
            "In": {
              "Expressions": [{ "Column": { "Expression": { "SourceRef": { "Source": "d" } }, "Property": "Year" } }],
              "Values": [[{ "Literal": { "Value": "2024L" } }]]
            }
          }
        }]
      },
      "isHiddenInViewMode": true
    }
  ]
}
```

---

## Rules and Invariants

The constraints that hold across every valid ggpbi `visual.json`. The schema
enforces most of them mechanically; the rest are listed because breaking them
produces a chart that loads but lies.

### Literal encoding

Every Format Pane value is a **string** inside
`{ "expr": { "Literal": { "Value": "<encoded>" } } }`, and the encoding
carries the type:

| Type | Encoding | Examples |
|------|----------|----------|
| String / enum | single quotes **inside** the JSON string | `"'point'"`, `"'My title'"` |
| Decimal | digits, `D` suffix | `"0.6D"`, `"5D"` |
| Whole number | digits, `L` suffix | `"2024L"` |
| Boolean | bare | `"true"`, `"false"` |
| Colour | a string literal inside `{ "solid": { "color": … } }` | `"'#416B84'"` |

Desktop always writes the suffixed number forms; plain digits (`"0.6"`,
`"20"`) parse too. The classic mistake is `"Value": "point"` — without the
inner quotes the enum silently fails to match and the property falls back to
its default. Its colour twin is `"color": "#416B84"` without the expression:
the service drops it, see [Value Encoding](#value-encoding).

### Structure

- Every object under `objects` is an **array of exactly one element** with a
  `properties` map inside. `"layer1": { … }` (no array) is invalid.
- The 21 object names and their property names are a **closed set** — a typo
  like `layer1.colour` or `boxplott` is not an error Power BI reports; the
  property is simply ignored. This is why validating against
  [`ggpbir.schema.json`](ggpbir.schema.json) matters: the schema sets
  `additionalProperties: false` everywhere and turns silent typos into
  validation errors.
- `name` must equal the folder the file lives in and be unique in the report.
- Two visuals on one page must not share `position.z`.

### queryState

- **The same `queryRef` string everywhere.** A field is identified by its
  `queryRef`; sorts and filters reference it by that exact string. Renaming a
  projection means updating every occurrence in the file.
- `queryRef` naming is convention, not decoration: `Table.Column` for
  columns and measures, `Function(Table.Column)` for aggregations. Desktop
  regenerates these names — inventing a different scheme survives until the
  next Desktop edit, then diffs noisily.
- Role capacities (4× x, 6× y, 1× color/size/detail/label/facet) are hard
  limits from `capabilities.json` — a seventh y projection never reaches the
  visual.
- `color`, `detail` and `facet` are Grouping-only: a Measure or Aggregation
  projection there is discarded before the visual sees it.
- A projection is **removed**, not disabled — there is no `enabled` flag on
  projections. To take a field out of a well, delete its entry.

### Layers and wells together

- `layerN.yField: 'yN'` refers to the **position** of a projection in the
  `y` well (first = `y1`, second = `y2`, … sixth = `y6`) — not to a field
  name. Removing the second y projection makes a `yField: 'y2'` layer dangle;
  it falls back to auto. Keep layer `yField`s and the y projection list in
  sync.
- `layerN.xField: 'xN'` works the same way on the `x` well (up to four
  measures). A table with a bar column puts the text position, the bar
  value, a zero and the zero line in X and gives each layer its own: text
  `auto` (x1), bar `x2`, a blank layer `x3`, a `vline` layer `x4`.
- A `vline` layer draws a vertical line at its X field, an `hline` layer a
  horizontal line at its Y field — ggplot2 `geom_vline(aes(xintercept =))`
  / `geom_hline(aes(yintercept =))`: one line per distinct value in a
  panel, nothing where the measure is blank. So a measure that is a value
  in one facet and blank in the others draws a line in that facet only
  (the table-bars zero line: `IF(SELECTEDVALUE('regionTable'[column]) =
  "ΔPL bar", 0)`). Lines at fixed numbers or `mean` / `median` for the
  whole chart stay in [`referenceLines`](#reference-lines-object).
- `layer1` is enabled by default; `layer2` to `layer6` must set
  `enabled: true` to render. A disabled layer keeps its settings.
- Distribution options live in `distribution`, smooth options in `smooth`,
  boxplot options in `boxplot`, histogram options in `histogram` — the layer
  object only carries `type` and shared aesthetics. Setting `smooth.method`
  without any layer of `type: 'smooth'` does nothing.
- Row-counting geoms (histogram, boxplot, violin, density, bar with count)
  operate on the rows Power BI delivers, which are **distinct combinations
  of the bound fields** — not source rows. To count actual rows, a field
  that is unique per row must be in some well (`detail` exists for this).
  The visual warns when it detects this situation (`theme.warnAggregated`).

### What you never need to write

- `dataRoleBindings` — does not exist in PBIR 2.x.
- `filterConfig` — Desktop-managed; a visual without one shows everything.
- `howCreated`, `annotations` — origin metadata, no rendering effect.

---

## Editing Recipes

The changes an editor actually makes, each with **every place that moves
together**. Paths are relative to `visual.json`. After any edit, validate the
file against [`ggpbir.schema.json`](ggpbir.schema.json).

### Read a visual's current state

1. Wells: `visual.query.queryState` — role → projections → `nativeQueryRef`
   is the human name, the `field` expression is the truth.
2. Chart type: `visual.objects.layer1[0].properties.type`, if absent →
   auto-detected from the wells (see [Auto-Detection Rules](#auto-detection-rules)).
3. Which y feeds which layer: `layerN.yField` (`'y1'` = first y projection).

### Change the geom

Touch **one place**: `objects.layerN[0].properties.type`.

```json
"layer1": [{ "properties": {
  "enabled": { "expr": { "Literal": { "Value": "true" } } },
  "type": { "expr": { "Literal": { "Value": "'line'" } } }
} }]
```

Moves together:
- Geom-specific options live in their own object (`boxplot`, `histogram`,
  `smooth`, `distribution`) — switching the type away leaves them inert, no
  cleanup needed; switching **to** such a type is where you set them.
- Check the wells still fit the geom: `histogram`/`density` want only x
  (numeric); `boxplot`/`violin` want categorical x + numeric y; `point`
  wants numeric x and y. A mismatched well combination renders a hint, not
  a chart.

### Add a second series (measure) to Y

Two places move together:

1. **Append a projection** to `queryState.y.projections` (Aggregation or
   Measure — see [field kinds](#the-three-field-expression-kinds)).
2. Optionally **claim it in a layer**: without any layer changes the new
   field renders with auto settings; to control it, enable `layer2` and bind
   it:

```json
"layer2": [{ "properties": {
  "enabled": { "expr": { "Literal": { "Value": "true" } } },
  "type":    { "expr": { "Literal": { "Value": "'line'" } } },
  "yField":  { "expr": { "Literal": { "Value": "'y2'" } } }
} }]
```

### Remove a layer / a series

The reverse, and **both halves matter**:

1. Delete the projection from `queryState.y.projections`.
2. Delete (or disable) the layer object that carried it, and re-check every
   remaining `yField`: positions shift when an earlier projection goes away
   (the old `y2` becomes `y1`).

Removing only the layer object but not the projection leaves the field in
the query — it still costs a column in the data reduction and reappears on
the next auto layer.

### Add a facet (small multiples)

1. Add the field to `queryState.facet.projections` (Grouping — a raw column).
2. Optionally shape the grid in `objects.facet`:

```json
"facet": [{ "properties": {
  "columns": { "expr": { "Literal": { "Value": "3D" } } },
  "freeX":   { "expr": { "Literal": { "Value": "false" } } }
} }]
```

For a flat panel under a tall one — bars under a line — stack the panels in
one column and give the rows relative heights:

```json
"facet": [{ "properties": {
  "columns": { "expr": { "Literal": { "Value": "1D" } } },
  "freeY":   { "expr": { "Literal": { "Value": "true" } } },
  "heights": { "expr": { "Literal": { "Value": "'4,1'" } } }
} }]
```

Columns take relative widths the same way — a wide chart column beside
three narrow text columns:

```json
"facet": [{ "properties": {
  "columns": { "expr": { "Literal": { "Value": "4D" } } },
  "widths":  { "expr": { "Literal": { "Value": "'1,1,1,3'" } } }
} }]
```

Removing the projection disables faceting; the `facet` object may stay.

### Add colour grouping

1. Add a Grouping projection to `queryState.color.projections`.
2. Nothing else is required — the legend appears automatically
   (`legend.show` / `legend.position` to adjust).

A `layerN.fill` colour **overrides** the colour aesthetic for that layer;
delete the `fill` property when introducing colour grouping, or the layer
stays monochrome.

### Colour bars by sign (green / red variances)

The general pieces, no special switch: a field whose levels name the
sign in the `fill` well, and a manual fill scale.

1. Put the variance in `y` and a sign into `fill` — a column, or a
   measure such as `IF([AC] - [PY] >= 0, "pos", "neg")`.
2. Name a colour per level:

```json
"scaleFill": [{ "properties": {
  "values": { "expr": { "Literal": { "Value": "'pos = #8CB400, neg = #E0301E'" } } }
} }]
```

ggplot2: `aes(fill = sign) + scale_fill_manual(values = c(pos = "#8CB400", neg = "#E0301E"))`.
A numeric measure in `fill` is read as discrete levels — one colour per
distinct value — not as a gradient; return a text instead.

### Waterfall from start and end (crossbar)

No waterfall type: each step is a box floating from its running total
before the step to the one after it. The cumulation comes from the data
(columns or DAX measures for start and end; the totals start at zero).

1. X: the step column (sorted by an order column). Y: **two** measures,
   start then end. Fill: a column or measure naming `total` / `up` /
   `down`.
2. Layer type `crossbar`, `size: 0` for no outline; with two measures
   there is no middle line.

```json
"layer1": [{ "properties": {
  "enabled": { "expr": { "Literal": { "Value": "true" } } },
  "type": { "expr": { "Literal": { "Value": "'crossbar'" } } },
  "size": { "expr": { "Literal": { "Value": "0D" } } }
} }],
"scaleFill": [{ "properties": {
  "values": { "expr": { "Literal": { "Value": "'total = #404040, up = #8CB400, down = #E0301E'" } } }
} }]
```

ggplot2: `geom_crossbar(aes(ymin = start, ymax = end, y = end, fill = kind), fatten = 0, size = 0)`
plus `scale_fill_manual()`. A third measure in Y puts a middle line at
the first (y, min, max — as Point range); `errorbar` and `linerange`
read the wells the same way.

### Offset one bar behind another (width + nudge)

Previous year behind the actual, both per category: two measures in
`queryState.y` (`y1` = previous year, `y2` = actual) and two bar layers,
each narrower than the band and nudged half the offset to its side. The
later layer draws on top.

```json
"layer1": [{ "properties": {
  "type":     { "expr": { "Literal": { "Value": "'bar'" } } },
  "width":    { "expr": { "Literal": { "Value": "0.55D" } } },
  "position": { "expr": { "Literal": { "Value": "'nudge'" } } },
  "nudgeX":   { "expr": { "Literal": { "Value": "-0.08D" } } },
  "fill":     { "solid": { "color": { "expr": { "Literal": { "Value": "'#A6A6A6'" } } } } }
} }],
"layer2": [{ "properties": {
  "enabled":  { "expr": { "Literal": { "Value": "true" } } },
  "type":     { "expr": { "Literal": { "Value": "'bar'" } } },
  "yField":   { "expr": { "Literal": { "Value": "'y2'" } } },
  "width":    { "expr": { "Literal": { "Value": "0.55D" } } },
  "position": { "expr": { "Literal": { "Value": "'nudge'" } } },
  "nudgeX":   { "expr": { "Literal": { "Value": "0.08D" } } },
  "fill":     { "solid": { "color": { "expr": { "Literal": { "Value": "'#404040'" } } } } }
} }]
```

`nudgeX` without `position: 'nudge'` does nothing (except on a stacked
text layer, below). On a category axis
`0.08` is 8 % of the distance between two categories; on a time axis it
is days (`nudgeX: 3` for monthly bars).

### Actual, plan and forecast (fill + pattern)

Business-chart notation (IBCS): actual solid, plan outlined, forecast
hatched. A long table with one row per month and scenario — the plan in
one column, actual or forecast in another — the scenario column in
**both** Fill and Pattern, and two nudged bar layers:

```json
"pattern": { "projections": [ {
  "field": { "Column": { "Expression": { "SourceRef": { "Entity": "salesScenarios" } }, "Property": "scenario" } },
  "queryRef": "salesScenarios.scenario", "nativeQueryRef": "scenario"
} ] }
```

```json
"layer1": [{ "properties": {
  "type":        { "expr": { "Literal": { "Value": "'bar'" } } },
  "width":       { "expr": { "Literal": { "Value": "0.55D" } } },
  "position":    { "expr": { "Literal": { "Value": "'nudge'" } } },
  "nudgeX":      { "expr": { "Literal": { "Value": "-0.08D" } } },
  "strokeWidth": { "expr": { "Literal": { "Value": "1D" } } }
} }],
"scaleFill": [{ "properties": {
  "values": { "expr": { "Literal": { "Value": "'AC = #404040, PL = #FFFFFF, FC = #FFFFFF'" } } }
} }],
"scalePattern": [{ "properties": {
  "values": { "expr": { "Literal": { "Value": "'FC = stripe'" } } }
} }]
```

`layer2` is the same with `yField: 'y2'` and `nudgeX: 0.08D`. Each layer
draws the rows where its own value is present, so the plan layer draws
only PL rows. ggplot2 (ggpattern):
`geom_col_pattern(aes(pattern = scenario)) + scale_pattern_manual(values = c(FC = "stripe"))`.

### Labels in stacked segments

Each value centred in its segment of a stacked column (IBCS): a bar
layer and a text layer, both stacked; the text layer's `stackVjust: 0.5`
puts its labels in the middle of the segments (ggplot2
`geom_text(position = position_stack(vjust = 0.5))`). The text rows stack
exactly like the bar rows — same category, same Color/Fill order,
negative values in their own stack.

```json
"layer1": [{ "properties": {
  "type":       { "expr": { "Literal": { "Value": "'bar'" } } },
  "position":   { "expr": { "Literal": { "Value": "'stack'" } } }
} }],
"layer2": [{ "properties": {
  "enabled":    { "expr": { "Literal": { "Value": "true" } } },
  "type":       { "expr": { "Literal": { "Value": "'text'" } } },
  "position":   { "expr": { "Literal": { "Value": "'stack'" } } },
  "stackVjust": { "expr": { "Literal": { "Value": "0.5D" } } }
} }]
```

`stackVjust` `0` puts the labels at the lower edges, `1` (the default) at
the upper edges. It is not the text's `vjust`: that one justifies the
label on the point `stackVjust` picks. Labels over dodged bars take
`position: 'dodge'` on the text layer; give it the bars' `width` when it
is not the default 0.9.

Series names beside the last column instead of a legend (IBCS SI 3.1):
a text layer whose rows are the last column's — a measure that is blank
in the other columns, as `yField` — stacked like the values, with
`hjust: 'left'` and `nudgeX`. On a stacked text layer `nudgeX` / `nudgeY`
move the labels *after* stacking (ggpp's `position_stacknudge(x =)`;
ggplot2 itself has no position that stacks and nudges). A row whose
measure is blank draws no label and does not stack. The category axis
widens so the names stay in the panel. See the
[gallery sample](gallery.md#stacked-columns-with-labels-at-the-data).

```json
"layer4": [{ "properties": {
  "enabled":    { "expr": { "Literal": { "Value": "true" } } },
  "type":       { "expr": { "Literal": { "Value": "'text'" } } },
  "yField":     { "expr": { "Literal": { "Value": "'y3'" } } },
  "position":   { "expr": { "Literal": { "Value": "'stack'" } } },
  "stackVjust": { "expr": { "Literal": { "Value": "0.5D" } } },
  "nudgeX":     { "expr": { "Literal": { "Value": "0.35D" } } },
  "hjust":      { "expr": { "Literal": { "Value": "'left'" } } }
} }]
```

### Legend from layer labels

Layers that each draw their own measure in a fixed colour — actual,
previous year, a dashed plan — get a legend without a Color field: give
each layer a `legendLabel`. This is ggplot2's constant mapped to colour:

```r
ggplot(df, aes(month)) +
  geom_line(aes(y = ac, colour = "Actual")) +
  geom_line(aes(y = pl, colour = "Plan"), linetype = "dashed") +
  scale_colour_manual(values = c(Actual = "#416B84", Plan = "#5B8DB8"))
```

```json
"layer1": [{ "properties": {
  "type":        { "expr": { "Literal": { "Value": "'line'" } } },
  "fill":        { "solid": { "color": { "expr": { "Literal": { "Value": "'#416B84'" } } } } },
  "legendLabel": { "expr": { "Literal": { "Value": "'Actual'" } } }
} }],
"layer2": [{ "properties": {
  "enabled":     { "expr": { "Literal": { "Value": "true" } } },
  "type":        { "expr": { "Literal": { "Value": "'line'" } } },
  "yField":      { "expr": { "Literal": { "Value": "'y2'" } } },
  "fill":        { "solid": { "color": { "expr": { "Literal": { "Value": "'#5B8DB8'" } } } } },
  "lineStyle":   { "expr": { "Literal": { "Value": "'dashed'" } } },
  "legendLabel": { "expr": { "Literal": { "Value": "'Plan'" } } }
} }],
"legend": [{ "properties": {
  "position":      { "expr": { "Literal": { "Value": "'inside'" } } },
  "justification": { "expr": { "Literal": { "Value": "'topLeft'" } } }
} }]
```

- One key per label, **in layer order** (ggplot2 sorts constant labels
  alphabetically unless `scale_colour_manual(breaks =)` orders them; the
  ggplot2 code view writes `breaks =` when the two differ).
- The key takes the layer's colour (`fill`), its geom's key shape (line,
  square for bars and areas, circle for points) and, for lines, its
  `lineStyle` — a dashed layer has a dashed key.
- The same label on two layers is one key (the first layer's look).
- A layer whose values are all blank — a measure that is empty under the
  current filter — has no key, so the legend never names a line that is
  not drawn.
- No title: there is no field to name.
- A **Color or Fill field takes over** the legend: the field's values are
  the keys, layer labels are ignored. The two never mix.
- The keys select nothing on click — there is no field value behind them.
- All `legend` positions apply, `inside` included; `nrow` / `ncol` /
  `reverse` lay the keys out (ggplot2 `guide_legend()`).

#### A legend label from the data

`legendLabel` can name a field in braces: `'{Plan basis}'` is the value
of the field *Plan basis*; text around it stays (`'Plan ({Share:.0%})'`,
a d3-format spec for a number). The field goes in the **`tooltip`** role
(the Tooltips well) — best a text measure that returns the label, so it
changes with filters. ggplot2 equivalent: a constant mapped to colour,
computed upstream from the data, `aes(colour = dplyr::first(basis))`.

```json
"tooltip": {
  "projections": [
    {
      "field": {
        "Measure": {
          "Expression": { "SourceRef": { "Entity": "Sales" } },
          "Property": "Plan basis"
        }
      },
      "queryRef": "Sales.Plan basis",
      "nativeQueryRef": "Plan basis"
    }
  ]
}
```

```json
"layer2": [{ "properties": {
  "enabled":     { "expr": { "Literal": { "Value": "true" } } },
  "type":        { "expr": { "Literal": { "Value": "'line'" } } },
  "yField":      { "expr": { "Literal": { "Value": "'y2'" } } },
  "legendLabel": { "expr": { "Literal": { "Value": "'{Plan basis}'" } } }
} }]
```

- **The name in braces is the field's display name** — what the well
  shows: the projection's `displayName` when it has one (*Rename for
  this visual*), else the measure or column name, which is
  `nativeQueryRef` (`"Sum of share"` for a summed column). Not the
  `queryRef`. Case does not matter.
- The value is the field's first non-blank one on the rows the layer
  draws (with a value in its y), else on any row.
- A placeholder that resolves blank leaves the layer **without a key**;
  a name that is no field stays as typed, `{Plan basi}`, so a typo shows.
- Let the measure return `BLANK()` where the layer has no value
  (`IF(NOT ISBLANK([Plan]), "Plan 7%")`): Power BI drops rows where every
  measure is blank, and a text that is never blank keeps x values the
  chart would otherwise not have. The field also appears in the tooltip.

### Switch a column between raw and aggregated

Replace the `field` expression **and both refs** in place:

- raw → summed: wrap the Column in an Aggregation
  (`queryRef: "Sum(t.c)"`, `nativeQueryRef: "Sum of c"`),
- summed → raw: unwrap it (`queryRef: "t.c"`, `nativeQueryRef: "c"`).

Anything referencing the old `queryRef` (sorts, `filterConfig`) must change
with it. Raw columns matter for distribution geoms: a histogram over
`Sum(x)` bins one number per category, almost never what was meant.

### Retitle, move, resize

- Container title: `visual.visualContainerObjects.title[0].properties.text`
  — a string literal, so the value keeps its inner quotes: `"'New title'"`.
- Geometry: `position` (`x`, `y`, `width`, `height`) — plain numbers, no
  literal wrapper, page coordinates in px.
- ggpbi's own subtitle line: `objects.theme.subtitle` (`off`/`auto`/`always`).

### Style without touching data

Theme, highlight, reference lines, scales and legend are pure `objects`
edits — `queryState` never changes:

- Dark mode: `theme.preset: 'dark'`.
- Business-chart look (white, no grid, no ticks, x axis line): `theme.preset: 'business'`.
- Log axis: `scaleY.type: 'log'`.
- Mean line: `referenceLines.show: true`, `hlineAt: 'mean'`.
- Highlight one group: `highlight.enabled: true`, `values: 'Europe'`.

---

## Enumerations Reference

### Geom Types

The complete `layerN.type` enumeration — these 19 values and no others:

| Value | DisplayName | ggplot2 | stat | Description |
|-------|-------------|---------|------|-------------|
| `auto` | Auto | — | auto | Auto-detect from data types |
| `bar` | Bar | `geom_bar` / `geom_col` | auto | Bar chart. With a y field → values (`geom_col`, stat identity); without → counts (`geom_bar`, stat count). There is **no separate `col` value** in ggpbir — `col` exists only in the TypeScript API |
| `point` | Point | `geom_point` | identity | Scatter plot |
| `line` | Line | `geom_line` | identity | Line chart (sorted by X) |
| `area` | Area | `geom_area` | identity | Area chart |
| `text` | Text | `geom_text` | identity | Text labels |
| `boxplot` | Boxplot | `geom_boxplot` | boxplot | Tukey boxplot |
| `histogram` | Histogram | `geom_histogram` | bin | Histogram (bins continuous data) |
| `smooth` | Smooth | `geom_smooth` | smooth | Trend line (lm/loess/moving average) with confidence band |
| `segment` | Segment | `geom_segment` | identity | Segments x→x2 (or y1→y2); 2nd measure in the well = end |
| `pointrange` | Point range | `geom_pointrange` | identity | Dot + range line; measures 2/3 in the well = min/max |
| `linerange` | Line range | `geom_linerange` | identity | Range line from min to max. Three measures in the well: y, min, max; two: min, max |
| `errorbar` | Error bar | `geom_errorbar` | identity | Range line with caps at both ends, the caps as wide as a bar. Measures as `linerange` |
| `crossbar` | Crossbar | `geom_crossbar` | identity | Box from min to max, as wide as a bar, with a middle line at y. Two measures: a floating box without middle line — a waterfall step. Filled by the Fill field, or by the layer's `fill` colour |
| `blank` | Blank (scale only) | `geom_blank` | identity | Draws nothing; the layer's Y field still trains the value scale. A "scale max" measure in its `yField` gives several visuals the same scale (ggplot2 `expand_limits()`) |
| `density` | Density | `geom_density` | density | Kernel density curve over a numeric x |
| `violin` | Violin | `geom_violin` | density | Violin plot per category |
| `hline` | Horizontal line | `geom_hline(aes(yintercept =))` | identity | A full-width line at the layer's Y field (`yField`), one per distinct value in a panel; trains the y scale. Facets split it; blank rows draw nothing |
| `vline` | Vertical line | `geom_vline(aes(xintercept =))` | identity | A full-height line at the layer's X field (`xField`; `auto` = the first X), one per distinct value in a panel; trains the x scale. Facets split it; blank rows draw nothing |

### Position Types

| Value | DisplayName | ggplot2 | Description |
|-------|-------------|---------|-------------|
| `identity` | Identity | `position_identity` | No adjustment (overlap) |
| `stack` | Stacked | `position_stack` | Stack bars per category. A text layer stacks its labels the same way and puts each at `stackVjust` of its segment (`position_stack(vjust =)`) |
| `dodge` | Dodge | `position_dodge` | Side by side per category. A text layer puts each label over its dodged bar (`position_dodge(width =)` = the layer's `width`) |
| `dodge2` | Dodge (padded) | `position_dodge2` | Side by side with padding |
| `fill` | Fill (100%) | `position_fill` | Stack normalized to 100%; text as with `stack`, on the shares (`position_fill(vjust =)`) |
| `jitter` | Jitter | `position_jitter` | Random displacement (scatter) |
| `nudge` | Nudge | `position_nudge` | Every mark of the layer shifted by `nudgeX` / `nudgeY` — the previous-year bar offset behind the actual bar, labels above bars. A continuous axis trains on the shifted positions, as in ggplot2 |

### Line Types

| Value | ggplot2 Nr | SVG stroke-dasharray | Description |
|-------|-----------|---------------------|-------------|
| `solid` | 1 | — | Solid |
| `dashed` | 2 | `6 4` | Dashed |
| `dotted` | 3 | `2 3` | Dotted |
| `dashdot` | 4 | `6 3 2 3` | Dash-dot |
| `longdash` | 5 | `10 4` | Long dashed |
| `twodash` | 6 | `2 2 8 2` | Two-dash |

### Shapes

| Value | ggplot2 pch | Category | Behavior |
|-------|-------------|----------|----------|
| `circle` | 19 | Filled | `colour` = fill |
| `square` | 15 | Filled | `colour` = fill |
| `triangle` | 17 | Filled | `colour` = fill |
| `diamond` | 18 | Filled | `colour` = fill |
| `circleOpen` | 1 | Open | `colour` = stroke only |
| `squareOpen` | 0 | Open | `colour` = stroke only |
| `triangleOpen` | 2 | Open | `colour` = stroke only |
| `diamondOpen` | 5 | Open | `colour` = stroke only |
| `circleFilled` | 21 | Fill+Border | `fill` = interior, `colour` = stroke |
| `squareFilled` | 22 | Fill+Border | `fill` = interior, `colour` = stroke |
| `triangleFilled` | 24 | Fill+Border | `fill` = interior, `colour` = stroke |
| `diamondFilled` | 23 | Fill+Border | `fill` = interior, `colour` = stroke |
| `plus` | 3 | Line | `colour` = stroke |
| `cross` | 4 | Line | `colour` = stroke |
| `asterisk` | 8 | Line | `colour` = stroke |
| `star` | 11 | Line | `colour` = stroke |

Outlier shapes (subset): `circle`, `square`, `triangle`, `diamond`, `circleOpen`, `plus`, `cross`.

### Scale Types

Both `scaleX` and `scaleY` accept the same set:

| Value | DisplayName | Description |
|-------|-------------|-------------|
| `auto` | Auto | Detect from data |
| `linear` | Linear | Numeric axis |
| `log` | Logarithmic | Log scale (requires positive values) |
| `sqrt` | Square root | Square root transformation |
| `time` | Time | Date/time axis |
| `ordinal` | Ordinal (discrete) | Discrete band axis |
| `category` | Category (discrete) | Discrete band axis that also accepts numeric group codes (`0.5`, `1`, `2`) — the equivalent of R's `factor()`. Use this for bars and boxplots over numeric doses/years |

---

## Auto-Detection Rules

When `layer.type` is `auto`, ggpbi selects the geom based on field types:

| X | Y | Auto Geom | Notes |
|---|---|-----------|-------|
| Category | Numeric | `col` (bar) | stat_identity — or stat_sum when several rows share a category (e.g. a column set to *Don't summarize*) |
| Category | — | `bar` | stat_count |
| Numeric | — | `histogram` | stat_bin (30 bins default) |
| Numeric | Numeric | `point` | Scatter ("Don't summarize" on X) |
| Numeric | Category | `col` (bar, horizontal) | One row per category → value bars (geom_col orientation inference) |
| Numeric | Category | `point` | Multiple rows per category (via `detail`) → horizontal strip; line layers group by Y band |
| Time | Numeric | `line` | Time series |
| — | Numeric | `boxplot` | Distribution |

---

## Complete Examples

### Example 1: Minimal Bar Chart

The simplest valid ggpbi visual — only required fields, everything else auto:

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "a1b2c3d4e5f6g7h8i9j0",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 600,
    "height": 400
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": {
      "queryState": {
        "x": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "DimProduct"
                    }
                  },
                  "Property": "Category"
                }
              },
              "queryRef": "DimProduct.Category",
              "nativeQueryRef": "Category",
              "active": true
            }
          ]
        },
        "y": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "FactSales"
                    }
                  },
                  "Property": "Revenue"
                }
              },
              "queryRef": "FactSales.Revenue",
              "nativeQueryRef": "Revenue",
              "active": true
            }
          ]
        }
      }
    },
    "objects": {
      "layer1": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'bar'"
                }
              }
            }
          }
        }
      ]
    }
  }
}
```

### Example 2: Combo Chart (Bar + Line) with Two Y Fields

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "combo01234567890abcde",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 800,
    "height": 450
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": {
      "queryState": {
        "x": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "DimDate"
                    }
                  },
                  "Property": "Month"
                }
              },
              "queryRef": "DimDate.Month",
              "nativeQueryRef": "Month",
              "active": true
            }
          ]
        },
        "y": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "FactSales"
                    }
                  },
                  "Property": "Revenue"
                }
              },
              "queryRef": "FactSales.Revenue",
              "nativeQueryRef": "Revenue",
              "active": true
            },
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "FactSales"
                    }
                  },
                  "Property": "Target"
                }
              },
              "queryRef": "FactSales.Target",
              "nativeQueryRef": "Target",
              "active": true
            }
          ]
        }
      }
    },
    "objects": {
      "layer1": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'bar'"
                }
              }
            },
            "yField": {
              "expr": {
                "Literal": {
                  "Value": "'y1'"
                }
              }
            },
            "alpha": {
              "expr": {
                "Literal": {
                  "Value": "0.8D"
                }
              }
            }
          }
        }
      ],
      "layer2": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'line'"
                }
              }
            },
            "yField": {
              "expr": {
                "Literal": {
                  "Value": "'y2'"
                }
              }
            },
            "size": {
              "expr": {
                "Literal": {
                  "Value": "2D"
                }
              }
            },
            "lineStyle": {
              "expr": {
                "Literal": {
                  "Value": "'dashed'"
                }
              }
            }
          }
        }
      ]
    }
  }
}
```

### Example 3: Scatter with Color Grouping and Dark Theme

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "scatter567890abcdefghij",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 700,
    "height": 500
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": {
      "queryState": {
        "x": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Cars"
                    }
                  },
                  "Property": "Weight"
                }
              },
              "queryRef": "Cars.Weight",
              "nativeQueryRef": "Weight",
              "active": true
            }
          ]
        },
        "y": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Cars"
                    }
                  },
                  "Property": "MPG"
                }
              },
              "queryRef": "Cars.MPG",
              "nativeQueryRef": "MPG",
              "active": true
            }
          ]
        },
        "color": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Cars"
                    }
                  },
                  "Property": "Origin"
                }
              },
              "queryRef": "Cars.Origin",
              "nativeQueryRef": "Origin",
              "active": true
            }
          ]
        }
      }
    },
    "objects": {
      "layer1": [
        {
          "properties": {
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'point'"
                }
              }
            },
            "size": {
              "expr": {
                "Literal": {
                  "Value": "5D"
                }
              }
            },
            "shape": {
              "expr": {
                "Literal": {
                  "Value": "'diamondFilled'"
                }
              }
            },
            "pointFill": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#FFD700'" } } }
              }
            },
            "strokeWidth": {
              "expr": {
                "Literal": {
                  "Value": "1.5D"
                }
              }
            }
          }
        }
      ],
      "theme": [
        {
          "properties": {
            "panelFill": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#2D2D2D'" } } }
              }
            },
            "gridlineColor": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#444444'" } } }
              }
            },
            "ink": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#E0E0E0'" } } }
              }
            },
            "paper": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#1A1A1A'" } } }
              }
            },
            "baseSize": {
              "expr": {
                "Literal": {
                  "Value": "12D"
                }
              }
            }
          }
        }
      ],
      "legend": [
        {
          "properties": {
            "show": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "position": {
              "expr": {
                "Literal": {
                  "Value": "'bottom'"
                }
              }
            }
          }
        }
      ]
    }
  }
}
```

### Example 4: Boxplot with Notch, Faceted

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "boxplot890abcdefghijk",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 900,
    "height": 400
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": {
      "queryState": {
        "x": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Iris"
                    }
                  },
                  "Property": "Species"
                }
              },
              "queryRef": "Iris.Species",
              "nativeQueryRef": "Species",
              "active": true
            }
          ]
        },
        "y": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Iris"
                    }
                  },
                  "Property": "SepalLength"
                }
              },
              "queryRef": "Iris.SepalLength",
              "nativeQueryRef": "SepalLength",
              "active": true
            }
          ]
        },
        "facet": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Iris"
                    }
                  },
                  "Property": "PetalClass"
                }
              },
              "queryRef": "Iris.PetalClass",
              "nativeQueryRef": "PetalClass",
              "active": true
            }
          ]
        }
      }
    },
    "objects": {
      "layer1": [
        {
          "properties": {
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'boxplot'"
                }
              }
            }
          }
        }
      ],
      "boxplot": [
        {
          "properties": {
            "notch": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "stapleWidth": {
              "expr": {
                "Literal": {
                  "Value": "0.5D"
                }
              }
            },
            "coef": {
              "expr": {
                "Literal": {
                  "Value": "1.5D"
                }
              }
            },
            "outlierShape": {
              "expr": {
                "Literal": {
                  "Value": "'diamond'"
                }
              }
            }
          }
        }
      ]
    }
  }
}
```

### Example 5: Three-Layer Combo with Custom Colors

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "threelayer0123456789ab",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 800,
    "height": 500
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": {
      "queryState": {
        "x": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "DimDate"
                    }
                  },
                  "Property": "Quarter"
                }
              },
              "queryRef": "DimDate.Quarter",
              "nativeQueryRef": "Quarter",
              "active": true
            }
          ]
        },
        "y": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Fact"
                    }
                  },
                  "Property": "Revenue"
                }
              },
              "queryRef": "Fact.Revenue",
              "nativeQueryRef": "Revenue",
              "active": true
            },
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Fact"
                    }
                  },
                  "Property": "Costs"
                }
              },
              "queryRef": "Fact.Costs",
              "nativeQueryRef": "Costs",
              "active": true
            },
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Fact"
                    }
                  },
                  "Property": "Margin"
                }
              },
              "queryRef": "Fact.Margin",
              "nativeQueryRef": "Margin",
              "active": true
            }
          ]
        }
      }
    },
    "objects": {
      "layer1": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'bar'"
                }
              }
            },
            "yField": {
              "expr": {
                "Literal": {
                  "Value": "'y1'"
                }
              }
            },
            "alpha": {
              "expr": {
                "Literal": {
                  "Value": "0.6D"
                }
              }
            }
          }
        }
      ],
      "layer2": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'line'"
                }
              }
            },
            "yField": {
              "expr": {
                "Literal": {
                  "Value": "'y2'"
                }
              }
            },
            "size": {
              "expr": {
                "Literal": {
                  "Value": "2D"
                }
              }
            },
            "fill": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#E66C37'" } } }
              }
            }
          }
        }
      ],
      "layer3": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'point'"
                }
              }
            },
            "yField": {
              "expr": {
                "Literal": {
                  "Value": "'y3'"
                }
              }
            },
            "size": {
              "expr": {
                "Literal": {
                  "Value": "6D"
                }
              }
            },
            "fill": {
              "solid": {
                "color": { "expr": { "Literal": { "Value": "'#2E7D32'" } } }
              }
            }
          }
        }
      ],
      "scaleX": [
        {
          "properties": {
            "label": {
              "expr": {
                "Literal": {
                  "Value": "'Quarter'"
                }
              }
            }
          }
        }
      ],
      "scaleY": [
        {
          "properties": {
            "label": {
              "expr": {
                "Literal": {
                  "Value": "'EUR'"
                }
              }
            }
          }
        }
      ]
    }
  }
}
```

### Example 6: Horizontal Grouped Bars with Jitter Overlay

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.11.0/schema.json",
  "name": "jitter0123456789abcdef",
  "position": {
    "x": 40,
    "y": 40,
    "z": 0,
    "width": 600,
    "height": 500
  },
  "visual": {
    "visualType": "ggpbiGrammarOfGraphics",
    "query": {
      "queryState": {
        "x": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Survey"
                    }
                  },
                  "Property": "Department"
                }
              },
              "queryRef": "Survey.Department",
              "nativeQueryRef": "Department",
              "active": true
            }
          ]
        },
        "y": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Survey"
                    }
                  },
                  "Property": "Score"
                }
              },
              "queryRef": "Survey.Score",
              "nativeQueryRef": "Score",
              "active": true
            }
          ]
        },
        "color": {
          "projections": [
            {
              "field": {
                "Column": {
                  "Expression": {
                    "SourceRef": {
                      "Entity": "Survey"
                    }
                  },
                  "Property": "Gender"
                }
              },
              "queryRef": "Survey.Gender",
              "nativeQueryRef": "Gender",
              "active": true
            }
          ]
        }
      }
    },
    "objects": {
      "layer1": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'bar'"
                }
              }
            },
            "position": {
              "expr": {
                "Literal": {
                  "Value": "'dodge'"
                }
              }
            },
            "orientation": {
              "expr": {
                "Literal": {
                  "Value": "'y'"
                }
              }
            },
            "alpha": {
              "expr": {
                "Literal": {
                  "Value": "0.4D"
                }
              }
            }
          }
        }
      ],
      "layer2": [
        {
          "properties": {
            "enabled": {
              "expr": {
                "Literal": {
                  "Value": "true"
                }
              }
            },
            "type": {
              "expr": {
                "Literal": {
                  "Value": "'point'"
                }
              }
            },
            "position": {
              "expr": {
                "Literal": {
                  "Value": "'jitter'"
                }
              }
            },
            "jitterWidth": {
              "expr": {
                "Literal": {
                  "Value": "0.2D"
                }
              }
            },
            "jitterHeight": {
              "expr": {
                "Literal": {
                  "Value": "0.1D"
                }
              }
            },
            "size": {
              "expr": {
                "Literal": {
                  "Value": "3D"
                }
              }
            }
          }
        }
      ]
    }
  }
}
```

### Example 7: Line with Arrow

```json
{
  "objects": {
    "layer1": [{
      "properties": {
        "type": { "expr": { "Literal": { "Value": "'line'" } } },
        "size": { "expr": { "Literal": { "Value": "2" } } },
        "arrowShow": { "expr": { "Literal": { "Value": "true" } } },
        "arrowType": { "expr": { "Literal": { "Value": "'closed'" } } },
        "arrowLength": { "expr": { "Literal": { "Value": "12" } } },
        "arrowEnds": { "expr": { "Literal": { "Value": "'last'" } } }
      }
    }]
  }
}
```

---

## ggpbir Property → ggplot2 Mapping

| ggpbir Property | ggplot2 Equivalent | Notes |
|---------------|-------------------|-------|
| `layer1.type` | `geom_*()` | `bar` = `geom_col` (with y) / `geom_bar` (without), `point` = `geom_point`, etc. |
| `layer1.alpha` | `alpha` | Transparency |
| `layer1.size` | `size` / `linewidth` | Point radius or line width |
| `layer1.fill` | `colour` / `fill` | Static color override |
| `layer1.lineStyle` | `linetype` | Dash pattern |
| `layer1.position` | `position` | `position_stack()`, `position_dodge()`, etc. |
| `layer1.orientation` | `orientation` | `"x"` or `"y"` |
| `layer1.shape` | `shape` | Point shape (pch number → name) |
| `layer1.pointFill` | `fill` | Fill for shapes 21–25 |
| `layer1.strokeWidth` | `stroke` | Border width |
| `layer1.just` | `just` | Bar alignment |
| `layer1.jitterWidth` | `width` (jitter) | Jitter width |
| `layer1.jitterHeight` | `height` (jitter) | Jitter height |
| `layer1.width` | `width` | Bar width; on a dodged text layer `position_dodge(width =)` |
| `layer1.nudgeX` / `nudgeY` | `position_nudge(x =, y =)` | With `position: 'nudge'`; R code view: `position = position_nudge(x = -0.08)` |
| `layer1.stackVjust` | `position_stack(vjust =)` / `position_fill(vjust =)` | Text with `position: 'stack'` / `'fill'`; R code view: `position = position_stack(vjust = 0.5)` |
| `layer1.arrowShow` | `arrow` | Arrow on/off |
| `scaleX.type` | `scale_x_*()` | Scale type |
| `scaleX.label` | `xlab()` | Axis title |
| `scaleX.labelFormat` | `scale_x_continuous(labels=)` | `scales::label_number()` / `label_percent()` / `label_currency()` |
| `scaleX.dateFormat` | `scale_x_date(date_labels=)` | Date granularity |
| `scaleY.type` | `scale_y_*()` | Scale type |
| `scaleY.label` | `ylab()` | Axis title |
| `scaleY.labelFormat` | `scale_y_continuous(labels=)` | `scales::label_number()` / `label_percent()` / `label_currency()` |
| `scaleY.dateFormat` | `scale_y_date(date_labels=)` | Date granularity |
| `legend.show` | `theme(legend.position=)` | `FALSE` = `"none"` |
| `legend.position` | `theme(legend.position=)` | `"right"`, `"bottom"`, `"top"`, `"left"`, `"inside"` |
| `legend.justification` | `theme(legend.justification=)` | `topRight` = `"top right"`, … |
| `legend.positionInside` | `theme(legend.position.inside=)` | `"0.95, 0.9"` = `c(0.95, 0.9)` |
| `legend.nrow` | `guides(colour = guide_legend(nrow=))` | `0` = automatic |
| `legend.ncol` | `guides(colour = guide_legend(ncol=))` | `0` = automatic |
| `legend.byrow` | `guides(colour = guide_legend(byrow=))` | `true` = `TRUE` |
| `legend.reverse` | `guides(colour = guide_legend(reverse=))` | `true` = `TRUE` |
| `theme.panelFill` | `panel.background` | Plot area background |
| `theme.gridlineColor` | `panel.grid` | Grid lines |
| `theme.ink` | `axis.text`, `axis.title` | Text color |
| `theme.paper` | `plot.background` | Outer background |
| `theme.baseSize` | `base_size` | `theme_grey(base_size=)` |
| `facet.columns` | `facet_wrap(ncol=)` | Grid columns |
| `facet.freeX` / `facet.freeY` | `facet_wrap(scales=)` | `"free_x"`, `"free_y"`, `"free"` |
| `facet.heights` | `ggh4x::force_panelsizes(rows=)` | Relative row heights (patchwork `heights`) |
| `facet.widths` | `ggh4x::force_panelsizes(cols=)` | Relative column widths (patchwork `widths`) |
| `facet.strips` | `theme(strip.text = element_blank())` | `false` = no strip labels |
| `facet.rowAxes` | — (ggpbi) | Axes per row; R code view: `facet_wrap(row_axes = c("xy", "none"))` |
| `scaleY.position` | `scale_y_continuous(position=)` | `"right"` |
| `scaleX.position` | `scale_x_discrete(position=)` / `scale_x_continuous(position=)` | `"top"` |
| `scaleX.reverse` / `scaleY.reverse` | `scale_x_discrete(limits = rev)` / `scale_y_discrete(limits = rev)` | Discrete axes only |
| `scaleX.labelUnit` / `scaleY.labelUnit` | `label_number(scale=, suffix=)` | Power BI display units |
| `scaleX.unitSuffix` / `scaleY.unitSuffix` | `cut_short_scale()` letters; R code view: `unit_suffix =` | K/M/B/T, with space, or the language's word |
| `scaleX.labelDecimals` / `scaleY.labelDecimals` | `label_number(accuracy = 0.1)` | Fixed decimals on every label; R code view: `label_decimals = 1` |
| `scaleX.dateBreaks` | `scale_x_date(date_breaks=)` | Label spacing on a time axis |
| `scaleX.dateLabelPosition` | — (ggpbi; in ggplot2, labels at mid-period `breaks` with ticks on the period bounds) | `period` = labels centred over each period's data, tappable; R code view: `date_label_position = "period"` |
| `scaleX.labelColor` / `scaleY.labelColor` | `theme(axis.text.x/y = element_text(colour=))` | Tick label colour |
| `scaleX.showLabels` / `scaleY.showLabels` | `theme(axis.text.x/y = element_blank())`, `scale_*(labels = NULL)` | `false` = no labels, no room; R code view: `labels = NULL` (with a label format: `show_labels = FALSE`) |
| `scaleX.expand` | `scale_x_*(expand=)` | `none` = `expansion(0)` (R code view: `expand = c(0, 0)`); `halfStep` = `expansion(add = resolution(x) / 2)` (R code view: `expand = "halfStep"`) |
| `theme.gridX` / `theme.gridY` / `theme.gridMinor` | `panel.grid.major.x/y`, `panel.grid.minor` | Grid switches |
| `theme.ticks` | `axis.ticks` | Tick marks |
| `theme.axisLineX` / `theme.axisLineY` | `axis.line.x` / `axis.line.y` = `element_line()` | Axis lines |
| `theme.preset: 'business'` | `theme_minimal() + theme(panel.grid = element_blank(), axis.ticks = element_blank(), axis.line.x = element_line())` | Business-chart theme |
| `theme.fontFamily` | `base_family` | Font |
| `layer1.endPoint` / `endLabel` | `geom_point()` / `geom_text()` on `slice_max(.x, x)` | Direct labels at the line end |
| `layer1.endMarksAt` | `geom_point()` / `geom_text()` on `slice_max(.x, x, by = year(x))` | `yearEnds`: the same marks at every completed year |
| `layer1.lastFill` | `aes(fill = x == max(x))` + `scale_fill_manual()` | The last bar's colour. A shortcut: the general form is a Fill field plus `scaleFill.values`, which `lastFill` overrides for the last bar |
| `fill` well | `aes(fill =)` | Bar fill by level |
| `scaleColor.values` | `scale_colour_manual(values =)` | Named: `c(pos = "#2E7D32")`; by order: `c("#2E7D32", "#C62828")` |
| `scaleFill.values` | `scale_fill_manual(values =)` | Same form; unnamed levels are grey50 (`na.value`) |
| `pattern` well | `aes(pattern =)` (ggpattern) | Bar and crossbar pattern by level; R code view writes `geom_col_pattern()` |
| `scalePattern.values` | `scale_pattern_manual(values =)` (ggpattern) | `c(FC = "stripe", AC = "none")`; `none`, `stripe`, `crosshatch` |
| `layer1.patternAngle` / `patternSpacing` / `patternDensity` / `patternColour` | `pattern_angle`, `pattern_spacing`, `pattern_density`, `pattern_colour` | Spacing in px here, a fraction of the panel in ggpattern — the R code view writes the px value |
| `layer1.selectedFill` | — (interactive; like `gghighlight()` on the selected rows) | The selected bars' colour, nothing fades |

---

## Accessibility & Interactivity

### Accessibility

- **ARIA**: SVG `role="img"`, data points `role="listitem"` with `aria-label`
  — position and value as the axes print them, in the report language: a
  monthly bar reads "Dez. 2025: 5,1", never the raw date or a long float.
  Dates are never coarser than the data are spaced; numbers are one digit
  finer than the axis, like an end label. Full rules in the guide's
  *Accessibility* section
- **Keyboard**: Tab → Enter/Space (select) → Arrow keys (navigate) → Escape (clear)
- **High contrast**: Automatically detected via `host.colorPalette.isHighContrast`
- **Focus ring**: Blue outline on keyboard-focused elements, never on a mouse click or tap; mobile webviews show no grey tap flash

### Cross-Filtering

Click on data points to cross-filter other visuals:

- **Single click**: Select one data point
- **Shift+click**: Add to selection (multi-select)
- **Background click**: Clear selection

The selection shows only through transparency or colour: unselected marks
fade (default) or turn grey, selected marks keep their own look — see the
[Selection Object](#selection-object).

Every data mark is clickable: points, bars, labels, segments, lines,
areas, density curves, smooth bands, boxes, violins and histogram bins.
A mark selects the rows it stands for — a line its series, a box its
category, a bin the rows it counted. Reference lines are not clickable.

### Capabilities

| Feature | Value |
|---------|-------|
| `supportsHighlight` | `true` |
| `supportsMultiVisualSelection` | `true` |
| `supportsKeyboardFocus` | `true` |
| `supportsLandingPage` | `true` |
