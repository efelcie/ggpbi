# Business charts

A preset for management reports: actual, plan and forecast, variances,
bridges and tables in one notation, so a reader learns it once. It is
based on **ISO 24896, Notation for business reporting**; the rules were
taken from IBCS® 2.0 (see [Sources](#sources-and-wording)).

Before, the default theme:

![The same columns in the default theme](gallery/business-before.svg)

After, with the preset, a value label per column and a title:

![Business-chart theme](gallery/theme-business.svg)

Both charts come from the [gallery](gallery.md#business-chart-theme-theme_business),
with their code.

- [Switch it on](#switch-it-on)
- [What the preset sets](#what-the-preset-sets)
- [Recipes](#recipes)
- [What it does not do](#what-it-does-not-do)
- [Sources and wording](#sources-and-wording)

## Switch it on

In Power BI:

1. Put the month or category in **X**, the measure in **Y** and the same
   measure in **Label**.
2. Theme → **Preset** → *Business charts*.
3. Layer 1 → type *Bar*. Layer 2 → on, type *Text*: it writes the values.
4. Theme → **Title**: what is measured on the first line, the period and
   scenario on the next, for example `**Sales** in k`, Enter,
   `Jan..Dec AC`.

In a report file the preset is `theme.preset: 'business'`, see the
[ggpbir reference](ggpbir-reference.md). `ggpbi-theme.json` carries the
look as a style preset of the same name.

In code:

```typescript
import { ggpbi, themeBusiness } from 'ggpbi';

ggpbi()
  .data(sales)
  .aes({ x: 'month', y: 'ac', label: 'ac' })
  .geom('col', { color: '#404040', alpha: 1, width: 0.6 })
  .geom('text', { vjust: 'outside' })
  .scale({ y: { showLabels: false } })
  .theme(themeBusiness())
  .title('**Sales** in k\nJan..Dec AC')
  .labels(' ', ' ')
  .renderTo(el);
```

`themeBusiness()` sets the look only. The rules below that concern
layers, scales and the legend are set by the preset in Power BI; in code
you write them, as the example does.

## What the preset sets

**The look**, in Power BI and in code: white panel, no grid, no ticks,
an x axis line that moves to the zero line once values go below zero,
short lines between years, and one text size for tick labels, title and
values. On bars the line stands upright at zero. Values are written as
1 040 or 12.5, not 1040 or 12.499999999.

**The rules**, in Power BI: value labels outside their columns and in the
middle of stacked segments, columns
two thirds of their category, a value axis from zero without numbers,
the legend in stacking order, line names at the line end, a space
between thousands, months over years on a date axis.

Every rule holds until the report sets the property itself. The guide
lists [each rule with the setting that overrides it](guide.md#power-bi-theme-preset-business-charts-sets-the-rules-until-the-report-does).

## Recipes

Each recipe is a gallery sample with ggplot2 code, ggpbi code and the
Power BI settings. The data is invented.

| You want to show | Sample | The piece that does it |
|---|---|---|
| Actual, plan and forecast | [Actual, plan and forecast](gallery.md#actual-plan-and-forecast-scale_pattern_manual) | Scenario in **Fill** and **Pattern**: actual solid, plan outlined, forecast hatched |
| Actual in front of the previous year | [Actual in front of previous year](gallery.md#actual-in-front-of-previous-year-width--position_nudge) | Two bar layers, one nudged |
| A variance, good or bad | [Variance coloured by sign](gallery.md#variance-coloured-by-sign-scale_fill_manual) | A sign field in **Fill**, colours in **Fill scale** |
| How one total becomes the next | [Variance waterfall with connectors](gallery.md#variance-waterfall-with-connectors-geom_step) | Crossbars from start to end, a step line between them |
| A total and its parts | [Stacked columns with labels at the data](gallery.md#stacked-columns-with-labels-at-the-data) | Text layers in the segments, above and beside the columns |
| Figures and variance bars in one table | [Table with a bar column](gallery.md#table-with-a-bar-column-facets-as-columns) | One facet per table column |
| Months across a year end | [Year separator and two-line months](gallery.md#year-separator-and-two-line-months) | A line between December and January, the year under January |
| Two charts with the same unit | [Same scale across charts](gallery.md#same-scale-across-charts-the-big-unit-geom_blank) | A blank layer at the shared maximum |

## What it does not do

- **It does not know your scenarios.** Which field says actual, plan or
  forecast, and which colour means good, you set in Fill, Pattern and
  their scales.
- **It does not check a report.** Wording, page layout and the choice of
  chart stay with the author.
- **Not available yet:** triangles for a third scenario, an axis line in
  the look of the reference scenario, categories as wide as their period,
  difference markers and trend arrows, outlier markers.

## Sources and wording

- **ISO 24896**, *Notation for business reporting*. This is the standard
  the preset is based on. ggpbi was not checked against its text clause
  by clause, so we do not call it compliant.
- **IBCS Version 2.0**, © 2026 IBCS Association,
  [www.ibcs.com](https://www.ibcs.com/), licensed under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The
  rules were built from this document. Its authors align its notation
  part (SIMPLIFY, UNIFY, CHECK) with ISO 24896; the rest goes beyond the
  standard. Codes such as *UN 2.3* in our docs are its rule numbers. The
  descriptions and charts here are our own.

IBCS® is a registered trademark of the IBCS Institute. ggpbi is an
independent project: it is not certified by ISO or the IBCS Institute
and not connected with either.
