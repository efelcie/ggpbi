/**
 * Power BI Custom Visual entry point.
 *
 * Implements IVisual: Power BI calls constructor() once,
 * then update() whenever data or viewport changes.
 *
 * Includes:
 * - Rendering Events API (required for PDF/PPT export)
 * - Landing Page (shown before data is assigned)
 * - Host color palette integration
 * - SelectionManager for cross-filtering
 * - FormattingModel API (getFormattingModel) for Format Pane
 */

// @ts-ignore — types available after SDK install
import powerbi from 'powerbi-visuals-api';
type IVisual = powerbi.extensibility.visual.IVisual;
type VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
type VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;

import { FormattingSettingsService } from 'powerbi-visuals-utils-formattingmodel';
import { GgpbiFormattingSettings } from './formatting-settings';
import { renderWithState } from './render';
import { parseCode, applyCodeEdit } from './code-parse';
import { parseR } from './r-parse';
import { computePaneWriteback } from './pane-writeback';
import { specToCode } from './codegen';
import { ggpbirText, parseGgpbir, ggpbirReadOnlyMatches, type GgpbirContext } from './ggpbir-codegen';
import { parseManualValues } from './discrete-scale';
import { fromDataView, fieldDisplayNames, roleDataKeys, withFieldNames, DEFAULT_ROLE_MAPPING, NUMBERED_ROLES, resolveLabelBinding, restoreSharedFieldAliases, resolveSoloMeasureMode, isPlottedValueColumn, dropTextOnlyRows, resolveReferencePositions, isDataTruncated, resolveColor, countRows } from './powerbi';
import { inferGeom } from './auto-geom';
import { parseHeights, parseRowAxesText } from './facet-layout';
import { themeDark, themeMinimal, themeBusiness, GREY_DEFAULTS, VALUE_GAP_EM, LABEL_OUTSIDE_VJUST } from './theme';
import { readLegacyPreset, businessDateAxis, businessLayerDefaults, businessValueFontSize, businessZeroLimit, isSet, holdsNumbers } from './business-defaults';
import { explainError } from './friendly-errors';
import { hasHostRowIdentity } from './row-identity';
import type { Selection } from './selection';
import { parseScaleLimit, resolveLimits } from './scales';
import type { GeomType, GeomConfig, Layer, ScaleType, PositionType, LinetypeType, ShapeType, DataPoint, PlotSpec, LegendPosition } from './types';

/** Interval geoms that read ymin/ymax (xmin/xmax) from extra measures. */
const RANGE_GEOMS: ReadonlySet<string> = new Set(['linerange', 'errorbar', 'crossbar']);

/** Theme → Thousands separator: the pane's choice → `format.bigMark` (Report locale: unset). */
const BIG_MARKS: Record<string, string> = { narrow: '\u202F', space: '\u00A0', none: '' };

/** Build landing page DOM — shown when no data fields are assigned. */
function createLandingPage(): DocumentFragment {
  const frag = document.createDocumentFragment();
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'height:100%;padding:24px;font-family:Segoe UI,sans-serif;color:#666;';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '48');
  svg.setAttribute('height', '48');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#118DFF');
  svg.setAttribute('stroke-width', '1.5');
  const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '12');
  circle.setAttribute('r', '10');
  svg.appendChild(circle);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M8 12h8M12 8v8');
  svg.appendChild(path);
  wrapper.appendChild(svg);

  const title = document.createElement('p');
  title.style.cssText = 'margin:12px 0 4px;font-size:14px;font-weight:600;color:#333;';
  title.textContent = 'ggpbi';
  wrapper.appendChild(title);

  const desc = document.createElement('p');
  desc.style.cssText = 'margin:0;font-size:12px;text-align:center;line-height:1.5;';
  desc.textContent = 'Drag any field onto X or Y — ggpbi picks a fitting chart automatically.';
  wrapper.appendChild(desc);

  const examples = document.createElement('p');
  examples.style.cssText = 'margin:8px 0 0;font-size:11px;text-align:center;color:#999;line-height:1.6;';
  examples.textContent =
    'Measure → distribution · Category → bars · Date + measure → line. ' +
    'Add Color to split into groups; override everything in the Format Pane.';
  wrapper.appendChild(examples);

  frag.appendChild(wrapper);
  return frag;
}

/**
 * Build a notice page: icon + headline + action-oriented hint,
 * optionally with a muted technical detail line.
 */
function createNoticePage(icon: string, title: string, hint: string, detail?: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'height:100%;padding:24px;font-family:Segoe UI,sans-serif;color:#666;';

  const iconEl = document.createElement('span');
  iconEl.style.cssText = 'font-size:28px;margin-bottom:8px;';
  iconEl.textContent = icon;
  wrapper.appendChild(iconEl);

  const titleEl = document.createElement('p');
  titleEl.style.cssText = 'margin:8px 0 4px;font-size:13px;font-weight:600;color:#333;text-align:center;';
  titleEl.textContent = title;
  wrapper.appendChild(titleEl);

  const hintEl = document.createElement('p');
  hintEl.style.cssText = 'margin:0;font-size:12px;text-align:center;max-width:320px;line-height:1.5;';
  hintEl.textContent = hint;
  wrapper.appendChild(hintEl);

  if (detail) {
    const detailEl = document.createElement('p');
    detailEl.style.cssText = 'margin:10px 0 0;font-size:10px;text-align:center;max-width:320px;word-break:break-word;color:#aaa;';
    detailEl.textContent = detail;
    wrapper.appendChild(detailEl);
  }

  frag.appendChild(wrapper);
  return frag;
}

/** Shown when fields are assigned but the filter context returns no rows. */
function createEmptyDataPage(): DocumentFragment {
  return createNoticePage(
    '○',
    'No data to display',
    'The current filters return no rows for this visual. Clear or widen the report, page, or visual filters to see data again.',
  );
}

/** Build error page DOM — shown when rendering fails. */
function createErrorPage(message: string): DocumentFragment {
  const friendly = explainError(message);
  return createNoticePage('\u26A0', friendly.title, friendly.hint, message);
}

export class Visual implements IVisual {
  private container: HTMLElement;
  private host: powerbi.extensibility.visual.IVisualHost;
  private events: powerbi.extensibility.IVisualEventService;
  private selectionManager: powerbi.extensibility.ISelectionManager;
  private formattingSettingsService: FormattingSettingsService;
  private formattingSettings: GgpbiFormattingSettings;
  /** Selection instance + data of the most recent render (for restore/bookmarks). */
  private lastSelection?: Selection;
  private lastData: DataPoint[] = [];
  /**
   * The applied edit, stored as the parsed patch — dialect-neutral STATE,
   * not text. Both parsers emit this one shape, so every language renders
   * the same applied state and switching languages is pure re-projection:
   * nothing resets. The expressible parts also live in the pane (apply
   * writes them back); this patch covers the rest and the echo gap.
   */
  private appliedPatch?: import('./code-parse').CodePatch;
  private lastUpdateOptions?: VisualUpdateOptions;

  constructor(options: VisualConstructorOptions) {
    this.container = options.element;
    this.container.style.overflow = 'hidden';
    // NOTE: do NOT set pointer-events: none on the container. Desktop
    // testing showed the host needs clicks on the visual DOM to select
    // (and move) the visual at all — with a pass-through container the
    // visual could only be selected via its title area. Body drag-to-move
    // for custom visuals is a platform limitation, not something the
    // visual can grant.
    this.host = options.host;
    this.events = options.host.eventService;
    this.selectionManager = options.host.createSelectionManager();
    this.formattingSettingsService = new FormattingSettingsService();
    this.formattingSettings = new GgpbiFormattingSettings();

    // Bookmarks / external selection changes: re-apply the highlight when
    // Power BI restores a selection (e.g. bookmark applied, report reset).
    this.selectionManager.registerOnSelectCallback?.((ids: unknown) => {
      this.applyManagerSelection(Array.isArray(ids) ? ids : []);
    });
  }

  /** Re-run the last host update — after the code editor applies or resets. */
  private rerender(): void {
    if (this.lastUpdateOptions) this.update(this.lastUpdateOptions);
  }

  /**
   * The current Format Pane state as plain object → property → value —
   * the ggpbir dialect's editable half, and the vocabulary its apply
   * step validates against.
   */
  private settingsToObjects(
    model: GgpbiFormattingSettings = this.formattingSettings,
  ): Record<string, Record<string, unknown>> {
    const plain = (v: unknown): unknown => {
      if (v !== null && typeof v === 'object') {
        const withValue = v as { value?: unknown };
        if (withValue.value !== undefined) return plain(withValue.value);
      }
      return v;
    };
    const objects: Record<string, Record<string, unknown>> = {};
    for (const card of model.cards) {
      const properties: Record<string, unknown> = {};
      const slices = [
        ...((card as { slices?: unknown[] }).slices ?? []),
        ...((card as { groups?: Array<{ slices?: unknown[] }> }).groups ?? [])
          .flatMap(g => g.slices ?? []),
      ] as Array<{ name?: string; value?: unknown }>;
      for (const slice of slices) {
        if (!slice?.name) continue;
        const value = plain(slice.value);
        if (value === undefined || value === null || value === '') continue;
        properties[slice.name] = value;
      }
      const name = (card as { name?: string }).name;
      if (name && Object.keys(properties).length > 0) objects[name] = properties;
    }
    return objects;
  }

  /** Persist one theme property and re-render with it applied locally. */
  private persistThemeProperty(property: string, value: unknown): void {
    try {
      this.host.persistProperties({
        merge: [{ objectName: 'theme', selector: null, properties: { [property]: value } }] as any,
      });
    } catch {
      // Hosts without persistence still get the local session flip.
    }
  }

  /** Map SelectionManager ids back to data rows and sync the visual highlight. */
  private applyManagerSelection(ids: any[]): void {
    if (!this.lastSelection) return;
    // Same comparison as Selection.managerIdKey: getKey() when available,
    // structural fallback otherwise — raw object identity fails across
    // re-renders and silently breaks highlight restore (stuck selections).
    const idKey = (id: any): unknown => {
      if (typeof id?.getKey === 'function') return id.getKey();
      try { return JSON.stringify(id); } catch { return id; }
    };
    const keys = new Set(ids.map(idKey));
    const selected = keys.size === 0 ? [] : this.lastData.filter(d => {
      const sid = (d as any).__selectionId;
      return sid != null && keys.has(idKey(sid));
    });
    this.lastSelection.syncFromExternal(selected);
  }

  public update(options: VisualUpdateOptions): void {
    // Signal render start — required for PDF/PPT export
    this.events.renderingStarted(options);
    // Kept so the code editor can re-run the exact same update after an
    // Apply or Reset — the host only calls update() on its own triggers.
    this.lastUpdateOptions = options;

    try {
      // No categorical data? Always show landing page.
      if (
        !options.dataViews ||
        !options.dataViews[0] ||
        !options.dataViews[0].categorical
      ) {
        this.container.replaceChildren();
        this.container.appendChild(createLandingPage());
        this.events.renderingFinished(options);
        return;
      }
      const dataView = options.dataViews[0];
      const categorical = dataView.categorical!;

      // Populate formatting settings from DataView (reads persisted user values)
      this.formattingSettings = this.formattingSettingsService
        .populateFormattingSettingsModel(GgpbiFormattingSettings, dataView);
      readLegacyPreset(this.formattingSettings);

      // Update card visibility based on active layer geom types
      this.formattingSettings.updateCardVisibility();

      // Detect Y field(s) in categories (happens when "Don't summarize" is set on Y).
      // PBI converts GroupingOrMeasure fields to category columns when not aggregated.
      const yCatIndices = (categorical.categories ?? [])
        .map((c, i) => ((c.source as any).roles?.['y'] ? i : -1))
        .filter(i => i >= 0);
      const yInCategories = yCatIndices.length > 0;
      const yCatFieldNames = yInCategories
        ? yCatIndices.map(i => categorical.categories![i].source.displayName)
        : [];

      // Find X category by role (don't assume categories[0] is always X)
      const xCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['x']
      ) ?? -1;

      // Color can come either as grouped series (categorical.values.source)
      // OR as a regular category column (when we want row-level behaviour).
      const colorCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['color']
      ) ?? -1;
      const colorFieldName = colorCatIdx >= 0
        ? categorical.categories![colorCatIdx].source.displayName
        : undefined;

      const facetCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['facet']
      ) ?? -1;
      const facetFieldName = facetCatIdx >= 0
        ? categorical.categories![facetCatIdx].source.displayName
        : undefined;

      const detailCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['detail']
      ) ?? -1;
      const detailFieldName = detailCatIdx >= 0
        ? categorical.categories![detailCatIdx].source.displayName
        : undefined;

      // Size can arrive as a category column too (numeric column without
      // aggregation) — detecting it only on value columns left bubbles
      // all the same size.
      const sizeCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['size']
      ) ?? -1;
      const sizeCatFieldName = sizeCatIdx >= 0
        ? categorical.categories![sizeCatIdx].source.displayName
        : undefined;

      // Fill: a column (row-level, e.g. a sign column) binds by its name;
      // a measure arrives as the value key 'fill'.
      const fillCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['fill']
      ) ?? -1;
      const fillFieldName = fillCatIdx >= 0
        ? categorical.categories![fillCatIdx].source.displayName
        : undefined;

      // Pattern: the same two ways as Fill — a column by its name, a
      // (text) measure as the value key 'pattern'.
      const patternCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['pattern']
      ) ?? -1;
      const patternFieldName = patternCatIdx >= 0
        ? categorical.categories![patternCatIdx].source.displayName
        : undefined;

      const labelCatIdx = categorical.categories?.findIndex(
        c => (c.source as any).roles?.['label']
      ) ?? -1;
      const labelFieldName = labelCatIdx >= 0
        ? categorical.categories![labelCatIdx].source.displayName
        : undefined;

      // Convert PBI DataView → ggpbi DataPoint[] with role-based mapping
      const mappedValues = categorical.values?.map(v => ({
        source: {
          displayName: v.source.displayName,
          roles: (v.source as any).roles as { [key: string]: boolean } | undefined,
          groupName: (v.source as { groupName?: string | number | boolean | null }).groupName,
        },
        values: v.values as (number | null)[],
        // Cross-highlight: a selection in another visual (supportsHighlight).
        ...(Array.isArray(v.highlights) && { highlights: v.highlights as (number | null)[] }),
      })) ?? [];
      // Only measures a mark draws decide the chart: a Tooltips-well
      // measure must leave counted bars, histograms and lone boxplots as
      // they are without it.
      const hasAnyValues = mappedValues.some(v => isPlottedValueColumn(v.source.roles));

      // Build SelectionId factory: prefer Detail for row-level point identity,
      // then X, then first available category.
      const pbiCategory =
        (detailCatIdx >= 0 ? categorical.categories?.[detailCatIdx] : undefined)
        ?? (xCatIdx >= 0 ? categorical.categories?.[xCatIdx] : undefined)
        ?? categorical.categories?.[0];
      // Color as grouped series: each row's id names its category AND its
      // series (withSeries), as Power BI's own visuals do. Without the
      // series, a click on one colour's line selected every colour at
      // those categories, and the report filtered by X alone.
      const seriesGroups = (categorical.values as { grouped?: () => Array<{ name?: unknown }> } | undefined)
        ?.grouped?.();
      const createSelectionId = pbiCategory
        ? (index: number, seriesGroup?: string | number | boolean | null) => {
            let builder = this.host.createSelectionIdBuilder().withCategory(pbiCategory as any, index);
            if (seriesGroup !== undefined && seriesGroups && categorical.values) {
              const group = seriesGroups.find(g => g.name === seriesGroup || String(g.name) === String(seriesGroup));
              if (group) builder = builder.withSeries(categorical.values, group as any);
            }
            return builder.createSelectionId();
          }
        : undefined;

      // When Y is in categories, map its displayName(s) → yRaw1, yRaw2, ...
      // This avoids collisions with measure keys (y/y1/y2) and supports Layer 2
      // with raw (Don't summarize) Y fields.
      const catFieldMapping: Record<string, string> = {};
      if (yInCategories) {
        for (let yi = 0; yi < yCatFieldNames.length; yi++) {
          catFieldMapping[yCatFieldNames[yi]] = `yRaw${yi + 1}`;
        }
      }
      if (detailFieldName) {
        catFieldMapping[detailFieldName] = 'detail';
      }
      if (sizeCatFieldName) {
        catFieldMapping[sizeCatFieldName] = 'size';
      }
      // Same column in Label AND another well (Color/X/Detail/raw Y):
      // don't remap it to 'label' — that would steal the field from the
      // other role. aes.label binds to the shared field name instead.
      const labelBinding = resolveLabelBinding(labelFieldName, [
        colorFieldName,
        detailFieldName,
        xCatIdx >= 0 ? categorical.categories![xCatIdx].source.displayName : undefined,
        ...yCatFieldNames,
      ]);
      if (labelBinding.remap && labelFieldName) {
        catFieldMapping[labelFieldName] = 'label';
      }

      const converterInput = {
        categorical: {
          categories: categorical.categories?.map(c => ({
            source: {
              displayName: c.source.displayName,
              roles: (c.source as any).roles as { [key: string]: boolean } | undefined,
            },
            values: c.values as (string | number | boolean | Date | null)[],
          })),
          values: Object.assign(mappedValues, {
            source: (categorical.values as { source?: { displayName: string } } | undefined)?.source,
          }),
        },
      };
      const conversion = { fieldMapping: catFieldMapping, roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES };
      const data = dropTextOnlyRows(fromDataView(converterInput, {
        ...conversion, createSelectionId,
        // Only Tooltips measures: Power BI still sends Color as a series
        // and fills every category × colour pair. Empty pairs are not rows.
        dropEmptySeriesCells: !hasAnyValues,
      }), converterInput, conversion);
      // Data keys → the fields the author dragged in, for the tooltip rows
      // ("mpg", not "yRaw1").
      const fieldNames = fieldDisplayNames(converterInput, conversion);
      // The Tooltips well: extra rows after the mapped fields.
      const tooltipFieldKeys = roleDataKeys(converterInput, 'tooltip', conversion);

      // Power BI reduces large results before we see them — say so rather
      // than presenting a sample as the whole picture.
      const isTruncated = isDataTruncated(dataView, data.length);

      // Same column in Color/Facet/Label AND a remapped role (raw Y, Detail):
      // restore the display name as an alias so those aesthetics still bind
      // ("Category in Y and Color" must colour by Category, not crash).
      restoreSharedFieldAliases(data, catFieldMapping, [
        colorFieldName,
        facetFieldName,
        labelBinding.remap ? undefined : labelBinding.aesLabel,
        fillFieldName,
        patternFieldName,
      ]);

      if (data.length === 0) {
        // Fields are assigned but the filter context yields no rows —
        // "drag fields in" would be misleading here.
        // Theme → Notice when no data, off: the visual stays blank.
        this.container.replaceChildren();
        if (this.formattingSettings.theme.emptyNotice.value !== false) {
          this.container.appendChild(createEmptyDataPage());
        }
        this.events.renderingFinished(options);
        return;
      }

      // Determine X field name (from a category column or an X measure).
      const xColumns = mappedValues.filter(v => v.source.roles?.['x']);
      let xFieldName: string;
      if (xCatIdx >= 0) {
        xFieldName = categorical.categories![xCatIdx].source.displayName;
      } else if (xColumns.length > 0) {
        // Multiple X measures are auto-numbered by the converter (x1, x2, x3)
        // and feed segment ends / point ranges; a single one stays 'x'.
        xFieldName = xColumns.length > 1 ? 'x1' : 'x';
      } else {
        // Fallback: first category that is NOT one of the Y category fields
        const nonYCat = categorical.categories?.find((_, i) =>
          !yCatIndices.includes(i) &&
          i !== detailCatIdx &&
          i !== labelCatIdx &&
          i !== colorCatIdx &&
          i !== fillCatIdx &&
          i !== patternCatIdx &&
          i !== facetCatIdx
        );
        xFieldName = nonYCat?.source.displayName ?? 'x';
      }

      // Detect which Y fields are present (via roles on value columns OR categories)
      const yColumns = mappedValues.filter(v => v.source.roles?.['y']);
      const totalYFields = yCatIndices.length + yColumns.length;
      const hasY1 = totalYFields >= 1;
      const hasSizeField = mappedValues.some(v => v.source.roles?.['size']) || sizeCatIdx >= 0;
      const hasLabelField = !!labelFieldName || mappedValues.some(v => v.source.roles?.['label']);
      const fillMeasure = mappedValues.find(v => v.source.roles?.['fill']);
      const patternMeasure = mappedValues.find(v => v.source.roles?.['pattern']);

      // Did a column keep the delivered rows apart? Judged here, on the
      // rows as Power BI sent them, before counted bars replace them by
      // counts. The chart's own columns do not count: Power BI groups by
      // them, so each is unique whenever it is bound alone.
      const sourceRowsIdentified = hasHostRowIdentity(
        data,
        (categorical.categories ?? []).map(c =>
          catFieldMapping[c.source.displayName] ?? c.source.displayName),
        [
          xFieldName,
          colorFieldName,
          facetFieldName,
          ...yCatFieldNames.map((_, i) => `yRaw${i + 1}`),
        ].filter((f): f is string => !!f),
      );

      // Detect if X values are numeric (scatter mode) by checking actual data
      const hasAnyCategory = (categorical.categories?.length ?? 0) > 0;

      // Nothing but Tooltips fields: there is nothing to draw — the same
      // landing page as an empty visual, not a "missing field" error.
      if (!hasAnyCategory && !hasAnyValues) {
        this.container.replaceChildren();
        this.container.appendChild(createLandingPage());
        this.events.renderingFinished(options);
        return;
      }

      const soloMode = resolveSoloMeasureMode({
        hasCategories: hasAnyCategory,
        hasValues: hasAnyValues,
        xMeasures: xColumns.length,
        yFields: totalYFields,
      });
      const isXOnlyMode = soloMode === 'x-only';
      const isYOnlyMode = soloMode === 'y-only';

      // --- Single-variable support (ggplot2-like stats) ---
      // If the user only assigns a categorical field (no measures) and Y is NOT
      // in categories (via "Don't summarize"), draw what ggplot2 draws for a
      // lone variable: numeric x → histogram (stat_bin in the pipeline),
      // categorical x → counted bars (geom_bar).
      let singleVarNumeric = false;
      if (hasAnyCategory && !hasAnyValues && !yInCategories) {
        const xs = data
          .map(r => Number((r as any)[xFieldName]))
          .filter(v => !Number.isNaN(v));
        const uniqueX = new Set(xs);
        singleVarNumeric = xs.length > 0 && uniqueX.size >= Math.min(20, Math.floor(xs.length * 0.8));

        if (!singleVarNumeric) {
          // Categorical: count rows here, so every layer type (bars, a
          // line or points of the counts) and the reference lines read
          // the same __count. One count per x × colour × facet panel, the
          // groups ggplot2's stat_count counts in: bars stack per colour
          // and each panel counts its own rows. Detail only keeps rows
          // apart (it is the row identity) and is not a group.
          // Colour is a category column, or — with a Tooltips measure —
          // Power BI's series grouping (categorical.values.source).
          const countSeriesName = mappedValues.length > 0
            ? (categorical.values as { source?: { displayName: string } } | undefined)?.source?.displayName
            : undefined;
          const groupFields = [...new Set(
            [xFieldName, countSeriesName ?? colorFieldName, facetFieldName].filter((f): f is string => !!f),
          )];
          data.splice(0, data.length, ...countRows(data, groupFields));
          // Named like the y axis and ggplot2's computed variable.
          fieldNames.__count = 'count';
        }
        // Numeric: leave data as-is; stat_bin in the pipeline will bin it
      }

      // Determine Y field name for aes mapping
      // Priority:
      // 1) raw Y in categories (Don't summarize) → yRaw1
      // 2) first Y measure in values (numberedRoles always maps Y measures to y1, y2, ...)
      // 3) auto count fallback
      const firstYMeasureKey = hasAnyValues
        ? 'y1'
        : undefined;

      const yFieldName = yInCategories
        ? 'yRaw1'
        : isXOnlyMode
        ? '__all'
        : (hasY1 && firstYMeasureKey)
          ? firstYMeasureKey
          : (!hasAnyValues && hasAnyCategory && !singleVarNumeric)
            ? '__count'
            : (!hasAnyValues && hasAnyCategory && singleVarNumeric)
              ? undefined // histogram: stat_bin computes y via aesOverrides
              : categorical.values?.[0]?.source.displayName ?? 'y';

      // y-only mode (no category): synthesize a single x group so boxplot can render.
      if (isYOnlyMode) {
        const ALL_FIELD = '__all';
        xFieldName = ALL_FIELD;
        for (const row of data as any[]) {
          row[ALL_FIELD] = 'All';
        }
      }

      // x-only mode (a measure in X, nothing else): mirror image — synthesize
      // a single y group so the value renders as a horizontal strip.
      if (isXOnlyMode) {
        for (const row of data as any[]) {
          row['__all'] = 'All';
        }
      }

      // Detect series field (color grouping)
      // - grouped series: categorical.values.source (PBI series grouping)
      // - row-level color: categorical.categories contains a 'color' role column
      const seriesSource = (categorical.values as { source?: { displayName: string } } | undefined)?.source;
      const groupedSeriesName: string | undefined = (categorical.values?.length ?? 0) > 0
        ? seriesSource?.displayName
        : undefined;
      const seriesName: string | undefined = groupedSeriesName ?? colorFieldName;

      // Extract PBI host color palette so chart colors match report theme
      const hostPalette: string[] = [];
      const palette = this.host.colorPalette;
      if (palette) {
        if (groupedSeriesName) {
          const seriesValues = categorical.values?.map(
            v => (v.source as { groupName?: string | number | boolean | null }).groupName
          ).filter(Boolean) ?? [];
          const uniqueSeries = [...new Set(seriesValues)];
          for (const val of uniqueSeries) {
            const color = palette.getColor(String(val));
            if (color?.value) hostPalette.push(color.value);
          }
        } else if (colorFieldName) {
          const colorCol = categorical.categories?.[colorCatIdx];
          const unique = colorCol?.values ?? [];
          const uniqVals = [...new Set(unique.map(v => String(v)))];
          for (const val of uniqVals) {
            const c = palette.getColor(String(val));
            if (c?.value) hostPalette.push(c.value);
          }
        } else {
          const unique = categorical.categories?.[0]?.values ?? [];
          for (let i = 0; i < unique.length; i++) {
            const color = palette.getColor(String(unique[i]));
            if (color?.value) hostPalette.push(color.value);
          }
        }
      }

      // Detect high contrast mode from PBI host
      const isHighContrast = !!(palette as any)?.isHighContrast;

      // Build aes mapping
      const aesMapping: Record<string, string> = {
        x: xFieldName,
      };
      if (yFieldName) aesMapping.y = yFieldName;
      if (seriesName) aesMapping.color = seriesName;
      if (hasSizeField) aesMapping.size = 'size';
      if (hasLabelField) aesMapping.label = labelBinding.aesLabel ?? 'label';
      if (fillFieldName) aesMapping.fill = fillFieldName;
      else if (fillMeasure) aesMapping.fill = 'fill';
      if (patternFieldName) aesMapping.pattern = patternFieldName;
      else if (patternMeasure) aesMapping.pattern = 'pattern';

      // Read layer settings from FormattingModel → build GeomConfig[]
      const s = this.formattingSettings;

      const extractEnum = (val: any): string =>
        typeof val === 'object' ? val?.value ?? '' : String(val ?? '');

      // Colours: the report's own object first, the slice value second. The
      // formatting model only understands `{ solid: { color } }`; a colour
      // that reaches the visual in any other shape (a bare PBIR literal,
      // an unresolved expression) left the slice at its default and the
      // chart in the default colours.
      const rawObjects = (dataView.metadata?.objects ?? {}) as Record<string, Record<string, unknown>>;
      const extractFill = (val: any, objectName?: string, property?: string): string | undefined =>
        (objectName && property ? resolveColor(rawObjects[objectName]?.[property]) : undefined)
        ?? resolveColor(val);

      // Y field names for each layer (up to LAYER_COUNT).
      // We support a mix of:
      // - raw Y fields in categories (Don't summarize) → yRaw1, yRaw2, yRaw3
      // - Y measures in values → y1/y2/y3 (numbered even when only one is present)
      const yLayerKeys: string[] = [];
      if (yInCategories) {
        for (let yi = 0; yi < yCatIndices.length; yi++) yLayerKeys.push(`yRaw${yi + 1}`);
      }
      if (yColumns.length > 0) {
        for (let yi = 0; yi < yColumns.length; yi++) yLayerKeys.push(`y${yi + 1}`);
      }

      // Resolve yField setting for a layer: 'auto' → Layer N takes Y-field N (or Y1 as fallback).
      // Explicit y1/y2/y3 → override to that specific Y field.
      const resolveYField = (layerIndex: number, yFieldSetting: string): string => {
        const fallback = yLayerKeys[0] ?? yFieldName;
        if (!yFieldSetting || yFieldSetting === 'auto') {
          return yLayerKeys[layerIndex] ?? fallback;
        }
        // Explicit override: y1 → index 0, y2 → index 1, y3 → index 2
        const idx = parseInt(yFieldSetting.replace('y', ''), 10) - 1;
        return yLayerKeys[idx] ?? fallback;
      };

      // Theme preset Business charts sets its rules itself until the report sets them
      // (business-defaults.ts): a property counts as set when visual.json has it.
      const business = extractEnum(s.theme.preset.value) === 'business';
      const layers: Layer[] = [];
      // Per-layer resolution info for the Format Pane (layer card titles
      // show the resolved auto choice); null = layer disabled.
      const resolvedInfo: Array<{ type: string; auto: boolean } | null> = s.layers.map(() => null);
      for (let li = 0; li < s.layers.length; li++) {
        const layerSettings = s.layers[li];
        if (!layerSettings.enabled.value) continue;
        const rawLayerType = extractEnum(layerSettings.type.value);
        // 'auto' or empty → let inferGeom pick the best type
        // 'col' → 'bar' (unified: bar auto-detects stat_identity when y is mapped)
        const resolvedType = rawLayerType === 'col' ? 'bar' : rawLayerType;
        const isAutoType = !resolvedType || resolvedType === 'auto';
        // Rows counted above are counted bars, whatever X holds: asking
        // inferGeom about the counts would read a numeric X (mtcars cyl)
        // against a numeric count as a scatter.
        const layerType: GeomType = !isAutoType
          ? resolvedType as GeomType
          : yFieldName === '__count'
            ? 'bar'
            : inferGeom(data, aesMapping).type;
        resolvedInfo[li] = { type: layerType, auto: isAutoType };
        const layerFill = extractFill(layerSettings.fill.value, `layer${li + 1}`, 'fill');
        const layerLinetype = extractEnum((layerSettings as any).lineStyle?.value) as LinetypeType || undefined;
        const layerPosition = extractEnum((layerSettings as any).position?.value) as PositionType || undefined;
        const layerShape = extractEnum((layerSettings as any).shape?.value) as ShapeType || undefined;
        const layerPointFill = extractFill((layerSettings as any).pointFill?.value, `layer${li + 1}`, 'pointFill');
        const layerStrokeWidth = (layerSettings as any).strokeWidth?.value as number | undefined;
        const layerJitterWidth = (layerSettings as any).jitterWidth?.value as number | undefined;
        const layerJitterHeight = (layerSettings as any).jitterHeight?.value as number | undefined;
        const layerLineEnd = extractEnum((layerSettings as any).lineEnd?.value) as 'butt' | 'round' | 'square' || undefined;
        const layerLineJoin = extractEnum((layerSettings as any).lineJoin?.value) as 'round' | 'miter' | 'bevel' || undefined;
        const layerStepRaw = extractEnum((layerSettings as any).step?.value);
        const layerStep = layerStepRaw === 'hv' || layerStepRaw === 'vh' || layerStepRaw === 'mid' ? layerStepRaw : undefined;
        const layerArrowShow = (layerSettings as any).arrowShow?.value as boolean | undefined;
        const layerArrowEnds = extractEnum((layerSettings as any).arrowEnds?.value) as 'first' | 'last' | 'both' || undefined;
        const layerArrowType = extractEnum((layerSettings as any).arrowType?.value) as 'open' | 'closed' || undefined;
        const layerArrowLength = (layerSettings as any).arrowLength?.value as number | undefined;
        const layerArrowAngle = (layerSettings as any).arrowAngle?.value as number | undefined;
        const layerJust = (layerSettings as any).just?.value as number | undefined;
        const layerWidth = (layerSettings as any).width?.value as number | undefined;
        const layerNudgeX = (layerSettings as any).nudgeX?.value as number | undefined;
        const layerNudgeY = (layerSettings as any).nudgeY?.value as number | undefined;
        const layerPatternAngle = (layerSettings as any).patternAngle?.value as number | undefined;
        const layerPatternSpacing = (layerSettings as any).patternSpacing?.value as number | undefined;
        const layerPatternDensity = (layerSettings as any).patternDensity?.value as number | undefined;
        const layerPatternColour = extractFill((layerSettings as any).patternColour?.value, `layer${li + 1}`, 'patternColour');
        const layerStackVjust = (layerSettings as any).stackVjust?.value as number | undefined;
        // Nudge X / Y apply with Position Nudge, and to stacked text after
        // stacking (ggpp::position_stacknudge).
        const layerNudges = layerPosition === 'nudge'
          || (layerType === 'text' && (layerPosition === 'stack' || layerPosition === 'fill'));
        const layerOrientation = extractEnum((layerSettings as any).orientation?.value) as 'x' | 'y' || undefined;
        const layerRepel = (layerSettings as any).repel?.value as boolean | undefined;
        // Text justification (ggplot2 hjust / vjust): the pane's words as
        // ggplot2's numbers; Center / Middle are the default and stay out.
        const layerHjust = ({ left: 0, right: 1, inward: 'inward', outside: 'outside' } as Record<string, number | 'inward' | 'outside'>)[
          extractEnum((layerSettings as any).hjust?.value)];
        // Above / Below: a value label just outside its column, with the
        // gap of ggplot2's usual vjust = -0.5 / 1.5, or of half the
        // digit height under the Business charts preset (LABEL_OUTSIDE_VJUST).
        // Outside: above a positive column, below a negative one (IBCS UN 2.3).
        const outside = LABEL_OUTSIDE_VJUST[business ? 'business' : 'ggplot2'];
        const layerVjust = ({ above: outside.above, bottom: 0, top: 1, below: outside.below, inward: 'inward', outside: 'outside' } as Record<string, number | 'inward' | 'outside'>)[
          extractEnum((layerSettings as any).vjust?.value)];
        const layerApplyHighlight = (layerSettings as any).applyHighlight?.value as boolean | undefined;
        const layerFilter = extractEnum((layerSettings as any).layerFilter?.value) as 'min' | 'max' | 'extremes' | 'none' | '' || undefined;
        const layerLabelTemplate = ((layerSettings as any).labelTemplate?.value as string | undefined)?.trim();
        const layerLegendLabel = layerSettings.legendLabel.value?.trim();

        // Per-layer aes override: resolve yField setting (auto or explicit y1/y2/y3)
        const layerYFieldSetting = extractEnum((layerSettings as any).yField?.value);
        const layerAes: Record<string, string> = {
          y: resolveYField(li, layerYFieldSetting),
        };
        if (hasSizeField) layerAes.size = 'size';
        // X field (ggplot2 aes(x =) per layer): an explicit x1 … x4 picks
        // that X measure. Auto leaves the plot's x — the first measure; the
        // others feed segment ends and ranges below.
        const layerXFieldSetting = extractEnum((layerSettings as any).xField?.value);
        const xFieldIdx = /^x[1-4]$/.test(layerXFieldSetting) ? Number(layerXFieldSetting[1]) : 0;
        if (xFieldIdx > 0 && xCatIdx < 0 && xColumns.length >= xFieldIdx) {
          layerAes.x = xColumns.length > 1 ? `x${xFieldIdx}` : 'x';
        }
        // Reference line layers draw at their field, ggplot2's
        // geom_vline(aes(xintercept =)) / geom_hline(aes(yintercept =)):
        // one line per row with a value, so facets split them. A vertical
        // line takes the layer's X field, a horizontal one its Y field.
        if (layerType === 'vline') {
          layerAes.xintercept = layerAes.x ?? xFieldName;
          delete layerAes.x;
        } else if (layerType === 'hline') {
          layerAes.yintercept = layerAes.y;
        }

        // Range aesthetics from extra measures in the wells:
        // X well → x1 (start/centre), x2 (end/min), x3 (max) — horizontal;
        // Y well → y1 (start/centre), y2 (end/min), y3 (max) — vertical.
        if (layerType === 'segment') {
          if (xColumns.length > 1) layerAes.xend = 'x2';
          else if (yColumns.length > 1) layerAes.yend = 'y2';
        } else if (layerType === 'pointrange' || RANGE_GEOMS.has(layerType)) {
          if (xColumns.length > 2) {
            layerAes.xmin = 'x2';
            layerAes.xmax = 'x3';
          } else if (yColumns.length > 2) {
            layerAes.ymin = 'y2';
            layerAes.ymax = 'y3';
          } else if (RANGE_GEOMS.has(layerType) && xColumns.length === 2) {
            // Two measures: the interval from the first to the second —
            // a floating bar (a waterfall step) without a middle line.
            layerAes.xmin = 'x1';
            layerAes.xmax = 'x2';
          } else if (RANGE_GEOMS.has(layerType) && yColumns.length === 2) {
            layerAes.ymin = 'y1';
            layerAes.ymax = 'y2';
          }
        }
        const twoMeasureRange = RANGE_GEOMS.has(layerType)
          && (layerAes.ymin === 'y1' || layerAes.xmin === 'x1');

        layers.push({
          geom: {
            type: layerType,
            alpha: layerSettings.alpha.value,
            // The generic Size slice defaults to 4 (the point default).
            // Passing it unconditionally forced 4px lines and unreadable
            // 4px text — only override when the user changed it, so each
            // geom keeps its own default (line 2, text 12, pointrange 1).
            ...(layerSettings.size.value !== 4 && { size: layerSettings.size.value }),
            ...(layerFill && { color: layerFill }),
            // A crossbar's colour picker paints the box, outline included.
            ...(layerFill && layerType === 'crossbar' && { fill: layerFill }),
            ...(twoMeasureRange && layerType === 'crossbar' && { fatten: 0 }),
            ...(layerLinetype && layerLinetype !== 'solid' && { linetype: layerLinetype }),
            ...(layerPosition && layerPosition !== 'identity' && { position: layerPosition }),
            ...(layerShape && layerShape !== 'circle' && { shape: layerShape }),
            ...(layerPointFill && { fill: layerPointFill }),
            // 0.5 is the slice default (the point outline); a bar draws no
            // outline unless the report sets one — 0.5 included.
            ...(layerStrokeWidth != null
              && (layerStrokeWidth !== 0.5 || rawObjects[`layer${li + 1}`]?.strokeWidth !== undefined)
              && { strokeWidth: layerStrokeWidth }),
            ...(layerJitterWidth != null && layerJitterWidth !== 0.4 && { jitterWidth: layerJitterWidth }),
            ...(layerJitterHeight != null && layerJitterHeight !== 0 && { jitterHeight: layerJitterHeight }),
            ...(layerLineEnd && layerLineEnd !== 'butt' && { lineend: layerLineEnd }),
            ...(layerLineJoin && layerLineJoin !== 'round' && { linejoin: layerLineJoin }),
            ...(layerStep && { step: layerStep }),
            ...(layerArrowShow && { arrowShow: layerArrowShow }),
            ...(layerArrowEnds && layerArrowEnds !== 'last' && { arrowEnds: layerArrowEnds }),
            ...(layerArrowType && layerArrowType !== 'open' && { arrowType: layerArrowType }),
            ...(layerArrowLength != null && layerArrowLength !== 8 && { arrowLength: layerArrowLength }),
            ...(layerArrowAngle != null && layerArrowAngle !== 30 && { arrowAngle: layerArrowAngle }),
            ...(layerJust != null && layerJust !== 0.5 && { just: layerJust }),
            ...(layerWidth != null && layerWidth !== 0.9 && layerWidth > 0 && { width: layerWidth }),
            ...(layerNudges && layerNudgeX && { nudgeX: layerNudgeX }),
            ...(layerNudges && layerNudgeY && { nudgeY: layerNudgeY }),
            // A stacked label's place in its segment (ggplot2 default 1, the top).
            ...(layerType === 'text' && (layerPosition === 'stack' || layerPosition === 'fill')
              && layerStackVjust != null && layerStackVjust !== 1 && { stackVjust: layerStackVjust }),
            // aes(pattern) parameters — only what differs from the defaults.
            ...(layerPatternAngle != null && layerPatternAngle !== 45 && { patternAngle: layerPatternAngle }),
            ...(layerPatternSpacing != null && layerPatternSpacing !== 6 && layerPatternSpacing > 0 && { patternSpacing: layerPatternSpacing }),
            ...(layerPatternDensity != null && layerPatternDensity !== 0.35 && layerPatternDensity > 0 && { patternDensity: layerPatternDensity }),
            ...(layerPatternColour && { patternColour: layerPatternColour }),
            ...(layerOrientation && layerOrientation !== 'x' && { orientation: layerOrientation }),
            ...(layerRepel && { repel: true }),
            ...(layerType === 'text' && layerHjust !== undefined && { hjust: layerHjust }),
            ...(layerType === 'text' && layerVjust !== undefined && { vjust: layerVjust }),
            ...(layerApplyHighlight === false && { highlight: false }),
            ...(layerFilter && layerFilter !== 'none' && { filter: layerFilter }),
            ...(layerLabelTemplate && { labelTemplate: layerLabelTemplate }),
            ...(layerLegendLabel && { legendLabel: layerLegendLabel }),
            // Direct labels and the highlighted last bar (only when set).
            ...(layerSettings.endPoint.value && { endPoint: true }),
            ...(layerSettings.endLabel.value && { endLabel: true }),
            ...(layerSettings.endLegend.value && { endLegend: true }),
            ...((): { endMarksAt?: 'yearEnds' | 'both' } => {
              const at = extractEnum(layerSettings.endMarksAt.value);
              return at === 'yearEnds' || at === 'both' ? { endMarksAt: at } : {};
            })(),
            ...((): { lastFill?: string } => {
              const last = extractFill(layerSettings.lastFill.value, `layer${li + 1}`, 'lastFill');
              return last ? { lastFill: last } : {};
            })(),
            ...((): { selectedFill?: string } => {
              const sel = extractFill(layerSettings.selectedFill.value, `layer${li + 1}`, 'selectedFill');
              return sel ? { selectedFill: sel } : {};
            })(),
          } as GeomConfig,
          aes: layerAes,
        });
        if (business) {
          const added = layers[layers.length - 1];
          Object.assign(added.geom, businessLayerDefaults(added.geom, rawObjects, `layer${li + 1}`, data,
            layerAes.x ?? aesMapping.x, layerAes.y));
        }
      }

      // Wire boxplot-specific settings from Format Pane into GeomConfig
      const bp = s.boxplot;
      for (const layer of layers) {
        if (layer.geom.type === 'boxplot') {
          const geom = layer.geom as import('./types').BoxplotGeomConfig;
          geom.boxCoef = bp.coef.value;
          geom.boxNotch = bp.notch.value;
          geom.boxNotchWidth = bp.notchWidth.value;
          geom.boxVarWidth = bp.varWidth.value;
          geom.boxStapleWidth = bp.stapleWidth.value;
          geom.boxFatten = bp.fatten.value;
          geom.boxOutlierShow = bp.outlierShow.value;
          geom.boxOutlierSize = bp.outlierSize.value;
          const bpWidth = bp.boxWidth.value;
          if (bpWidth != null && bpWidth !== 0.9) geom.width = bpWidth;
          const bpFill = extractFill(bp.boxFillColor.value, 'boxplot', 'boxFillColor');
          if (bpFill) geom.color = bpFill;
          const bpOutlierShape = extractEnum(bp.outlierShape.value) as ShapeType || undefined;
          if (bpOutlierShape && bpOutlierShape !== 'circle') geom.boxOutlierShape = bpOutlierShape;
        }
      }

      // Wire histogram-specific settings from Format Pane into GeomConfig
      const hist = s.histogram;
      for (const layer of layers) {
        if (layer.geom.type === 'histogram') {
          const geom = layer.geom as import('./types').HistogramGeomConfig;
          const histBins = hist.bins.value;
          if (histBins != null && histBins !== 30) geom.bins = histBins;
          const histBinwidth = hist.binwidth.value;
          if (histBinwidth != null && histBinwidth > 0) geom.binwidth = histBinwidth;
          const histBoundary = hist.boundary.value;
          if (histBoundary != null && histBoundary !== 0) geom.boundary = histBoundary;
          const histCenter = hist.center.value;
          if (histCenter != null && histCenter !== 0) geom.center = histCenter;
          const histClosed = extractEnum(hist.closed.value) as 'right' | 'left';
          if (histClosed && histClosed !== 'right') geom.closed = histClosed;
          geom.pad = hist.pad.value;
          const histDrop = extractEnum(hist.drop.value) as 'none' | 'all' | 'extremes';
          if (histDrop && histDrop !== 'none') geom.drop = histDrop;
          const histYAxis = extractEnum(hist.histYAxis.value) as 'count' | 'density' | 'ncount' | 'ndensity';
          if (histYAxis && histYAxis !== 'count') geom.yAxis = histYAxis;
          const histFill = extractFill(hist.histFillColor.value, 'histogram', 'histFillColor');
          if (histFill) geom.color = histFill;
          const histBorder = extractFill(hist.histBorderColor.value, 'histogram', 'histBorderColor');
          if (histBorder) geom.stroke = histBorder;
          const histBorderWidth = hist.histBorderWidth.value;
          if (histBorderWidth != null && histBorderWidth !== 0.5) geom.strokeWidth = histBorderWidth;
          const histBorderStyle = extractEnum(hist.histBorderStyle.value) as LinetypeType;
          if (histBorderStyle && histBorderStyle !== 'solid') geom.linetype = histBorderStyle;
          const histTransparency = hist.histTransparency.value;
          if (histTransparency != null) geom.alpha = 1 - histTransparency / 100;
        }
      }

      // Wire smooth-specific settings from Format Pane into GeomConfig
      const sm = s.smooth;
      for (const layer of layers) {
        if (layer.geom.type === 'smooth') {
          const geom = layer.geom as import('./types').SmoothGeomConfig;
          const smMethod = extractEnum(sm.method.value);
          if (smMethod && smMethod !== 'loess') geom.method = smMethod as any;
          geom.se = sm.se.value;
          const smLevel = sm.level.value;
          if (smLevel != null && smLevel !== 0.95) geom.level = smLevel;
          const smSpan = sm.span.value;
          if (smSpan != null && smSpan !== 0.75) geom.span = smSpan;
          const smN = sm.n.value;
          if (smN != null && smN !== 80) geom.n = smN;
          geom.fullrange = sm.fullrange.value;
          const smFill = extractFill(sm.smoothFillColor.value, 'smooth', 'smoothFillColor');
          if (smFill) geom.fill = smFill;
          const smFillAlpha = sm.fillAlpha.value;
          if (smFillAlpha != null && smFillAlpha !== 0.4) geom.fillAlpha = smFillAlpha;
          const smLineWidth = sm.lineWidth.value;
          if (smLineWidth != null && smLineWidth !== 1) geom.lineWidth = smLineWidth;
        }
      }

      // Wire the shared Distribution card into density/violin layers
      const dist = s.distribution;
      for (const layer of layers) {
        if (layer.geom.type === 'density' || layer.geom.type === 'violin') {
          const geom = layer.geom as import('./types').DensityGeomConfig | import('./types').ViolinGeomConfig;
          const adjust = dist.adjust.value;
          if (adjust != null && adjust !== 1) geom.adjust = adjust;
          // Separate toggles per geom (defaults: density off, violin on);
          // only deviations from the geom default are written to the spec.
          if (layer.geom.type === 'density' && dist.trim.value) geom.trim = true;
          if (layer.geom.type === 'violin' && !dist.violinTrim.value) geom.trim = false;
        }
        if (layer.geom.type === 'density' && dist.densityFill.value) {
          const geom = layer.geom as import('./types').DensityGeomConfig;
          geom.fill = true;
          const fa = dist.fillAlpha.value;
          if (fa != null && fa !== 0.3) geom.fillAlpha = fa;
        }
        if (layer.geom.type === 'violin') {
          const vs = extractEnum(dist.violinScale.value) as 'area' | 'count' | 'width';
          if (vs && vs !== 'area') (layer.geom as import('./types').ViolinGeomConfig).violinScale = vs;
        }
      }

      // Auto-geom: when y-only or other special data shapes, let inferGeom
      // pick the best geom (ggplot2 behavior). Preserves user's alpha/size defaults.
      if (isYOnlyMode) {
        // y-only: prefer distribution overview
        const auto = inferGeom(data, { y: yFieldName });
        layers.splice(0, layers.length, { geom: { ...auto, alpha: 0.7, size: 3 } });
        resolvedInfo.fill(null);
        resolvedInfo[0] = { type: auto.type, auto: true };
      } else if (isXOnlyMode) {
        // x-only: numeric x + single pseudo y band → horizontal strip point
        const auto = inferGeom(data, { x: xFieldName, y: yFieldName });
        layers.splice(0, layers.length, { geom: { ...auto, alpha: 0.7, size: 3 } });
        resolvedInfo.fill(null);
        resolvedInfo[0] = { type: auto.type, auto: true };
      }

      // Reference lines: an overlay card rather than a layer type, so they
      // don't consume a layer slot. Positions accept numbers or the
      // keywords mean/median, resolved against the bound data.
      const refCard = s.referenceLines;
      if (refCard.show.value) {
        const refStyle = {
          color: extractFill(refCard.lineColor.value, 'referenceLines', 'lineColor') ?? '#E15759',
          linetype: (extractEnum(refCard.lineStyle.value) || 'dashed') as LinetypeType,
          size: refCard.lineWidth.value ?? 1,
        };
        const hy = resolveReferencePositions(refCard.hlineAt.value, data, yFieldName);
        if (hy.length > 0) {
          layers.push({ geom: { type: 'hline', yintercept: hy, ...refStyle } as GeomConfig });
        }
        const vx = resolveReferencePositions(refCard.vlineAt.value, data, xFieldName);
        if (vx.length > 0) {
          layers.push({ geom: { type: 'vline', xintercept: vx, ...refStyle } as GeomConfig });
        }
      }

      // Refine the Format Pane with the resolved layer types: card titles
      // show the auto choice, specialized cards collapse to active geoms.
      this.formattingSettings.applyResolvedGeoms(resolvedInfo);

      // If no layers are enabled, don't render anything — show a hint instead.
      if (layers.length === 0) {
        this.container.replaceChildren();
        this.container.appendChild(createErrorPage('No layers active — please enable at least one layer in the Format Pane.'));
        this.events.renderingFinished(options);
        return;
      }

      const extractDropdown = (val: any): string =>
        typeof val === 'object' ? (val as any)?.value ?? '' : String(val ?? '');
      const scaleXRaw = extractDropdown(s.scaleX.type.value);
      const scaleYRaw = extractDropdown(s.scaleY.type.value);
      const scaleX = scaleXRaw !== 'auto' ? scaleXRaw as ScaleType : undefined;
      const scaleY = scaleYRaw !== 'auto' ? scaleYRaw as ScaleType : undefined;
      const labelFormatXRaw = extractDropdown(s.scaleX.labelFormat.value);
      const labelFormatYRaw = extractDropdown(s.scaleY.labelFormat.value);
      const asLabelFormat = (v: string | undefined) =>
        v && v !== 'auto' ? v as import('./types').LabelFormat : undefined;
      const labelFormatX = asLabelFormat(labelFormatXRaw);
      const labelFormatY = asLabelFormat(labelFormatYRaw);
      const asDateFormat = (v: string | undefined) =>
        v && v !== 'auto' ? v as NonNullable<import('./types').AxisScaleConfig['dateLabels']> : undefined;
      const currencyCode = (s.theme.currency.value ?? '').trim().toUpperCase() || undefined;
      const dateFormatX = asDateFormat(extractDropdown(s.scaleX.dateFormat.value));
      const dateFormatY = asDateFormat(extractDropdown(s.scaleY.dateFormat.value));
      // Axis labels: default to field name (ggplot2 always shows the variable name)
      const yDisplayName = yInCategories
        ? yCatFieldNames[0]
        : yColumns.length > 0
          ? yColumns[0].source.displayName
          : yFieldName === '__count' ? 'count' : undefined;
      // The Size and Label wells bind to internal keys ('size', 'label'),
      // so the debug view and the description need their display names —
      // "Sum of hp", not "size".
      const sizeDisplayName = sizeCatFieldName
        ?? mappedValues.find(v => v.source.roles?.['size'])?.source.displayName;
      const xLabel = s.scaleX.label.value || xFieldName;
      const yLabel = s.scaleY.label.value || yDisplayName || 'y';
      const showLegend = s.legend.show.value;
      const legendPositionRaw = extractDropdown(s.legend.position.value);
      const legendPosition: LegendPosition = (['right', 'bottom', 'top', 'left', 'inside'] as const)
        .find(p => p === legendPositionRaw) ?? 'right';
      // Inside the panel: the corner (legend.justification) and an
      // optional anchor (legend.position.inside) as "x, y".
      const LEGEND_CORNERS: Record<string, string> = {
        topRight: 'top right', topLeft: 'top left', bottomRight: 'bottom right', bottomLeft: 'bottom left',
        top: 'top', bottom: 'bottom', left: 'left', right: 'right', center: 'center',
      };
      const legendJustification = LEGEND_CORNERS[extractDropdown(s.legend.justification.value)] ?? 'top right';
      const legendPositionInside = ((): [number, number] | undefined => {
        const parts = String(s.legend.positionInside.value ?? '').split(/[,;\s]+/).filter(Boolean).map(Number);
        return parts.length === 2 && parts.every(Number.isFinite) ? [parts[0], parts[1]] : undefined;
      })();

      // Read theme properties from Format Pane (set by user or by PBI Style Presets)
      const themePanelFill = extractFill(s.theme.panelFill.value, 'theme', 'panelFill');
      const themeGridColor = extractFill(s.theme.gridlineColor.value, 'theme', 'gridlineColor');
      const themeInk = extractFill(s.theme.ink.value, 'theme', 'ink');
      const themePaper = extractFill(s.theme.paper.value, 'theme', 'paper');
      const themeBaseSize = s.theme.baseSize.value;

      // Build theme: preset first, then individual pickers, then the host
      // palette (which ALWAYS wins — PBI-native colours have priority).
      // The pickers ship with the grey-theme defaults, so a picker only
      // counts as an override when it differs from those: otherwise an
      // untouched picker would silently undo the chosen preset.
      const facetColumns = s.facet.columns.value ?? 0;
      const subtitleMode = extractEnum(s.theme.subtitle.value) || 'auto';
      const titleText = String(s.theme.title.value ?? '').trim();
      const captionText = String(s.theme.caption.value ?? '').trim();
      const themePreset = extractEnum(s.theme.preset.value) || 'grey';
      const themeConfig: Record<string, any> = themePreset === 'dark'
        ? { ...themeDark(themeBaseSize) }
        : themePreset === 'minimal'
          ? { ...themeMinimal(themeBaseSize) }
          : themePreset === 'business'
            ? { ...themeBusiness(themeBaseSize) }
            : {};
      if (themePanelFill && themePanelFill !== GREY_DEFAULTS.panelFill) themeConfig.panelFill = themePanelFill;
      if (themeGridColor && themeGridColor !== GREY_DEFAULTS.gridColor) themeConfig.gridColor = themeGridColor;
      if (themeInk && themeInk !== GREY_DEFAULTS.ink) themeConfig.ink = themeInk;
      if (themePaper && themePaper !== GREY_DEFAULTS.paper) themeConfig.paper = themePaper;
      if (themeBaseSize && themeBaseSize !== 11) themeConfig.baseSize = themeBaseSize;
      const endRoom = s.theme.endRoom.value;
      if (endRoom && endRoom > 0) themeConfig.endRoom = endRoom;
      // Panel elements: only switched-off ones reach the spec (defaults on).
      if (s.theme.gridX.value === false) themeConfig.gridX = false;
      if (s.theme.gridY.value === false) themeConfig.gridY = false;
      if (s.theme.gridMinor.value === false) themeConfig.gridMinor = false;
      if (s.theme.ticks.value === false) themeConfig.ticks = false;
      // Axis lines default off: only switched-on ones reach the spec.
      if (s.theme.axisLineX.value === true) themeConfig.axisLineX = true;
      if (s.theme.axisLineY.value === true) themeConfig.axisLineY = true;
      // Axis text: 0 keeps the size the font size (or the preset) gives.
      const axisTextSize = Number(s.theme.axisTextSize.value);
      if (axisTextSize > 0) themeConfig.axisTextSize = axisTextSize;
      // 3 is the pane default: it counts only when the report writes it
      // (the Business charts preset brings its own gap).
      const axisTextPadding = Number(s.theme.axisTextPadding.value);
      if (Number.isFinite(axisTextPadding) && (axisTextPadding !== 3 || isSet(rawObjects, 'theme', 'axisTextPadding'))) {
        themeConfig.axisTextPadding = axisTextPadding;
      } else if (themePreset === 'business') {
        // Business charts: the axis labels keep the gap the values keep off their
        // columns, half the digit height of the value font (a text
        // layer's size, else the axis text, which line end values use).
        const valueSize = businessValueFontSize(layers, themeConfig.axisTextSize);
        if (valueSize > 0) themeConfig.axisTextPadding = Math.round(valueSize * VALUE_GAP_EM * 100) / 100;
      }
      if (s.theme.axisGroupLines.value === true) themeConfig.axisGroupLines = true;
      // A report that switches off what the preset switched on.
      if (rawObjects.theme?.axisGroupLines === false) themeConfig.axisGroupLines = false;
      if (rawObjects.theme?.axisLineX === false) themeConfig.axisLineX = false;
      const fontFamily = String(s.theme.fontFamily.value ?? '').trim();
      if (fontFamily) themeConfig.fontFamily = fontFamily;
      if (isHighContrast) themeConfig.isHighContrast = true;
      // Host palette ALWAYS overrides — PBI-native colors have priority
      if (hostPalette.length > 0) themeConfig.colorPalette = hostPalette;

      // Field wells carry internal keys (yRaw1, y1, x); the description and
      // the generated code must name what the user sees in the wells — and
      // the code editor maps those names back on apply.
      const fieldLabels = {
        ...(xLabel && { x: xLabel }),
        ...(yLabel && { y: yLabel }),
        ...(seriesName && { color: seriesName }),
        ...(sizeDisplayName && { size: sizeDisplayName }),
        ...(labelFieldName && { label: labelFieldName }),
        ...(fillFieldName && { fill: fillFieldName }),
        ...(!fillFieldName && fillMeasure && { fill: fillMeasure.source.displayName }),
        ...(patternFieldName && { pattern: patternFieldName }),
        ...(!patternFieldName && patternMeasure && { pattern: patternMeasure.source.displayName }),
        ...(facetFieldName && { facetCol: facetFieldName }),
      };

      // Business charts: which axis carries the values — y for columns and lines, x
      // for bars (numbers along x, categories down y); none for a scatter.
      const layerYs = layers.map(l => l.aes?.y).filter((f): f is string => typeof f === 'string');
      const xHoldsValues = holdsNumbers(data, aesMapping.x);
      const yHoldsValues = layerYs.some(f => holdsNumbers(data, f));
      const valueAxis: 'x' | 'y' | undefined = !business ? undefined
        : yHoldsValues && !xHoldsValues ? 'y' : xHoldsValues && !yHoldsValues ? 'x' : undefined;

      const liveSpec: PlotSpec = {
          data,
          aes: aesMapping,
          layers,
          ...(titleText && { title: titleText }),
          ...(captionText && { caption: captionText }),
          ...(subtitleMode !== 'off' && { subtitle: subtitleMode as 'auto' | 'always' }),
          ...(isTruncated && { truncation: { shown: data.length } }),
          ...(s.theme.warnAggregated.value && { warnAggregated: true }),
          sourceRows: {
            identified: sourceRowsIdentified,
            ...(yFieldName === '__count' && { counted: true }),
          },
          ...(s.theme.showCode.value && { showCode: true }),
          ...((): { codeSyntax?: 'ggplot2' | 'ggpbir' } => {
            const syntax = extractEnum(s.theme.codeSyntax.value);
            return syntax === 'ggplot2' || syntax === 'ggpbir' ? { codeSyntax: syntax } : {};
          })(),
          // Axis numbers and month names follow the report language, not
          // the JavaScript default: "1.234,5" and "Mär" in a German report.
          format: {
            ...(this.host.locale && { locale: this.host.locale }),
            ...(currencyCode && { currency: currencyCode }),
            ...((): { bigMark?: string } => {
              // Business charts: "1 040" — a space between thousands until the report sets one.
              const mark = BIG_MARKS[business && !isSet(rawObjects, 'theme', 'bigMark') ? 'space' : extractEnum(s.theme.bigMark.value)];
              return mark !== undefined ? { bigMark: mark } : {};
            })(),
          },
          fieldLabels,
          ...((): { scales?: PlotSpec['scales'] } => {
            // Only what differs from the pane defaults reaches the spec, so
            // the generated code stays as short as the chart is plain.
            const axisExtras = (card: typeof s.scaleX | typeof s.scaleY, objectName: string) => {
              const unit = extractDropdown(card.labelUnit.value);
              const suffix = extractDropdown(card.unitSuffix.value);
              // Empty picker = theme colour.
              const color = extractFill(card.labelColor.value, objectName, 'labelColor');
              const breaks = String(card.dateBreaks.value ?? '').trim();
              return {
                ...(unit && unit !== 'none' && { labelUnit: unit as import('./types').AxisScaleConfig['labelUnit'] }),
                // 'short' is the default — only the other two reach the spec.
                ...((suffix === 'shortSpace' || suffix === 'locale') && { unitSuffix: suffix as 'shortSpace' | 'locale' }),
                ...(color && { labelColor: color }),
                ...(breaks && { dateBreaks: breaks }),
                // On is the default; only off (element_blank) reaches the spec.
                // Business charts (IBCS SI 3.1): no numbers on the value axis — the values
                // stand at the data, or the chart shows a shape, not
                // readings. Off until the report sets them.
                ...((card.showLabels.value === false
                  || (valueAxis === objectName.slice(-1).toLowerCase() && !isSet(rawObjects, objectName, 'showLabels')))
                  && { showLabels: false }),
                // Off is the default; on is ggplot2's limits = rev.
                ...(card.reverse.value === true && { reverse: true }),
                // Auto (the breaks decide) stays out of the spec.
                ...(/^\d$/.test(extractDropdown(card.labelDecimals.value)) && { labelDecimals: Number(extractDropdown(card.labelDecimals.value)) }),
              };
            };
            // Min / Max (ggplot2 limits): numbers only, so a date axis
            // (Date values or a Time scale type) ignores them.
            const limitsOf = (card: typeof s.scaleX | typeof s.scaleY, field: string | undefined, type?: ScaleType) => {
              const onDates = type === 'time' || (!!field && data.some(d => d[field] instanceof Date));
              if (onDates) return {};
              // Business charts: the value axis starts at zero until the report sets Min or Max.
              const objectName = card === s.scaleX ? 'scaleX' : 'scaleY';
              if (valueAxis === objectName.slice(-1).toLowerCase() && (type === undefined || type === 'linear')
                && !isSet(rawObjects, objectName, 'min') && !isSet(rawObjects, objectName, 'max')) {
                return businessZeroLimit(data, objectName === 'scaleY' ? layerYs : aesMapping.x ? [aesMapping.x] : []);
              }
              return resolveLimits(parseScaleLimit(card.min.value), parseScaleLimit(card.max.value));
            };
            const x = {
              ...(scaleX && { type: scaleX }),
              ...limitsOf(s.scaleX, aesMapping.x, scaleX),
              ...(labelFormatX && { labels: labelFormatX }),
              ...(dateFormatX && { dateLabels: dateFormatX }),
              ...axisExtras(s.scaleX, 'scaleX'),
              ...((): { expand?: 'halfStep' | 'none' } => {
                const expand = extractDropdown(s.scaleX.expand.value);
                return expand === 'halfStep' || expand === 'none' ? { expand } : {};
              })(),
              ...(extractDropdown(s.scaleX.dateLabelPosition.value) === 'period' && { dateLabelPosition: 'period' as const }),
              ...(extractDropdown(s.scaleX.dateLabelPosition.value) === 'periodMonths' && { dateLabelPosition: 'periodMonths' as const }),
              ...(extractDropdown(s.scaleX.position.value) === 'top' && { position: 'top' as const }),
              // Business charts: a date axis reads months over years, each year at its line.
              ...(business && businessDateAxis(rawObjects, data, aesMapping.x)),
            };
            const y = {
              ...(scaleY && { type: scaleY }),
              ...limitsOf(s.scaleY, aesMapping.y, scaleY),
              ...(labelFormatY && { labels: labelFormatY }),
              ...(dateFormatY && { dateLabels: dateFormatY }),
              ...axisExtras(s.scaleY, 'scaleY'),
              ...(extractDropdown(s.scaleY.position.value) === 'right' && { position: 'right' as const }),
            };
            const hasX = Object.keys(x).length > 0;
            const hasY = Object.keys(y).length > 0;
            // scale_colour_manual / scale_fill_manual from the scale cards.
            const colorValues = parseManualValues(String(s.scaleColor.values.value ?? ''));
            const fillValues = parseManualValues(String(s.scaleFill.values.value ?? ''));
            // scale_pattern_manual (ggpattern) from the Pattern scale card.
            const patternValues = parseManualValues(String(s.scalePattern.values.value ?? ''));
            return hasX || hasY || colorValues || fillValues || patternValues
              ? { scales: {
                  ...(hasX && { x }),
                  ...(hasY && { y }),
                  ...(colorValues && { color: { values: colorValues } }),
                  ...(fillValues && { fill: { values: fillValues } }),
                  ...(patternValues && { pattern: { values: patternValues } }),
                } }
              : {};
          })(),
          xLabel,
          yLabel,
          showLegend,
          ...(legendPosition !== 'right' && { legendPosition }),
          ...(legendPosition === 'inside' && { legendJustification }),
          ...(legendPosition === 'inside' && legendPositionInside && { legendPositionInside }),
          // guide_legend(nrow, ncol, byrow, reverse); 0 rows / columns = automatic.
          ...((s.legend.nrow.value ?? 0) >= 1 && { legendNrow: Math.floor(s.legend.nrow.value) }),
          ...((s.legend.ncol.value ?? 0) >= 1 && { legendNcol: Math.floor(s.legend.ncol.value) }),
          ...(s.legend.byrow.value && { legendByrow: true }),
          // Business charts: the legend in stacking order, top segment first, until set.
          ...((s.legend.reverse.value || (business && !isSet(rawObjects, 'legend', 'reverse'))) && { legendReverse: true }),
          ...(s.legend.endNamesAlways.value && { endLegendMode: 'always' as const }),
          // A legend label naming a field ('{Plan basis}') finds it by the
          // name in the well, not the converter's key (tooltip1).
          dataFieldNames: fieldNames,
          tooltipService: this.host.tooltipService && {
            ...withFieldNames(this.host.tooltipService, fieldNames),
            extraFields: tooltipFieldKeys,
          },
          ...(!s.theme.tooltips.value && { tooltip: { enabled: false } }),
          ...(s.highlight.enabled.value && String(s.highlight.values.value ?? '').trim() !== '' && colorFieldName ? (() => {
            const wanted = String(s.highlight.values.value ?? '')
              .split(',').map(v => v.trim()).filter(Boolean);
            const unhlColor = extractFill(s.highlight.color.value, 'highlight', 'color') || '#BEBEBE';
            return {
              highlight: {
                filter: (row: DataPoint) => wanted.includes(String(row[colorFieldName])),
                color: unhlColor,
              },
            };
          })() : {}),
          selection: {
            // Dashboards (and other hosts) may forbid interaction: then a
            // click must not select, dim or open menus.
            enabled: this.host.hostCapabilities?.allowInteractions !== false,
            selectionManager: this.selectionManager,
            style: extractEnum(s.selection.style.value) === 'grey' ? 'grey' : 'fade',
            alpha: s.selection.alpha.value,
          },
          theme: themeConfig,
          // Power BI has ONE facet well, so the faithful translation is
          // facet_wrap (roughly square grid) — facet_col would line every
          // level up in a single row, squeezing each panel to a sliver.
          ...(facetFieldName && {
            facet: {
              wrap: facetFieldName,
              ...(facetColumns > 0 && { ncol: facetColumns }),
              ...(s.facet.freeX.value && { freeX: true }),
              ...(s.facet.freeY.value && { freeY: true }),
              ...((): { heights?: number[] } => {
                const heights = parseHeights(s.facet.heights.value);
                return heights ? { heights } : {};
              })(),
              ...((): { widths?: number[] } => {
                const widths = parseHeights(s.facet.widths.value);
                return widths ? { widths } : {};
              })(),
              ...(s.facet.strips.value === false && { strips: false }),
              ...((): { rowAxes?: string[] } => {
                const rowAxes = parseRowAxesText(s.facet.rowAxes.value);
                return rowAxes ? { rowAxes } : {};
              })(),
            },
          }),
          width: options.viewport.width,
          height: options.viewport.height,
      };

      // An edit applied through the debug view rides on top of the live
      // spec: data, services and viewport stay live, the declarative story
      // comes from the edited code. Session-only — nothing is persisted.
      // "Edit" in the visual's options menu (advanced edit mode) opens the
      // editor in focus mode — the same door Deneb uses. While the host
      // says editMode Advanced, the overlay shows regardless of the pane
      // toggle; leaving focus mode hands control back to the pane.
      const advancedEdit = (options as { editMode?: number }).editMode === 1;
      if (advancedEdit && !liveSpec.showCode) liveSpec.showCode = true;

      // Both dialects funnel into the same CodePatch; which parser reads
      // the editor's text follows the pane's syntax switch.
      const parseDialect = liveSpec.codeSyntax === 'ggplot2' ? parseR : parseCode;

      // The ggpbir dialect shows the report file itself: wells and pane
      // state, rendered here because a PlotSpec carries neither. Its
      // apply path is pure persistence — no overlay, no spec merge.
      const isGgpbir = liveSpec.codeSyntax === 'ggpbir';
      let ggpbirCtx: GgpbirContext | undefined;
      if (isGgpbir && liveSpec.showCode) {
        
        const wells: GgpbirContext['wells'] = {};
        for (const column of dataView.metadata.columns ?? []) {
          for (const role of Object.keys(column.roles ?? {})) {
            (wells[role] ??= []).push({
              displayName: column.displayName,
              queryRef: column.queryName,
            });
          }
        }
        ggpbirCtx = {
          visualType: 'ggpbiGrammarOfGraphics',
          wells,
          objects: this.settingsToObjects(),
        };
        liveSpec.codeTextOverride = ggpbirText(ggpbirCtx);
      }

      let spec = liveSpec;
      if (this.appliedPatch !== undefined) {
        const merged = applyCodeEdit(liveSpec, this.appliedPatch, fieldLabels);
        // The pane may have caught up with the edit (apply writes the
        // expressible parts back as properties). Once the pane-built
        // spec says the same thing, the overlay has nothing left to
        // add and dissolves — editor and pane are one state again.
        if (specToCode(merged, fieldLabels) === specToCode(liveSpec, fieldLabels)) {
          this.appliedPatch = undefined;
        } else {
          spec = merged;
          spec.showCode = liveSpec.showCode; // the toggle stays the pane's call
        }
      }
      if (spec.showCode) {
        const applyChartDialect = (text: string): string | null => {
          // `=== false` rather than truthiness: the visual's tsconfig has
          // strict off, and only literal comparison narrows the union there.
          const parsed = parseDialect(text);
          if (parsed.ok === false) return `Line ${parsed.line}: ${parsed.error}`;
          this.appliedPatch = parsed.patch;
          // The pane is the durable home: everything it can express is
          // persisted as properties. The overlay covers the rest (and
          // the gap until the host echoes the new values back).
          const merged = applyCodeEdit(liveSpec, parsed.patch, fieldLabels);
          // A pristine settings model supplies the defaults deleted lines
          // revert to — deletion is a write like any other, so nothing
          // snaps back when the overlay closes.
          const paneDefaults = this.settingsToObjects(new GgpbiFormattingSettings());
          const writeback = computePaneWriteback(parsed.patch, liveSpec, merged, paneDefaults);
          if (writeback.instances.length > 0) {
            try {
              this.host.persistProperties({ merge: writeback.instances as any });
            } catch {
              // A host without persistence (tests, some embeds) still
              // gets the session overlay.
            }
          }
          this.rerender();
          return null;
        };

        // ggpbir edits ARE pane state: validate, diff, persist. The chart
        // follows when the host echoes the new values back.
        const applyGgpbir = (text: string): string | null => {
          const ctx = ggpbirCtx!;
          const parsed = parseGgpbir(text);
          if (parsed.ok === false) return `Line ${parsed.line}: ${parsed.error}`;
          if (!ggpbirReadOnlyMatches(parsed.raw, ctx)) {
            return 'The greyed sections (visualType, query) are read-only — fields are bound in the wells.';
          }
          const known = new Map<string, Set<string>>();
          for (const card of this.formattingSettings.cards) {
            const cardName = (card as { name?: string }).name;
            if (!cardName) continue;
            const slices = [
              ...((card as { slices?: unknown[] }).slices ?? []),
              ...((card as { groups?: Array<{ slices?: unknown[] }> }).groups ?? [])
                .flatMap(g => g.slices ?? []),
            ] as Array<{ name?: string }>;
            known.set(cardName, new Set(slices.map(sl => sl.name).filter(Boolean) as string[]));
          }
          const instances: Array<{ objectName: string; selector: null; properties: Record<string, unknown> }> = [];
          for (const [objectName, properties] of Object.entries(parsed.objects)) {
            const vocabulary = known.get(objectName);
            if (!vocabulary) return `unknown object "${objectName}"`;
            const changed: Record<string, unknown> = {};
            for (const [prop, value] of Object.entries(properties)) {
              if (!vocabulary.has(prop)) return `unknown property "${objectName}.${prop}"`;
              if (ctx.objects[objectName]?.[prop] === value) continue;
              changed[prop] =
                typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value)
                  ? { solid: { color: value } }
                  : value;
            }
            if (Object.keys(changed).length > 0) {
              instances.push({ objectName, selector: null, properties: changed });
            }
          }
          if (instances.length > 0) {
            try {
              this.host.persistProperties({ merge: instances as any });
            } catch {
              return 'this host cannot persist properties — ggpbir edits need Power BI';
            }
          }
          this.rerender();
          return null;
        };

        // The bound well fields, for autocomplete: only what exists can
        // be named in aes() — the suggestions teach the well boundary.
        const boundFields = [...new Set(
          (dataView.metadata.columns ?? []).map(column => column.displayName),
        )];

        spec.codeEdit = {
          edited: this.appliedPatch !== undefined,
          vimDefault: s.theme.vimMode.value === true,
          fields: boundFields,
          onApply: isGgpbir ? applyGgpbir : applyChartDialect,
          // The header's ✕ — the overlay is a pane toggle, so closing it
          // is a pane write like any other. In advanced edit mode there is
          // no ✕: the editor IS the focus view; leave it via the host.
          ...(advancedEdit ? {} : {
            // Closing hides the editor, nothing more — what was applied
            // stays applied. There is no reset after apply.
            onClose: () => {
              this.persistThemeProperty('showCode', false);
              (s.theme.showCode as { value: boolean }).value = false;
              this.rerender();
            },
          }),
          onSyntaxChange: (syntax) => {
            // Purely a change of representation: the applied state stays,
            // the next render projects it into the chosen language.
            this.persistThemeProperty('codeSyntax', syntax);
            (s.theme.codeSyntax as { value: unknown }).value = syntax;
            this.rerender();
          },
          onVimChange: (on) => {
            this.persistThemeProperty('vimMode', on);
            (s.theme.vimMode as { value: boolean }).value = on;
          },
        };
      }

      // Advanced edit renders as a split view, the Deneb way: the editor
      // docked left, the chart in the remaining width right. In the
      // report the editor stays the light overlay it always was.
      let renderTarget: HTMLElement = this.container;
      if (advancedEdit && spec.showCode && spec.codeEdit) {
        const viewportWidth = options.viewport.width;
        // An even split: editor and chart share the window half and half.
        const dockWidth = Math.round(viewportWidth / 2);
        this.container.replaceChildren();
        const split = document.createElement('div');
        split.style.cssText = 'display:flex;align-items:stretch;width:100%;height:100%;overflow:hidden';
        const dockHost = document.createElement('div');
        dockHost.style.cssText = `flex:0 0 ${dockWidth}px;height:100%;overflow:hidden;display:flex`;
        const chartHost = document.createElement('div');
        chartHost.style.cssText = 'flex:1 1 auto;height:100%;position:relative;overflow:hidden';
        split.appendChild(dockHost);
        split.appendChild(chartHost);
        this.container.appendChild(split);
        spec.codeEdit.dockHost = dockHost;
        spec.width = Math.max(120, viewportWidth - dockWidth);
        renderTarget = chartHost;
      }

      const rendered = renderWithState(renderTarget, spec);

      // Re-apply an existing cross-filter selection after the re-render —
      // otherwise resize/format changes drop the highlight while the report
      // stays filtered by an invisible selection.
      this.lastSelection = rendered.selection;
      this.lastData = data;
      if (rendered.selection && this.selectionManager.hasSelection?.()) {
        this.applyManagerSelection(this.selectionManager.getSelectionIds() as any[]);
      }

      // Signal render complete — enables PDF/PPT export
      this.events.renderingFinished(options);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.container.replaceChildren();
      this.container.appendChild(createErrorPage(msg));
      this.events.renderingFailed(options, msg);
    }
  }

  /**
   * FormattingModel API: return the formatting model for the Format Pane.
   * Replaces the old enumerateObjectInstances() method.
   */
  public getFormattingModel(): powerbi.visuals.FormattingModel {
    return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
  }

  public destroy(): void {
    this.container.replaceChildren();
  }
}
