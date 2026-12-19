# ggplot2 Sample Gallery

<!-- GENERATED FILE — do not edit by hand.
     Edit docs/gallery/samples.ts and run: npm run gallery -->

Classic ggplot2 examples reproduced with ggpbi, side by side. Every image
below was rendered by the exact ggpbi code shown next to it — the gallery is
regenerated from [`docs/gallery/samples.ts`](gallery/samples.ts) with
`npm run gallery`, and `tests/gallery.test.ts` verifies that each sample
renders and that this page stays in sync.

**Try it yourself:** each snippet assumes a container element `el`, the
builder from the library, and a dataset from
[`docs/gallery/data.ts`](gallery/data.ts) (verbatim copies of the classic R
datasets `mtcars`, `iris`, `ToothGrowth`, `economics`, plus `sales`,
twelve invented months, `salesScenarios`, the same months by scenario
(actual, plan, forecast), `bridge`, an invented profit bridge, `units`,
two invented business units, and `regions`, five invented regions (with
`regionTable`, the same figures as a long table with a bar column), and
`revenueMix`, invented revenue by year and product line, and
`rolling`, an invented rolling year across a year end, for the
business-chart samples):

```js
import { ggpbi, themeDark, themeMinimal, themeBusiness } from 'ggpbi';
import { mtcars, iris, toothGrowth, economics, sales, bridge, salesScenarios, units, regions, regionTable, revenueMix, rolling } from './gallery/data';
```

See the [guide](guide.md) for the full API.

## Contents

- [Scatter plot](#scatter-plot)
- [Scatter plot with colour mapping](#scatter-plot-with-colour-mapping)
- [Bubble chart (size aesthetic)](#bubble-chart-size-aesthetic)
- [Linear regression with confidence band](#linear-regression-with-confidence-band)
- [LOESS smoother](#loess-smoother)
- [Reference lines](#reference-lines)
- [Time series line](#time-series-line)
- [Multiple series (colour grouping)](#multiple-series-colour-grouping)
- [Legend inside the panel (legend.position = "inside")](#legend-inside-the-panel-legendposition-inside)
- [Direct labels at the line ends instead of a legend](#direct-labels-at-the-line-ends-instead-of-a-legend)
- [Legend from layers (aes(colour = "…"))](#legend-from-layers-aescolour)
- [Legend in two rows, reversed, one label from the data (guide_legend())](#legend-in-two-rows-reversed-one-label-from-the-data-guidelegend)
- [Bar chart (stat_count)](#bar-chart-statcount)
- [Stacked bars (weighted count)](#stacked-bars-weighted-count)
- [Grouped bars (position dodge)](#grouped-bars-position-dodge)
- [Variance coloured by sign (scale_fill_manual)](#variance-coloured-by-sign-scalefillmanual)
- [Waterfall from ymin/ymax (geom_crossbar)](#waterfall-from-yminymax-geomcrossbar)
- [Variance waterfall with connectors (geom_step)](#variance-waterfall-with-connectors-geomstep)
- [Same scale across charts: the big unit (geom_blank)](#same-scale-across-charts-the-big-unit-geomblank)
- [Same scale across charts: the small unit (geom_blank)](#same-scale-across-charts-the-small-unit-geomblank)
- [Horizontal bar chart (coord_flip)](#horizontal-bar-chart-coordflip)
- [Actual in front of previous year (width + position_nudge)](#actual-in-front-of-previous-year-width-positionnudge)
- [Stacked columns with labels at the data](#stacked-columns-with-labels-at-the-data)
- [Text table (cross of two discrete scales)](#text-table-cross-of-two-discrete-scales)
- [Table with a bar column (facets as columns)](#table-with-a-bar-column-facets-as-columns)
- [Histogram](#histogram)
- [Density curves](#density-curves)
- [Notched boxplot](#notched-boxplot)
- [Violin plot with jittered points](#violin-plot-with-jittered-points)
- [Jittered points](#jittered-points)
- [Stacked area chart](#stacked-area-chart)
- [Faceting (small multiples)](#faceting-small-multiples)
- [Wrapped facets (facet_wrap)](#wrapped-facets-facetwrap)
- [Line over bars (facet row heights)](#line-over-bars-facet-row-heights)
- [The Power BI look](#the-power-bi-look)
- [The same columns in the default theme](#the-same-columns-in-the-default-theme)
- [Business-chart theme (theme_business)](#business-chart-theme-themebusiness)
- [Actual, plan and forecast (scale_pattern_manual)](#actual-plan-and-forecast-scalepatternmanual)
- [Year separator and two-line months](#year-separator-and-two-line-months)
- [Text labels](#text-labels)
- [Repelled labels (ggrepel)](#repelled-labels-ggrepel)
- [Highlighting (gghighlight)](#highlighting-gghighlight)
- [Highlight + direct labels (the Valiant)](#highlight-direct-labels-the-valiant)
- [Dumbbell — min and max per category](#dumbbell-min-and-max-per-category)
- [Dumbbell from pre-aggregated data (geom_segment)](#dumbbell-from-pre-aggregated-data-geomsegment)
- [Point range (mean ± sd)](#point-range-mean-sd)
- [Six layers (mean, ± sd, best and worst)](#six-layers-mean-sd-best-and-worst)
- [Dark theme](#dark-theme)
- [Not yet in ggpbi](#not-yet-in-ggpbi)

## Scatter plot

**ggplot2**

```r
ggplot(mtcars, aes(wt, mpg)) +
  geom_point()
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg' })
  .geom('point')
  .size(640, 400)
  .renderTo(el);
```

![Scatter plot](gallery/scatter.svg)

## Scatter plot with colour mapping

**ggplot2**

```r
ggplot(iris, aes(Sepal.Length, Sepal.Width, colour = Species)) +
  geom_point(size = 2)
```

**ggpbi**

```js
ggpbi()
  .data(iris)
  .aes({ x: 'Sepal.Length', y: 'Sepal.Width', color: 'Species' })
  .geom('point', { size: 5 })
  .size(640, 400)
  .renderTo(el);
```

![Scatter plot with colour mapping](gallery/scatter-color.svg)

## Bubble chart (size aesthetic)

**ggplot2**

```r
ggplot(mtcars, aes(wt, mpg, size = hp)) +
  geom_point(alpha = 0.6)
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg', size: 'hp' })
  .geom('point', { alpha: 0.6 })
  .size(640, 400)
  .renderTo(el);
```

![Bubble chart (size aesthetic)](gallery/scatter-size.svg)

## Linear regression with confidence band

**ggplot2**

```r
ggplot(mtcars, aes(wt, mpg)) +
  geom_point() +
  geom_smooth(method = "lm")
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg' })
  .geom('point')
  .geom('smooth', { method: 'lm' })
  .size(640, 400)
  .renderTo(el);
```

![Linear regression with confidence band](gallery/smooth-lm.svg)

## LOESS smoother

**ggplot2**

```r
ggplot(mtcars, aes(disp, mpg)) +
  geom_point() +
  geom_smooth(method = "loess")
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'disp', y: 'mpg' })
  .geom('point')
  .geom('smooth', { method: 'loess' })
  .size(640, 400)
  .renderTo(el);
```

![LOESS smoother](gallery/smooth-loess.svg)

## Reference lines

**ggplot2**

```r
ggplot(mtcars, aes(wt, mpg)) +
  geom_point() +
  geom_hline(yintercept = mean(mtcars$mpg), colour = "red", linetype = "dashed") +
  geom_vline(xintercept = mean(mtcars$wt), linetype = "dashed")
```

**ggpbi**

```js
const mean = (f) => mtcars.reduce((s, d) => s + d[f], 0) / mtcars.length;
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg' })
  .geom('point')
  .geom('hline', { yintercept: mean('mpg'), color: 'red', linetype: 'dashed' })
  .geom('vline', { xintercept: mean('wt'), linetype: 'dashed' })
  .size(640, 400)
  .renderTo(el);
```

![Reference lines](gallery/reference-lines.svg)

> Reference lines ignore the bound data — their position comes from the layer config alone, so they overlay any chart type.

## Time series line

**ggplot2**

```r
ggplot(economics, aes(date, unemploy)) +
  geom_line()
```

**ggpbi**

```js
ggpbi()
  .data(economics)
  .aes({ x: 'date', y: 'unemploy' })
  .geom('line')
  .labels('date', 'unemploy (thousands)')
  .size(640, 400)
  .renderTo(el);
```

![Time series line](gallery/line-time.svg)

## Multiple series (colour grouping)

**ggplot2**

```r
economics_long <- economics |>
  pivot_longer(c(psavert, uempmed))
ggplot(economics_long, aes(date, value, colour = name)) +
  geom_line()
```

**ggpbi**

```js
const long = economics.flatMap((d) => [
  { date: d.date, series: 'psavert', value: d.psavert },
  { date: d.date, series: 'uempmed', value: d.uempmed },
]);
ggpbi()
  .data(long)
  .aes({ x: 'date', y: 'value', color: 'series' })
  .geom('line')
  .size(640, 400)
  .renderTo(el);
```

![Multiple series (colour grouping)](gallery/line-multi.svg)

## Legend inside the panel (legend.position = "inside")

**ggplot2**

```r
economics_long <- economics |>
  transmute(date, `Unemployed (k)` = unemploy / 1000, `Savings rate (%)` = psavert) |>
  pivot_longer(-date, names_to = "series")
ggplot(economics_long, aes(date, value, colour = series)) +
  geom_line() +
  theme_minimal() +
  theme(legend.position = "inside", legend.position.inside = c(0.55, 1),
        legend.justification = "top") +
  labs(x = NULL, y = NULL)
```

**ggpbi**

```js
const long = economics.flatMap((d) => [
  { date: d.date, series: 'Unemployed (k)', value: d.unemploy / 1000 },
  { date: d.date, series: 'Savings rate (%)', value: d.psavert },
]);
ggpbi()
  .data(long)
  .aes({ x: 'date', y: 'value', color: 'series' })
  .geom('line')
  .legend({ position: 'inside', positionInside: [0.55, 1], justification: 'top' })
  .theme(themeMinimal())
  .labels(' ', ' ')
  .size(640, 360)
  .renderTo(el);
```

![Legend inside the panel (legend.position = "inside")](gallery/legend-inside.svg)

> The legend moves into the panel and the panel keeps the full width. `justification` names the corner of the legend box, and without `positionInside` the box sits in that corner of the panel. With `positionInside: [x, y]` (relative, 0–1 from the left and bottom) the corner sits on that point instead. The legend has a background in the paper colour, so lines pass behind it. In Power BI: Legend → Position *Inside the panel*, then **Inside: corner**, and optionally **Inside: x, y**.

## Direct labels at the line ends instead of a legend

**ggplot2**

```r
ggplot(economics, aes(date)) +
  geom_line(aes(y = psavert), colour = "#118DFF") +
  geom_line(aes(y = uempmed), colour = "#E66C37") +
  geom_text(data = ~ slice_max(.x, date), aes(y = psavert, label = "Savings rate (%)"),
            colour = "#118DFF", hjust = 0, nudge_x = 60) +
  geom_text(data = ~ slice_max(.x, date), aes(y = uempmed, label = "Median weeks unemployed"),
            colour = "#E66C37", hjust = 0, nudge_x = 60) +
  theme_minimal() +
  labs(x = NULL, y = NULL)
```

**ggpbi**

```js
ggpbi()
  .data(economics)
  .aes({ x: 'date', y: 'psavert' })
  .layer({ geom: { type: 'line', color: '#118DFF', endLabel: true, labelTemplate: 'Savings rate (%)' }, aes: { y: 'psavert' } })
  .layer({ geom: { type: 'line', color: '#E66C37', endLabel: true, labelTemplate: 'Median weeks unemployed' }, aes: { y: 'uempmed' } })
  .theme(themeMinimal())
  .labels(' ', ' ')
  .size(640, 360)
  .renderTo(el);
```

![Direct labels at the line ends instead of a legend](gallery/end-labels.svg)

> The other way to name series: no legend box at all. Each line names itself at its end, in its own colour (`endLabel` with a `labelTemplate`). This already existed before the inside legend; it suits a few series in wide data, one layer each. In Power BI: one measure per layer in Y, Layer → **End label** on and **Label template** set to the series name.

## Legend from layers (aes(colour = "…"))

**ggplot2**

```r
ggplot(sales, aes(reorder(month, monthNo), group = 1)) +
  geom_line(aes(y = ac, colour = "Actual")) +
  geom_line(aes(y = py, colour = "Previous year")) +
  geom_line(aes(y = pl, colour = "Plan"), linetype = "dashed") +
  scale_colour_manual(values = c(Actual = "#404040", `Previous year` = "#A6A6A6", Plan = "#5B8DB8"),
                      breaks = c("Actual", "Previous year", "Plan")) +
  theme_minimal() +
  theme(legend.position = "inside", legend.justification = "top left") +
  labs(x = NULL, y = "Sales (k)", colour = NULL)
```

**ggpbi**

```js
ggpbi()
  .data(sales)
  .aes({ x: 'month', y: 'ac' })
  .layer({ geom: { type: 'line', color: '#404040', legendLabel: 'Actual' }, aes: { y: 'ac' } })
  .layer({ geom: { type: 'line', color: '#A6A6A6', legendLabel: 'Previous year' }, aes: { y: 'py' } })
  .layer({ geom: { type: 'line', color: '#5B8DB8', linetype: 'dashed', legendLabel: 'Plan' }, aes: { y: 'pl' } })
  .legend({ position: 'inside', justification: 'top left' })
  .theme(themeMinimal())
  .labels(' ', 'Sales (k)')
  .size(640, 360)
  .renderTo(el);
```

![Legend from layers (aes(colour = "…"))](gallery/layer-legend.svg)

> Three measures, one layer each, each in its own fixed colour — no Color field to make a legend from. ggplot2 maps a constant to colour per layer, `aes(colour = "Plan")`; in ggpbi that is the layer's `legendLabel`. The keys come in layer order, in the layer colour and key shape, and the dashed layer has a dashed key. Two layers with the same label share a key; a layer with no data (a measure blank under the current filter) has none. A Color field, when there is one, makes the legend instead. In Power BI: one measure per layer in Y, Layer → General → **Legend label** on each. `sales` is invented data.

## Legend in two rows, reversed, one label from the data (guide_legend())

**ggplot2**

```r
plan <- sprintf("Plan (%+.0f%% vs PY)", 100 * (sum(sales$pl) / sum(sales$py) - 1))
ggplot(sales, aes(reorder(month, monthNo), group = 1)) +
  geom_line(aes(y = py, colour = "Previous year")) +
  geom_line(aes(y = pl, colour = plan), linetype = "dashed") +
  geom_line(aes(y = ac, colour = "Actual")) +
  scale_colour_manual(values = setNames(c("#A6A6A6", "#5B8DB8", "#404040"), c("Previous year", plan, "Actual")),
                      breaks = c("Previous year", plan, "Actual")) +
  guides(colour = guide_legend(nrow = 2, reverse = TRUE)) +
  theme_minimal() +
  theme(legend.position = "bottom", legend.justification = "left") +
  labs(x = NULL, y = "Sales (k)", colour = NULL)
```

**ggpbi**

```js
// The plan's growth over the previous year: one value on every row,
// as a measure in the Tooltips well delivers it in Power BI.
const growth = sales.reduce((s, d) => s + d.pl, 0) / sales.reduce((s, d) => s + d.py, 0) - 1;
ggpbi()
  .data(sales.map(d => ({ ...d, planGrowth: growth })))
  .aes({ x: 'month', y: 'ac' })
  .layer({ geom: { type: 'line', color: '#A6A6A6', legendLabel: 'Previous year' }, aes: { y: 'py' } })
  .layer({ geom: { type: 'line', color: '#5B8DB8', linetype: 'dashed', legendLabel: 'Plan ({planGrowth:+.0%} vs PY)' }, aes: { y: 'pl' } })
  .layer({ geom: { type: 'line', color: '#404040', legendLabel: 'Actual' }, aes: { y: 'ac' } })
  .legend({ position: 'bottom', nrow: 2, reverse: true })
  .theme(themeMinimal())
  .labels(' ', 'Sales (k)')
  .size(400, 260)
  .renderTo(el);
```

![Legend in two rows, reversed, one label from the data (guide_legend())](gallery/legend-rows.svg)

> A small chart with the legend below it, in two rows instead of one long one: ggplot2's `guides(colour = guide_legend(nrow = 2))`, `.legend({ nrow: 2 })`. ggplot2 fills the grid column by column (`byrow = FALSE`), so the first two keys stand one above the other; the room below the panel grows by the extra row. Actual is drawn last, on top of the others, but listed first: `reverse = TRUE`. The plan's key names its growth over the previous year, taken from the data — `legendLabel: 'Plan ({planGrowth:+.0%} vs PY)'` — so under another filter it reads differently; a label that comes out blank drops its key. In Power BI: three measures in Y, the growth measure in Tooltips, Layer 2 → **Legend label** `Plan ({Plan growth:+.0%} vs PY)`, Legend → Position *Bottom*, **Rows** 2, **Reverse order** on. `sales` is invented data.

## Bar chart (stat_count)

**ggplot2**

```r
ggplot(mtcars, aes(factor(cyl))) +
  geom_bar()
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'cyl' })
  .geom('bar')
  .scale({ x: 'category' })
  .labels('cyl', 'count')
  .size(640, 400)
  .renderTo(el);
```

![Bar chart (stat_count)](gallery/bar-count.svg)

> Like `factor(cyl)` in R, `scale({ x: 'category' })` forces the numeric field onto a discrete axis.

## Stacked bars (weighted count)

**ggplot2**

```r
ggplot(ToothGrowth, aes(factor(dose), fill = supp)) +
  geom_bar(aes(weight = len))
```

**ggpbi**

```js
ggpbi()
  .data(toothGrowth)
  .aes({ x: 'dose', color: 'supp', weight: 'len' })
  .geom('bar', { position: 'stack' })
  .scale({ x: 'category' })
  .labels('dose', 'sum of len')
  .size(640, 400)
  .renderTo(el);
```

![Stacked bars (weighted count)](gallery/bar-stack.svg)

## Grouped bars (position dodge)

**ggplot2**

```r
ggplot(ToothGrowth, aes(factor(dose), fill = supp)) +
  geom_bar(aes(weight = len), position = "dodge")
```

**ggpbi**

```js
ggpbi()
  .data(toothGrowth)
  .aes({ x: 'dose', color: 'supp', weight: 'len' })
  .geom('bar', { position: 'dodge' })
  .scale({ x: 'category' })
  .labels('dose', 'sum of len')
  .size(640, 400)
  .renderTo(el);
```

![Grouped bars (position dodge)](gallery/bar-dodge.svg)

## Variance coloured by sign (scale_fill_manual)

**ggplot2**

```r
sales |>
  mutate(delta = ac - py, sign = ifelse(delta >= 0, "pos", "neg")) |>
  ggplot(aes(reorder(month, monthNo), delta, fill = sign)) +
  geom_col() +
  scale_fill_manual(values = c(pos = "#8CB400", neg = "#E0301E")) +
  labs(x = NULL, y = "AC - PY (k)")
```

**ggpbi**

```js
const variance = sales.map(d => ({
  ...d, delta: d.ac - d.py, sign: d.ac >= d.py ? 'pos' : 'neg',
}));
ggpbi()
  .data(variance)
  .aes({ x: 'month', y: 'delta', fill: 'sign' })
  .geom('col', { alpha: 1 })
  .scale({ fill: { values: { pos: '#8CB400', neg: '#E0301E' } } })
  .theme(themeMinimal())
  .labels(' ', 'AC - PY (k)')
  .size(640, 360)
  .renderTo(el);
```

![Variance coloured by sign (scale_fill_manual)](gallery/bars-sign.svg)

> Green and red by sign from two general pieces: a field in `fill` and a manual scale that names a colour per level. Levels the scale does not name are drawn grey (ggplot2's `na.value`). In Power BI: month in X, the variance measure in Y and a measure returning "pos" or "neg" in Fill (or a sign column), then Fill scale → Values `pos = #8CB400, neg = #E0301E`. `sales` is invented data.

## Waterfall from ymin/ymax (geom_crossbar)

**ggplot2**

```r
ggplot(bridge, aes(reorder(step, order), y = end, ymin = start, ymax = end, fill = kind)) +
  geom_crossbar(width = 0.6, fatten = 0, size = 0) +
  scale_fill_manual(values = c(total = "#404040", up = "#8CB400", down = "#E0301E")) +
  labs(x = NULL, y = "Profit (k)")
```

**ggpbi**

```js
ggpbi()
  .data(bridge)
  .aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end', fill: 'kind' })
  .geom('crossbar', { width: 0.6, fatten: 0, size: 0 })
  .scale({ fill: { values: { total: '#404040', up: '#8CB400', down: '#E0301E' } } })
  .theme(themeMinimal())
  .labels(' ', 'Profit (k)')
  .legend(false)
  .size(640, 360)
  .renderTo(el);
```

![Waterfall from ymin/ymax (geom_crossbar)](gallery/waterfall.svg)

> A waterfall without a waterfall geom: each bar floats from `ymin` to `ymax` — the running total before and after its step — as a crossbar without a middle line (`fatten = 0`) or outline (`size = 0`). The cumulation lives in the data (`start`, `end` — in R `end = cumsum(delta)`, `start = lag(end, default = 0)`, the totals on zero); the colours come from a fill field and `scale_fill_manual()`. In Power BI: step in X, start and end as two measures in Y, layer type Crossbar, Size 0; kind in Fill and Fill scale → Values. `bridge` is invented data.

## Variance waterfall with connectors (geom_step)

**ggplot2**

```r
ggplot(bridge, aes(reorder(step, order), end, ymin = start, ymax = end, fill = kind)) +
  geom_step(aes(group = 1), colour = "grey20", linewidth = 0.5) +
  geom_crossbar(width = 0.6, fatten = 0, linewidth = 0) +
  geom_text(aes(y = top, label = label), vjust = -0.5) +
  scale_fill_manual(values = c(total = "#404040", up = "#8CB400", down = "#E0301E")) +
  labs(x = NULL, y = NULL, title = "**Profit** in k<br>PY..AC") +
  theme_minimal() +
  theme(legend.position = "none", panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.line.x = element_line(colour = "black"), axis.text.y = element_blank(),
        axis.text = element_text(size = 11, colour = "grey20"),
        plot.title = ggtext::element_markdown(size = 11), plot.title.position = "plot")
```

**ggpbi**

```js
ggpbi()
  .data(bridge)
  .aes({ x: 'step', y: 'end', ymin: 'start', ymax: 'end', fill: 'kind' })
  .geom('line', { step: 'hv', color: '#333333', size: 0.5 })
  .geom('crossbar', { width: 0.6, fatten: 0, size: 0 })
  .layer({ geom: { type: 'text', dy: '-0.5em' }, aes: { y: 'top', label: 'label' } })
  .scale({
    y: { showLabels: false },
    fill: { values: { total: '#404040', up: '#8CB400', down: '#E0301E' } },
  })
  .theme(themeBusiness())
  .title('**Profit** in k\nPY..AC')
  .labels(' ', ' ')
  .legend(false)
  .size(640, 340)
  .renderTo(el);
```

![Variance waterfall with connectors (geom_step)](gallery/bridge-connectors.svg)

> The waterfall above in the business-chart look, with the thin connectors that carry each bar's end over to the next. They are a line drawn as steps (`geom_step()`, in ggpbi the line option `step: 'hv'`) through the bar ends, drawn before the bars: it runs across from one bar's end to the middle of the next bar and then up or down — inside that bar, which hides it. Every change is labelled with its sign above its bar (`label` and `top` are fields of the data — in R `sprintf("%+d", delta)` and `pmax(start, end)`). In R, `aes(group = 1)` keeps one step line across the coloured bars. In Power BI: step in X; top, start and end in Y (in that order); kind in Fill, label in Label. Layer 1 Line with Y field 3 and Line & Arrow → **Steps** *Across, then up/down*; Layer 2 Crossbar, Size 0; Layer 3 Text with Y field 1; Theme → Preset *Business charts*. `bridge` is invented data.

## Same scale across charts: the big unit (geom_blank)

**ggplot2**

```r
ggplot(units, aes(reorder(month, monthNo), north)) +
  geom_col() +
  geom_blank(aes(y = scaleMax)) +
  labs(x = NULL, y = "North (k)")
```

**ggpbi**

```js
ggpbi()
  .data(units)
  .aes({ x: 'month', y: 'north' })
  .geom('col')
  .layer({ geom: { type: 'blank' }, aes: { y: 'scaleMax' } })
  .theme(themeMinimal())
  .labels(' ', 'North (k)')
  .size(640, 300)
  .renderTo(el);
```

![Same scale across charts: the big unit (geom_blank)](gallery/same-scale-north.svg)

> Two charts of the same unit must share one scale (IBCS: identical scale for the same unit). `geom_blank()` draws nothing, but its y trains the scale — the layer behind ggplot2's `expand_limits()`. Both this chart and the next one carry a blank layer at `scaleMax`, the largest month of either unit, so both value axes end at the same number. In Power BI: month in X, the unit's measure and a "scale max" measure in Y (here `Scale max = MAXX(ALLSELECTED(units), MAX(units[north], units[south]))`), layer 2 type Blank (scale only) on Y field 2. The fixed alternative is Y Axis → Max. `units` is invented data.

## Same scale across charts: the small unit (geom_blank)

**ggplot2**

```r
ggplot(units, aes(reorder(month, monthNo), south)) +
  geom_col() +
  geom_blank(aes(y = scaleMax)) +
  labs(x = NULL, y = "South (k)")
```

**ggpbi**

```js
ggpbi()
  .data(units)
  .aes({ x: 'month', y: 'south' })
  .geom('col')
  .layer({ geom: { type: 'blank' }, aes: { y: 'scaleMax' } })
  .theme(themeMinimal())
  .labels(' ', 'South (k)')
  .size(640, 300)
  .renderTo(el);
```

![Same scale across charts: the small unit (geom_blank)](gallery/same-scale-south.svg)

> The same chart for the small unit. On its own scale its bars would be as tall as the big unit's; on the shared scale they are a quarter as tall, as they should be. Equal pixels per unit also need equally tall charts.

## Horizontal bar chart (coord_flip)

**ggplot2**

```r
mtcars |>
  slice_max(hp, n = 10) |>
  ggplot(aes(hp, reorder(rownames, hp))) +
  geom_col()
```

**ggpbi**

```js
const top = [...mtcars].sort((a, b) => a.hp - b.hp).slice(-10);
ggpbi()
  .data(top)
  .aes({ x: 'hp', y: 'name' })
  .geom('col', { orientation: 'y' })
  .size(640, 400)
  .renderTo(el);
```

![Horizontal bar chart (coord_flip)](gallery/col-horizontal.svg)

> ggpbi has no `coord_flip()` — horizontal bars use `orientation: 'y'` instead, like modern ggplot2.

## Actual in front of previous year (width + position_nudge)

**ggplot2**

```r
ggplot(sales, aes(reorder(month, monthNo))) +
  geom_col(aes(y = py), width = 0.55, fill = "#A6A6A6",
           position = position_nudge(x = -0.08)) +
  geom_col(aes(y = ac), width = 0.55, fill = "#404040",
           position = position_nudge(x = 0.08)) +
  labs(x = NULL, y = "Sales (k)")
```

**ggpbi**

```js
ggpbi()
  .data(sales)
  .aes({ x: 'month', y: 'ac' })
  .layer({ geom: { type: 'bar', width: 0.55, position: 'nudge', nudgeX: -0.08, color: '#A6A6A6', alpha: 1 }, aes: { y: 'py' } })
  .layer({ geom: { type: 'bar', width: 0.55, position: 'nudge', nudgeX: 0.08, color: '#404040', alpha: 1 }, aes: { y: 'ac' } })
  .theme(themeMinimal())
  .labels(' ', 'Sales (k)')
  .size(640, 360)
  .renderTo(el);
```

![Actual in front of previous year (width + position_nudge)](gallery/bars-nudge.svg)

> The business-chart pair of columns per month, from two general pieces: a narrower `width` and `position_nudge()`. Each layer moves half the offset to its side, the later layer draws on top. A nudge on a category axis counts in category distances — `0.08` is 8 % of the step from one month to the next — on a time axis in days. In Power BI: previous year and actual as two measures in Y, two Bar layers, each with Width 0.55, Position Nudge and Nudge X −0.08 / 0.08. `sales` is invented data.

## Stacked columns with labels at the data

**ggplot2**

```r
revenueMix |>
  mutate(period = factor(period, levels = unique(period)),
         series = factor(series, levels = rev(unique(series)))) |>
  ggplot(aes(period, value, fill = series)) +
  geom_col(width = 0.6) +
  geom_text(aes(label = value), position = position_stack(vjust = 0.5),
            colour = "white") +
  geom_text(data = ~ subset(.x, series == "Licences"), aes(y = total, label = total),
            vjust = 0, position = position_nudge(y = 2), colour = "#333333") +
  geom_text(data = ~ subset(.x, period == "FY26"), aes(label = series),
            position = ggpp::position_stacknudge(vjust = 0.5, x = 0.35),
            hjust = 0, colour = "#333333") +
  scale_fill_manual(values = c(Hardware = "#404040", Services = "#666666", Licences = "#8C8C8C")) +
  scale_x_discrete(expand = expansion(add = c(0.6, 1.4))) +
  labs(x = NULL, y = NULL, title = "**Revenue** in k<br>FY22..FY26 AC") +
  theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.line.x = element_line(colour = "black"), axis.text.y = element_blank(),
        axis.text = element_text(size = 11, colour = "grey20"),
        plot.title = ggtext::element_markdown(size = 11), plot.title.position = "plot",
        legend.position = "none")
```

**ggpbi**

```js
ggpbi()
  .data(revenueMix)
  .aes({ x: 'period', y: 'value', fill: 'series' })
  .geom('col', { width: 0.6, alpha: 1 })
  .layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5, color: '#FFFFFF' },
    aes: { label: 'value' } })
  .layer({ geom: { type: 'text', vjust: 0, position: 'nudge', nudgeY: 2, color: '#333333',
    filter: (d) => d.series === 'Licences' }, aes: { y: 'total', label: 'total' } })
  .layer({ geom: { type: 'text', position: 'stack', stackVjust: 0.5, hjust: 0, nudgeX: 0.35,
    color: '#333333', filter: (d) => d.period === 'FY26' }, aes: { label: 'series' } })
  .scale({
    y: { showLabels: false },
    fill: { values: { Hardware: '#404040', Services: '#666666', Licences: '#8C8C8C' } },
  })
  .theme(themeBusiness())
  .title('**Revenue** in k\nFY22..FY26 AC')
  .legend(false)
  .labels(' ', ' ')
  .size(560, 370)
  .renderTo(el);
```

![Stacked columns with labels at the data](gallery/stacked-labels.svg)

> IBCS puts labels at the data, not in a legend box (SI 3.1, UN 2.3): the value in each segment, the total above each column, the series names beside the last column. Three text layers over one stacked column layer. `position_stack(vjust = 0.5)` stacks the labels exactly like the bars and puts each in the middle of its segment — in ggpbi `position: 'stack'` with `stackVjust: 0.5`, a parameter of the position, apart from the text's own `vjust`. The totals stand at a pre-summed `total` field on one row per year, lifted by `position_nudge(y = 2)` (ggpbi has no per-layer `stat_summary()` yet). The series names are the last year's rows, stacked the same way, left-aligned and moved right of the column after stacking: ggplot2 has no position that stacks and then nudges, the ggpp package's `position_stacknudge(vjust = 0.5, x = 0.35)` does — in ggpbi `nudgeX` on the stacked text layer. ggpbi widens the category axis so the names stay in the panel (the R code spells that out with `expand`). The greys (IBCS UN 3.2: the bottom segment dark, the upper ones lighter) come from `scale_fill_manual()` and are dark enough for white values. In ggplot2 the first factor level stacks on top, hence `levels = rev(…)`; ggpbi stacks in data order, the first series at the bottom. The title is the business-chart title (`.title()`, `labs(title =)` with ggtext markdown): the measure in bold, unit and scenario in regular type. In Power BI: period in X, series in Fill and in Label, three measures in Y — the value, `Stats[Mix total]` (the year's total on its top row, blank elsewhere) and `Stats[Mix last]` (the value in the last year, blank elsewhere); Layer 1 Bar (Width 0.6); Layer 2 Text with Y field 1 (Position Stacked, Place in segment 0.5, Label template `{y}`, colour white); Layer 3 Text with Y field 2 (Vertical justification Bottom, Position Nudge, Nudge Y 2, Label template `{y}`); Layer 4 Text with Y field 3 (Position Stacked, Place in segment 0.5, Nudge X 0.35, Horizontal justification Left; the pane offers layers 1 to 3, so set `layer4` with `enabled: true` in the report file, see the [ggpbir reference](ggpbir-reference.md), and its card appears) — a row whose measure is blank draws no label but still stacks; Fill scale values `Hardware = #404040, Services = #666666, Licences = #8C8C8C`; legend off; Y axis labels off; Theme preset Business charts; Theme → Title `**Revenue** in k`, Enter, `FY22..FY26 AC`. `revenueMix` is invented data.

## Text table (cross of two discrete scales)

**ggplot2**

```r
regions |>
  mutate(region = factor(region, levels = unique(region)),
         figure = factor(figure, levels = unique(figure))) |>
  ggplot(aes(figure, region, colour = sign)) +
  geom_text(data = ~ subset(.x, figure != "ΔPL"),
            aes(label = scales::label_comma()(value)),
            hjust = 1, position = position_nudge(x = 0.2)) +
  geom_text(data = ~ subset(.x, figure == "ΔPL"),
            aes(label = scales::label_number(style_positive = "plus",
                                             style_negative = "minus",
                                             big.mark = ",")(value)),
            hjust = 1, position = position_nudge(x = 0.2)) +
  scale_x_discrete(position = "top") +
  scale_y_discrete(limits = rev) +
  scale_colour_manual(values = c(pos = "#8CB400", neg = "#E0301E", none = "#333333")) +
  labs(x = NULL, y = NULL) +
  theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        legend.position = "none")
```

**ggpbi**

```js
ggpbi()
  .data(regions)
  .aes({ x: 'figure', y: 'region', label: 'value', color: 'sign' })
  .layer({ geom: { type: 'text', hjust: 1, position: 'nudge', nudgeX: 0.2,
    labelTemplate: '{label:,.0f}', filter: (d) => d.figure !== 'ΔPL' } })
  .layer({ geom: { type: 'text', hjust: 1, position: 'nudge', nudgeX: 0.2,
    labelTemplate: '{label:+,.0f}', filter: (d) => d.figure === 'ΔPL' } })
  .scale({
    x: { position: 'top' },
    y: { reverse: true },
    color: { values: { pos: '#8CB400', neg: '#E0301E', none: '#333333' } },
  })
  .theme({ ...themeMinimal(), gridX: false, gridY: false, gridMinor: false, ticks: false })
  .legend(false)
  .labels(' ', ' ')
  .size(420, 220)
  .renderTo(el);
```

![Text table (cross of two discrete scales)](gallery/text-table.svg)

> A table is a graph: the cross of two discrete scales (Wilkinson), figures on x, regions on y, one text mark per cell. Four general pieces make it read like a table: `hjust = 1` with `position_nudge(x = 0.2)` right-aligns the numbers of a column; `scale_x_discrete(position = "top")` puts the headers on top; `scale_y_discrete(limits = rev)` lists the regions top to bottom in data order (a discrete y starts at the bottom); a `sign` field in colour with `scale_colour_manual()` paints the variance. `{label:+,.0f}` writes `+13` and `−7` (with the typographic minus), R `label_number(style_positive = "plus", style_negative = "minus")`. One template per layer, so the variance column is a second layer. In Power BI: figure in X, region in Y, sign in Color, a text measure in Label that formats each column (one Label field per visual, see `Stats[Table label]` in the demo report); layer Horizontal justification Right, Position Nudge, Nudge X 0.2; X Axis → Position Top; Y Axis → Reverse order; Color scale → Values `pos = #8CB400, neg = #E0301E, none = #333333`; legend off; both axis titles a single space; Theme preset Minimal with grid and ticks off. `regions` is invented data.

## Table with a bar column (facets as columns)

**ggplot2**

```r
regionTable |>
  mutate(region = factor(region, levels = unique(region)),
         column = factor(column, levels = unique(column))) |>
  ggplot(aes(y = region, colour = sign, fill = sign)) +
  geom_text(data = ~ subset(.x, column %in% c("AC", "PL")),
            aes(x = x, label = scales::label_comma()(value)), hjust = 1) +
  geom_text(data = ~ subset(.x, column == "ΔPL"),
            aes(x = x, label = scales::label_number(style_positive = "plus",
                                                    style_negative = "minus",
                                                    big.mark = ",")(value)),
            hjust = 1) +
  geom_col(data = ~ subset(.x, column == "ΔPL bar"),
           aes(x = bar), orientation = "y", width = 0.6) +
  geom_vline(data = ~ subset(.x, column == "ΔPL bar"), aes(xintercept = zero)) +
  expand_limits(x = 0) +
  facet_grid(cols = vars(column), scales = "free_x") +
  ggh4x::force_panelsizes(cols = c(1, 1, 1, 3)) +
  scale_y_discrete(limits = rev) +
  scale_colour_manual(values = c(pos = "#8CB400", neg = "#E0301E", none = "#333333")) +
  scale_fill_manual(values = c(pos = "#8CB400", neg = "#E0301E", none = "#333333")) +
  labs(x = NULL, y = NULL) +
  theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.text.x = element_blank(), legend.position = "none")
```

**ggpbi**

```js
ggpbi()
  .data(regionTable)
  .aes({ y: 'region', color: 'sign', fill: 'sign' })
  .layer({ geom: { type: 'text', hjust: 1, labelTemplate: '{label:,.0f}',
    filter: (d) => d.column === 'AC' || d.column === 'PL' }, aes: { x: 'x', label: 'value' } })
  .layer({ geom: { type: 'text', hjust: 1, labelTemplate: '{label:+,.0f}',
    filter: (d) => d.column === 'ΔPL' }, aes: { x: 'x', label: 'value' } })
  .layer({ geom: { type: 'col', orientation: 'y', width: 0.6 }, aes: { x: 'bar' } })
  .layer({ geom: { type: 'vline', filter: (d) => d.column === 'ΔPL bar' }, aes: { xintercept: 'zero' } })
  .layer({ geom: { type: 'blank' }, aes: { x: 'zero' } })
  .facet({ col: 'column', freeX: true, widths: [1, 1, 1, 3] })
  .scale({
    x: { showLabels: false },
    y: { reverse: true },
    color: { values: { pos: '#8CB400', neg: '#E0301E', none: '#333333' } },
    fill: { values: { pos: '#8CB400', neg: '#E0301E', none: '#333333' } },
  })
  .theme({ ...themeMinimal(), gridX: false, gridY: false, gridMinor: false, ticks: false })
  .legend(false)
  .labels(' ', ' ')
  .size(560, 220)
  .renderTo(el);
```

![Table with a bar column (facets as columns)](gallery/table-bars.svg)

> A table with an embedded chart (IBCS CO 4.4): several frames that share the row dimension (Wilkinson, Polaris). Inside one plot that is one facet per table column — `facet_grid(cols = vars(column), scales = "free_x")` — with the strips as column headers. The long table `regionTable` holds a row per region and column: text rows sit at `x = 1` with their number, bar rows carry the variance in `bar`. Each layer maps its own x and draws only the rows where it has one, so every panel trains its free x scale on its own layers. `expand_limits(x = 0)` (a blank layer on the `zero` field) gives the text panels the range 0 … 1, and `hjust = 1` at `x = 1` ends the numbers at the right of their column; alone, a single x value would sit in the middle. `ggh4x::force_panelsizes(cols = c(1, 1, 1, 3))` makes the bar column wide. The zero line of the bar column (IBCS) is `geom_vline(aes(xintercept = zero))` on the bar rows only: a reference line from the data is a layer like any other, so the facets split it and it appears only in the panel that has its rows (in ggpbi `aes: { xintercept: 'zero' }` with the same row filter). The variance colours (IBCS UN 4.1) come from one `sign` field in colour (text) and fill (bars); no x labels, ticks or grid — the bar length is the value, the numbers stand next to it. In Power BI: region in Y, column in Facet, sign in Color and Fill, four X measures (`Table x`, `Table bar`, `Table zero`, and `Table zero line` — 0 in the bar column, blank elsewhere) and a text measure in Label; Layer 1 Text (Horizontal justification Right), Layer 2 Bar with X field 2, Orientation Horizontal, Width 0.6, Layer 3 Blank with X field 3, Layer 4 Vertical line with X field 4 (the pane offers layers 1 to 3: set `layer4` with `enabled: true` in the report file, see the [ggpbir reference](ggpbir-reference.md), and its card appears); Facets Columns 4, Free X scale, Column widths `1,1,1,3`; X Axis → Show labels off, Y Axis → Reverse order, both axis titles a single space; Color and Fill scale Values `pos = #8CB400, neg = #E0301E, none = #333333`; legend off; Theme preset Minimal with grid and ticks off. Right-aligned numbers at the top of the range need no room on their right, so they end where ggplot2 ends them, 5 % short of the column edge. `regionTable` is invented data (the `regions` figures, reshaped).

## Histogram

**ggplot2**

```r
ggplot(economics, aes(psavert)) +
  geom_histogram(binwidth = 1)
```

**ggpbi**

```js
ggpbi()
  .data(economics)
  .aes({ x: 'psavert' })
  .geom('histogram', { binwidth: 1 })
  .size(640, 400)
  .renderTo(el);
```

![Histogram](gallery/histogram.svg)

## Density curves

**ggplot2**

```r
ggplot(iris, aes(Sepal.Length, fill = Species)) +
  geom_density(alpha = 0.3)
```

**ggpbi**

```js
ggpbi()
  .data(iris)
  .aes({ x: 'Sepal.Length', color: 'Species' })
  .geom('density', { fill: true })
  .size(640, 400)
  .renderTo(el);
```

![Density curves](gallery/density.svg)

> Bandwidth follows Silverman’s rule like R — tune it with `adjust` (2 = smoother, 0.5 = wigglier) or a fixed `bw`.

## Notched boxplot

**ggplot2**

```r
ggplot(ToothGrowth, aes(factor(dose), len)) +
  geom_boxplot(notch = TRUE)
```

**ggpbi**

```js
ggpbi()
  .data(toothGrowth)
  .aes({ x: 'dose', y: 'len' })
  .geom('boxplot', { boxNotch: true })
  .scale({ x: 'category' })
  .size(640, 400)
  .renderTo(el);
```

![Notched boxplot](gallery/boxplot-notch.svg)

## Violin plot with jittered points

**ggplot2**

```r
ggplot(ToothGrowth, aes(factor(dose), len)) +
  geom_violin() +
  geom_jitter(width = 0.1, alpha = 0.5)
```

**ggpbi**

```js
ggpbi()
  .data(toothGrowth)
  .aes({ x: 'dose', y: 'len' })
  .geom('violin')
  .geom('point', { position: 'jitter', jitterWidth: 0.15, alpha: 0.5 })
  .scale({ x: 'category' })
  .size(640, 400)
  .renderTo(el);
```

![Violin plot with jittered points](gallery/violin.svg)

> Same Gaussian KDE as `density` under the hood; `violinScale` switches between ggplot2’s area/count/width scaling.

## Jittered points

**ggplot2**

```r
ggplot(ToothGrowth, aes(factor(dose), len)) +
  geom_jitter(width = 0.2, alpha = 0.7)
```

**ggpbi**

```js
ggpbi()
  .data(toothGrowth)
  .aes({ x: 'dose', y: 'len' })
  .geom('point', { position: 'jitter', jitterWidth: 0.3, alpha: 0.7 })
  .scale({ x: 'category' })
  .size(640, 400)
  .renderTo(el);
```

![Jittered points](gallery/jitter.svg)

> Jitter offsets are seeded, so re-rendering produces identical output.

## Stacked area chart

**ggplot2**

```r
economics_long <- economics |>
  pivot_longer(c(psavert, uempmed))
ggplot(economics_long, aes(date, value, fill = name)) +
  geom_area()
```

**ggpbi**

```js
const long = economics.flatMap((d) => [
  { date: d.date, series: 'psavert', value: d.psavert },
  { date: d.date, series: 'uempmed', value: d.uempmed },
]);
ggpbi()
  .data(long)
  .aes({ x: 'date', y: 'value', color: 'series' })
  .geom('area', { position: 'stack', alpha: 0.8 })
  .size(640, 400)
  .renderTo(el);
```

![Stacked area chart](gallery/area-stacked.svg)

## Faceting (small multiples)

**ggplot2**

```r
ggplot(mtcars, aes(wt, mpg)) +
  geom_point() +
  facet_grid(. ~ cyl)
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg' })
  .geom('point')
  .facet({ col: 'cyl' })
  .size(640, 400)
  .renderTo(el);
```

![Faceting (small multiples)](gallery/facet-grid.svg)

## Wrapped facets (facet_wrap)

**ggplot2**

```r
economics |>
  mutate(decade = paste0(10 * (year(date) %/% 10), "s")) |>
  ggplot(aes(date, unemploy)) +
  geom_line() +
  facet_wrap(~ decade, scales = "free_x")
```

**ggpbi**

```js
const byDecade = economics.map((d) => ({
  ...d, decade: 10 * Math.floor(d.date.getFullYear() / 10) + 's',
}));
ggpbi()
  .data(byDecade)
  .aes({ x: 'date', y: 'unemploy' })
  .geom('line')
  .facet({ wrap: 'decade', freeX: true })
  .size(640, 440)
  .renderTo(el);
```

![Wrapped facets (facet_wrap)](gallery/facet-wrap.svg)

> Six decades wrap into a 3×2 grid (`ceil(sqrt(n))` columns by default); `ncol`/`nrow` fix the shape.

## Line over bars (facet row heights)

**ggplot2**

```r
econ <- economics |>
  filter(year(date) >= 2010) |>
  mutate(change = unemploy - lag(unemploy))
ggplot(econ, aes(date)) +
  geom_line(aes(y = unemploy), data = mutate(econ, panel = "Level")) +
  geom_col(aes(y = change), data = mutate(econ, panel = "Monthly change")) +
  facet_wrap(~ panel, ncol = 1, scales = "free_y") +
  ggh4x::force_panelsizes(rows = c(3, 1))
```

**ggpbi**

```js
const recent = economics.filter((d) => d.date.getFullYear() >= 2010);
const rows = recent.flatMap((d, i) => [
  { date: d.date, panel: 'Level', unemploy: d.unemploy, change: null },
  { date: d.date, panel: 'Monthly change', unemploy: null,
    change: i > 0 ? d.unemploy - recent[i - 1].unemploy : null },
]);
ggpbi()
  .data(rows)
  .aes({ x: 'date', y: 'unemploy' })
  .layer({ geom: { type: 'line' }, aes: { y: 'unemploy' } })
  .layer({ geom: { type: 'bar' }, aes: { y: 'change' } })
  .facet({ wrap: 'panel', ncol: 1, freeY: true, heights: [3, 1] })
  .size(640, 440)
  .renderTo(el);
```

![Line over bars (facet row heights)](gallery/facet-heights.svg)

> Each layer draws the rows where its own value is present, so the line and the bars land in their own panels; `heights` makes the bar panel flat. One shared x axis under the bottom panel, as in ggplot2.

## The Power BI look

**ggplot2**

```r
ggplot(economics, aes(date, unemploy * 1000)) +
  geom_area(fill = "#416B84", alpha = 0.15, colour = "#416B84", linewidth = 0.7) +
  scale_x_date(date_breaks = "10 years", date_labels = "%Y") +
  scale_y_continuous(position = "right",
                     labels = scales::label_number(scale = 1e-6, suffix = "M")) +
  theme_minimal(base_family = "Segoe UI") +
  theme(panel.grid.major.x = element_blank(), panel.grid.minor = element_blank(),
        axis.ticks = element_blank()) +
  labs(x = NULL, y = NULL)
```

**ggpbi**

```js
ggpbi()
  .data(economics.map((d) => ({ ...d, persons: d.unemploy * 1000 })))
  .aes({ x: 'date', y: 'persons' })
  .geom('area', { color: '#416B84', alpha: 0.15, size: 2 })
  .scale({
    x: { dateLabels: 'year', dateBreaks: '10 years', labelColor: '#8A8886' },
    y: { position: 'right', labelUnit: 'millions', labelColor: '#8A8886' },
  })
  .theme({ ...themeMinimal(), gridColor: '#E1DFDD', gridX: false, gridMinor: false, ticks: false })
  .labels(' ', ' ')
  .size(640, 340)
  .renderTo(el);
```

![The Power BI look](gallery/power-bi-look.svg)

> Right-hand axis in fixed display units (`0M`, `4M`, `8M`, `12M`), a light horizontal grid, no ticks, no titles, the report font — a native Power BI line chart, built from ggplot2 vocabulary.

## The same columns in the default theme

**ggplot2**

```r
ggplot(sales, aes(reorder(month, monthNo), ac)) +
  geom_col() +
  labs(x = NULL, y = "Sales (k)")
```

**ggpbi**

```js
ggpbi()
  .data(sales)
  .aes({ x: 'month', y: 'ac' })
  .geom('col')
  .labels(' ', 'Sales (k)')
  .size(640, 340)
  .renderTo(el);
```

![The same columns in the default theme](gallery/business-before.svg)

> The starting point for the next sample: grey panel, grid, a value axis to read the columns from. `sales` is invented data.

## Business-chart theme (theme_business)

**ggplot2**

```r
ggplot(sales, aes(reorder(month, monthNo), ac, label = ac)) +
  geom_col(fill = "#404040", width = 0.6) +
  geom_text(vjust = -0.5) +
  labs(x = NULL, y = NULL, title = "**Sales** in k<br>Jan..Dec AC") +
  theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.line.x = element_line(colour = "black"), axis.text.y = element_blank(),
        axis.text = element_text(size = 11, colour = "grey20"),
        plot.title = ggtext::element_markdown(size = 11), plot.title.position = "plot")
```

**ggpbi**

```js
ggpbi()
  .data(sales)
  .aes({ x: 'month', y: 'ac', label: 'ac' })
  .geom('col', { color: '#404040', alpha: 1, width: 0.6 })
  .geom('text', { dy: '-0.5em' })
  .scale({ y: { showLabels: false } })
  .theme(themeBusiness())
  .title('**Sales** in k\nJan..Dec AC')
  .labels(' ', ' ')
  .size(640, 340)
  .renderTo(el);
```

![Business-chart theme (theme_business)](gallery/theme-business.svg)

> The Business-chart look from ordinary theme elements: white panel, no grid, no ticks, black ink and a solid category axis line (`axis.line.x`). Values are labelled at the bars, so the y axis drops its labels (`axis.text.y = element_blank()`, a scale setting in ggpbi). Month names and title are as large and as dark as the value labels (`axis.text`, `plot.title` — in R the size `geom_text()` draws by default), and the title starts at the plot's left edge (`plot.title.position = "plot"`). The title is the business-chart title: the measure in bold, the unit and the scenario in regular type, one line each — `**Sales** in k`, a line break, `Jan..Dec AC`; in R the markdown needs ggtext's `element_markdown()` and writes the break as `<br>`. ggplot2 has no `theme_business()`; the R code spells it out. In Power BI: Theme → Preset *Business charts*, or the style preset of the same name; the title goes into Theme → **Title** (Enter for a new line). `sales` is invented data.

## Actual, plan and forecast (scale_pattern_manual)

**ggplot2**

```r
library(ggpattern)
ggplot(sales_scenarios, aes(reorder(month, monthNo), fill = scenario, pattern = scenario)) +
  geom_col_pattern(aes(y = pl), width = 0.55, colour = "#333333",
                   position = position_nudge(x = -0.08)) +
  geom_col_pattern(aes(y = acfc), width = 0.55, colour = "#333333",
                   position = position_nudge(x = 0.08),
                   pattern_angle = 45, pattern_colour = "black", pattern_fill = "black") +
  scale_fill_manual(values = c(AC = "#404040", PL = "white", FC = "white")) +
  scale_pattern_manual(values = c(AC = "none", PL = "none", FC = "stripe")) +
  theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.line.x = element_line(colour = "black")) +
  labs(x = NULL, y = NULL)
```

**ggpbi**

```js
ggpbi()
  .data(salesScenarios)
  .aes({ x: 'month', y: 'acfc', fill: 'scenario', pattern: 'scenario' })
  .layer({ geom: { type: 'col', width: 0.55, position: 'nudge', nudgeX: -0.08, strokeWidth: 1, alpha: 1 }, aes: { y: 'pl' } })
  .layer({ geom: { type: 'col', width: 0.55, position: 'nudge', nudgeX: 0.08, strokeWidth: 1, alpha: 1 }, aes: { y: 'acfc' } })
  .scale({
    fill: { values: { AC: '#404040', PL: '#FFFFFF', FC: '#FFFFFF' } },
    pattern: { values: { FC: 'stripe' } },
  })
  .theme(themeBusiness())
  .labels(' ', ' ')
  .size(640, 340)
  .renderTo(el);
```

![Actual, plan and forecast (scale_pattern_manual)](gallery/scenario-pattern.svg)

> Business-chart notation (IBCS) from general pieces: actual solid, plan outlined, forecast hatched. The scenario column drives both `fill` (a manual scale: dark grey for AC, white for PL and FC) and `pattern` (a manual pattern scale: stripes for FC; levels without a value stay plain); a 1 px outline on both layers draws the white bars. One field in Fill and Pattern gives one legend whose keys show the pattern. Plan sits behind, nudged left (`width` + `position_nudge()`); each layer draws the rows where its own value is present. In Power BI: month in X, `pl` and `acfc` (Sum) in Y, scenario in Fill **and** Pattern, two Bar layers with Width 0.55, Position Nudge −0.08 / 0.08 and Stroke width 1; Fill scale → Values `AC = #404040, PL = #FFFFFF, FC = #FFFFFF`, Pattern scale → Values `FC = stripe`; Theme preset *Business charts*. In R the stripes come from ggpattern, whose `pattern_spacing` counts in fractions of the panel, not px. `salesScenarios` is invented data.

## Year separator and two-line months

**ggplot2**

```r
ggplot(rolling, aes(reorder(month, monthNo), ac, label = ac)) +
  geom_col(fill = "#404040", width = 0.6) +
  geom_text(vjust = -0.5) +
  geom_vline(xintercept = 6.5, colour = "grey20") +
  labs(x = NULL, y = NULL, title = "**Orders** in k<br>Jul 2025..Jun 2026 AC") +
  theme_minimal() +
  theme(panel.grid = element_blank(), axis.ticks = element_blank(),
        axis.line.x = element_line(colour = "black"), axis.text.y = element_blank(),
        axis.text = element_text(size = 11, colour = "grey20"),
        plot.title = ggtext::element_markdown(size = 11), plot.title.position = "plot")
```

**ggpbi**

```js
ggpbi()
  .data(rolling)
  .aes({ x: 'month', y: 'ac', label: 'ac' })
  .geom('col', { color: '#404040', alpha: 1, width: 0.6 })
  .geom('text', { dy: '-0.5em' })
  .geom('vline', { xintercept: 6.5, color: '#333333' })
  .scale({ y: { showLabels: false } })
  .theme(themeBusiness())
  .title('**Orders** in k\nJul 2025..Jun 2026 AC')
  .labels(' ', ' ')
  .size(640, 340)
  .renderTo(el);
```

![Year separator and two-line months](gallery/year-separator.svg)

> Where a new year starts, IBCS draws a thin line between the months and writes the year under January. Both are plain ggplot2: on a category axis a number counts levels, so `xintercept = 6.5` falls between the sixth month (Dec) and the seventh (Jan); and a level written with a line break, `"Jan\n2026"`, draws over two lines — the axis makes room for the second. In Power BI: month in X (sorted by monthNo), the measure in Y and Label, Theme → Preset *Business charts*; Reference Lines → **Vertical line(s) at** `6.5`, Line type *Solid*, a dark colour. The two-line month is a column with a line break, e.g. `FORMAT([Date], "MMM") & IF(MONTH([Date]) = 1, UNICHAR(10) & YEAR([Date]))`. `rolling` is invented data.

## Text labels

**ggplot2**

```r
mtcars |>
  filter(hp > 200) |>
  ggplot(aes(wt, mpg, label = rownames)) +
  geom_point() +
  geom_text(hjust = "inward", vjust = "inward", check_overlap = TRUE)
```

**ggpbi**

```js
const strong = mtcars.filter((d) => d.hp > 200);
ggpbi()
  .data(strong)
  .aes({ x: 'wt', y: 'mpg', label: 'name' })
  .geom('point')
  .geom('text', { hjust: 'inward', vjust: 'inward', checkOverlap: true })
  .size(640, 400)
  .renderTo(el);
```

![Text labels](gallery/text-labels.svg)

> `inward` keeps edge labels inside the panel; `checkOverlap` hides labels that would collide (first in data order wins) — both straight from ggplot2.

## Repelled labels (ggrepel)

**ggplot2**

```r
library(ggrepel)
ggplot(mtcars, aes(wt, mpg, label = rownames(mtcars))) +
  geom_point() +
  geom_text_repel(size = 3)
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg', label: 'name' })
  .geom('point')
  .geom('text', { repel: true, size: 10 })
  .size(640, 480)
  .renderTo(el);
```

![Repelled labels (ggrepel)](gallery/text-repel.svg)

> A deterministic force layout: labels repel each other and every point, a spring pulls them home, and displaced labels get a connector line — like R’s ggrepel.

## Highlighting (gghighlight)

**ggplot2**

```r
library(gghighlight)
ggplot(iris, aes(Sepal.Length, Sepal.Width, colour = Species)) +
  geom_point(size = 2) +
  gghighlight(Species == "virginica")
```

**ggpbi**

```js
ggpbi()
  .data(iris)
  .aes({ x: 'Sepal.Length', y: 'Sepal.Width', color: 'Species' })
  .geom('point', { size: 5 })
  .highlight({ filter: (d) => d.Species === 'virginica' })
  .size(640, 400)
  .renderTo(el);
```

![Highlighting (gghighlight)](gallery/highlight.svg)

> Unhighlighted groups turn grey, drop out of the legend and are drawn underneath — highlighted groups keep exactly their normal colours. In Power BI: the Highlight card with a comma-separated value list.

## Highlight + direct labels (the Valiant)

**ggplot2**

```r
library(gghighlight)
ggplot(mtcars, aes(wt, mpg, label = rownames(mtcars))) +
  geom_point() +
  gghighlight(rownames(mtcars) == "Valiant", label_key = rownames)
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'wt', y: 'mpg', label: 'name' })
  .geom('point', { size: 5 })
  .geom('text', { repel: true })
  .highlight({ filter: (d) => d.name === 'Valiant' })
  .size(640, 400)
  .renderTo(el);
```

![Highlight + direct labels (the Valiant)](gallery/highlight-labels.svg)

> With a highlight active, text layers label ONLY the highlighted rows (gghighlight’s direct labeling) — exempt a layer with `highlight: false` to keep everything. In Power BI: Highlight card + the per-layer “Apply highlight” toggle.

## Dumbbell — min and max per category

**ggplot2**

```r
worst <- mtcars %>% group_by(cyl) %>% slice_min(mpg)
best  <- mtcars %>% group_by(cyl) %>% slice_max(mpg)
ggplot(mtcars, aes(mpg, factor(cyl))) +
  geom_line(colour = "grey75", linewidth = 2) +
  geom_point(data = worst, colour = "#F28E2B", size = 3) +
  geom_point(data = best,  colour = "#4E79A7", size = 3) +
  ggrepel::geom_text_repel(
    data = rbind(worst, best),
    aes(label = paste(rownames(.data), mpg)))
```

**ggpbi**

```js
ggpbi()
  .data(mtcars)
  .aes({ x: 'mpg', y: 'cyl', label: 'name' })
  .geom('line', { color: '#C8D0D9', size: 2 })
  .geom('point', { filter: 'min', color: '#F28E2B', size: 5 })
  .geom('point', { filter: 'max', color: '#4E79A7', size: 5 })
  .geom('text', { filter: 'min', repel: true, color: '#F28E2B', size: 10, labelTemplate: '{label} {x:.1f}' })
  .geom('text', { filter: 'max', repel: true, color: '#4E79A7', size: 10, labelTemplate: '{label} {x:.1f}' })
  .scale({ y: 'category' })
  .labels('Miles per gallon', 'Cylinders')
  .size(640, 400)
  .renderTo(el);
```

![Dumbbell — min and max per category](gallery/dumbbell.svg)

> Per-layer `filter` is ggplot2’s layer-local `data =`: `'min'`/`'max'`/`'extremes'` keep the extreme row(s) per category, a function keeps arbitrary subsets. `labelTemplate` composes “name value” labels; repel layers coordinate across layers, so min and max labels never collide. In Power BI: the per-layer “Filter rows” dropdown and “Label template” input.

## Dumbbell from pre-aggregated data (geom_segment)

**ggplot2**

```r
stats <- mtcars %>% group_by(cyl) %>%
  summarise(lo = min(mpg), hi = max(mpg))
ggplot(stats, aes(x = lo, xend = hi, y = factor(cyl))) +
  geom_segment(colour = "grey75", linewidth = 2) +
  geom_point(aes(x = lo), colour = "#F28E2B", size = 3) +
  geom_point(aes(x = hi), colour = "#4E79A7", size = 3)
```

**ggpbi**

```js
const stats = Object.values(mtcars.reduce((acc, d) => {
  const g = acc[d.cyl] ?? (acc[d.cyl] = { cyl: d.cyl, lo: Infinity, hi: -Infinity });
  g.lo = Math.min(g.lo, d.mpg);
  g.hi = Math.max(g.hi, d.mpg);
  return acc;
}, {}));
ggpbi()
  .data(stats)
  .aes({ x: 'lo', y: 'cyl', xend: 'hi' })
  .geom('segment', { color: '#C8D0D9', size: 2 })
  .geom('point', { size: 5, color: '#F28E2B' })
  .geom('point', { aes: { x: 'hi' }, size: 5, color: '#4E79A7' })
  .scale({ y: 'category' })
  .labels('Miles per gallon', 'Cylinders')
  .size(640, 400)
  .renderTo(el);
```

![Dumbbell from pre-aggregated data (geom_segment)](gallery/segment-dumbbell.svg)

> The model-first dumbbell: the min/max columns already exist in the data (in Power BI: DAX measures), `segment` just connects x → xend. Compare the [filter-based dumbbell](#dumbbell--min-and-max-per-category), which computes the extremes in the visual. In Power BI: drag two measures into X (x1 = start, x2 = end) and set a layer to **Segment**.

## Point range (mean ± sd)

**ggplot2**

```r
ggplot(mtcars, aes(factor(cyl), mpg)) +
  stat_summary(fun = mean,
               fun.min = \(x) mean(x) - sd(x),
               fun.max = \(x) mean(x) + sd(x),
               geom = "pointrange")
```

**ggpbi**

```js
const stats = Object.values(mtcars.reduce((acc, d) => {
  const g = acc[d.cyl] ?? (acc[d.cyl] = { cyl: d.cyl, vals: [] });
  g.vals.push(d.mpg);
  return acc;
}, {})).map(g => {
  const mean = g.vals.reduce((a, b) => a + b, 0) / g.vals.length;
  const sd = Math.sqrt(g.vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (g.vals.length - 1));
  return { cyl: g.cyl, mean, lo: mean - sd, hi: mean + sd };
});
ggpbi()
  .data(stats)
  .aes({ x: 'cyl', y: 'mean', ymin: 'lo', ymax: 'hi' })
  .geom('pointrange', { size: 1.5 })
  .scale({ x: 'category' })
  .labels('Cylinders', 'Miles per gallon (mean ± sd)')
  .size(640, 400)
  .renderTo(el);
```

![Point range (mean ± sd)](gallery/pointrange.svg)

> Vertical when `ymin`/`ymax` are mapped, horizontal with `xmin`/`xmax`. `size` sets the line width; the dot is `size * fatten` (default 4), like ggplot2. In Power BI: three measures in Y (y1 = centre, y2 = min, y3 = max) — or in X for the horizontal version — and layer type **Point range**.

## Six layers (mean, ± sd, best and worst)

**ggplot2**

```r
stats <- mtcars |>
  group_by(cyl = factor(cyl)) |>
  summarise(mean = mean(mpg), lo = mean - sd(mpg), hi = mean + sd(mpg),
            min = min(mpg), max = max(mpg))
ggplot(stats, aes(cyl, group = 1)) +
  geom_col(aes(y = mean), fill = "#C8C6C4") +
  geom_line(aes(y = lo), linetype = "dashed", colour = "#8A8886") +
  geom_line(aes(y = hi), linetype = "dashed", colour = "#8A8886") +
  geom_point(aes(y = min), colour = "#416B84", size = 3) +
  geom_point(aes(y = max), colour = "#416B84", size = 3) +
  geom_line(aes(y = mean), colour = "#416B84")
```

**ggpbi**

```js
const stats = Object.values(mtcars.reduce((acc, d) => {
  const g = acc[d.cyl] ?? (acc[d.cyl] = { cyl: d.cyl, vals: [] });
  g.vals.push(d.mpg);
  return acc;
}, {})).map(g => {
  const mean = g.vals.reduce((a, b) => a + b, 0) / g.vals.length;
  const sd = Math.sqrt(g.vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (g.vals.length - 1));
  return { cyl: g.cyl, mean, lo: mean - sd, hi: mean + sd,
           min: Math.min(...g.vals), max: Math.max(...g.vals) };
});
ggpbi()
  .data(stats)
  .aes({ x: 'cyl', y: 'mean' })
  .layer({ geom: { type: 'bar', color: '#C8C6C4' }, aes: { y: 'mean' } })
  .layer({ geom: { type: 'line', linetype: 'dashed', color: '#8A8886' }, aes: { y: 'lo' } })
  .layer({ geom: { type: 'line', linetype: 'dashed', color: '#8A8886' }, aes: { y: 'hi' } })
  .layer({ geom: { type: 'point', size: 5, color: '#416B84' }, aes: { y: 'min' } })
  .layer({ geom: { type: 'point', size: 5, color: '#416B84' }, aes: { y: 'max' } })
  .layer({ geom: { type: 'line', size: 2, color: '#416B84' }, aes: { y: 'mean' } })
  .scale({ x: 'category' })
  .labels('Cylinders', 'Miles per gallon')
  .size(640, 400)
  .renderTo(el);
```

![Six layers (mean, ± sd, best and worst)](gallery/six-layers.svg)

> Six layers in one visual. In Power BI: five measures in Y, and one layer per mark. The Format Pane offers the cards of layers 1 to 3; set `layer4` to `layer6` with `enabled: true` in the report file (see the [ggpbir reference](ggpbir-reference.md)) or add the fourth `.geom(…)` in the code editor, and their cards appear too.

## Dark theme

**ggplot2**

```r
ggplot(iris, aes(Sepal.Length, Sepal.Width, colour = Species)) +
  geom_point(size = 2) +
  theme_dark()
```

**ggpbi**

```js
ggpbi()
  .data(iris)
  .aes({ x: 'Sepal.Length', y: 'Sepal.Width', color: 'Species' })
  .geom('point', { size: 5 })
  .theme(themeDark())
  .size(640, 400)
  .renderTo(el);
```

![Dark theme](gallery/theme-dark.svg)

## Not yet in ggpbi

Classic ggplot2 building blocks that have **no ggpbi equivalent yet** — the
gallery grows as these land (tracked in the
[issue backlog](https://github.com/efelcie/ggpbi/issues)):

- `geom_errorbar()` + `stat_summary()` (ggpbi has `pointrange`, but no crossbar/errorbar caps and no summary stat)
- `geom_tile()` — heatmaps
- `geom_ribbon()` as a standalone geom (ggpbi draws ribbons only as smooth confidence bands)
- `geom_step()`
- `annotate()` / `geom_label()` (text with background box)
- `coord_polar()` — pie/donut charts (Power BI's native pie visual covers this)
