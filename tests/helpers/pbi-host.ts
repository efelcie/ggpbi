/**
 * A minimal Power BI host for driving the real `Visual` class in tests.
 *
 * The library tests render PlotSpecs directly; this harness goes one door
 * further out — a DataView with role-tagged columns and Format Pane
 * objects, exactly what the host hands to `update()`. Bugs that live in
 * the translation (which settings reach the spec, how rows are shaped)
 * only show up here.
 */
import { Visual } from '../../src/pbi-visual';

/** One category column: display name, data role, values per row. */
export interface HarnessCategory {
  name: string;
  role: string;
  values: unknown[];
}

/** One measure column in the Y well (or another value role). */
export interface HarnessMeasure {
  name: string;
  role?: string;
  values: Array<number | null>;
  /** Series group (a value of the Color field) when Color arrives as grouped series. */
  group?: string;
}

export interface HarnessUpdate {
  categories: HarnessCategory[];
  measures: HarnessMeasure[];
  /** dataView.metadata.objects — what the host resolved from the report. */
  objects?: Record<string, Record<string, unknown>>;
  width?: number;
  height?: number;
  locale?: string;
  /** Selection-id keys the host reports as already selected (a bookmark, a re-render). */
  selected?: string[];
  /** hostCapabilities.allowInteractions — false on dashboards. Default: true. */
  allowInteractions?: boolean;
  /** Color field name when measures carry `group` (Power BI series grouping). */
  seriesField?: string;
  /** Collects every tooltipService.show call, when given. */
  tooltips?: unknown[];
}

/** Build the host stub. Selection ids are plain objects with a key. */
export function createHost(locale = 'en-US', selected: string[] = [], allowInteractions = true, tooltips?: unknown[]) {
  let idCounter = 0;
  // Ids record the series they were built with, so tests can tell a
  // category-only id from a category × series one.
  let series: unknown;
  const builder = {
    withCategory() { return builder; },
    withMeasure() { return builder; },
    withSeries(_values: unknown, group: { name?: unknown }) { series = group?.name; return builder; },
    createSelectionId() {
      const key = `id-${idCounter++}` + (series !== undefined ? `|${String(series)}` : '');
      series = undefined;
      return { getKey: () => key, equals: (o: { getKey(): string }) => o?.getKey?.() === key };
    },
  };
  return {
    locale,
    hostCapabilities: { allowInteractions },
    eventService: {
      renderingStarted() {},
      renderingFinished() {},
      renderingFailed() {},
    },
    createSelectionManager: () => ({
      registerOnSelectCallback() {},
      hasSelection: () => selected.length > 0,
      getSelectionIds: () => selected.map(key => ({ getKey: () => key })),
      select: () => Promise.resolve([]),
      clear: () => Promise.resolve(),
      showContextMenu: () => Promise.resolve(),
    }),
    createSelectionIdBuilder: () => builder,
    colorPalette: {
      getColor: () => ({ value: '#118DFF' }),
      isHighContrast: false,
    },
    tooltipService: {
      enabled: () => false,
      show(options: unknown) { tooltips?.push(options); },
      move() {},
      hide() {},
    },
    persistProperties() {},
  };
}

/** Construct a Visual in a fresh container and run one update. */
export function renderVisual(update: HarnessUpdate): { container: HTMLElement; visual: Visual } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const host = createHost(update.locale, update.selected, update.allowInteractions ?? true, update.tooltips);
  const visual = new Visual({ element: container, host } as any);
  const columns = [
    ...update.categories.map(c => ({ displayName: c.name, queryName: c.name, roles: { [c.role]: true } })),
    ...update.measures.map(m => ({
      displayName: m.name, queryName: m.name, roles: { [m.role ?? 'y']: true }, isMeasure: true,
    })),
  ];
  const dataView = {
    metadata: { columns, objects: update.objects ?? {} },
    categorical: {
      categories: update.categories.map(c => ({
        source: { displayName: c.name, queryName: c.name, roles: { [c.role]: true } },
        values: c.values,
      })),
      values: groupedValues(update),
    },
  };
  visual.update({
    dataViews: [dataView],
    viewport: { width: update.width ?? 640, height: update.height ?? 480 },
    type: 2,
  } as any);
  return { container, visual };
}

/** PBIR literal encodings, as Power BI resolves them into dataView objects. */
export const solid = (color: unknown) => ({ solid: { color } });

/** categorical.values, with Power BI's series grouping when measures carry a group. */
function groupedValues(update: HarnessUpdate) {
  const cols = update.measures.map(m => ({
    source: {
      displayName: m.name, queryName: m.name, roles: { [m.role ?? 'y']: true },
      ...(m.group !== undefined && { groupName: m.group }),
    },
    values: m.values,
  }));
  if (!update.seriesField) return Object.assign(cols, {});
  const names = [...new Set(update.measures.map(m => m.group))];
  return Object.assign(cols, {
    source: { displayName: update.seriesField, queryName: update.seriesField, roles: { color: true } },
    grouped: () => names.map(name => ({ name, values: cols.filter(c => c.source.groupName === name) })),
  });
}
