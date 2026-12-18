import { describe, it, expect } from 'vitest';
import { fromDataView, getObjects, resolveColor, adjustBrightness, DEFAULT_ROLE_MAPPING, NUMBERED_ROLES, resolveLabelBinding, restoreSharedFieldAliases, resolveSoloMeasureMode, resolveReferencePositions, fieldDisplayNames, roleDataKeys, withFieldNames } from '../src/powerbi';
import type { DataView, DataViewValueColumns } from '../src/powerbi';

describe('fromDataView', () => {
  it('converts simple categorical DataView to DataPoints', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Monat' },
          values: ['Jan', 'Feb', 'Mär'],
        }],
        values: Object.assign([{
          source: { displayName: 'Umsatz' },
          values: [100, 200, 300],
        }]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv);
    expect(data).toHaveLength(3);
    expect(data[0]).toEqual({ Monat: 'Jan', Umsatz: 100 });
    expect(data[2]).toEqual({ Monat: 'Mär', Umsatz: 300 });
  });

  it('handles grouped (series) DataView', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Jahr' },
          values: ['2023', '2024'],
        }],
        values: Object.assign([
          { source: { displayName: 'Umsatz', groupName: 'Nord' }, values: [10, 20] },
          { source: { displayName: 'Umsatz', groupName: 'Süd' }, values: [30, 40] },
        ], { source: { displayName: 'Region' } }) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv);
    expect(data).toHaveLength(4);
    // Interleaved by category (preserves Power BI category sort)
    expect(data[0]).toEqual({ Jahr: '2023', Umsatz: 10, Region: 'Nord' });
    expect(data[1]).toEqual({ Jahr: '2023', Umsatz: 30, Region: 'Süd' });
    expect(data[2]).toEqual({ Jahr: '2024', Umsatz: 20, Region: 'Nord' });
    expect(data[3]).toEqual({ Jahr: '2024', Umsatz: 40, Region: 'Süd' });
  });

  it('returns empty array when no rows', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'X' },
          values: [],
        }],
      },
    };
    expect(fromDataView(dv)).toEqual([]);
  });

  it('throws when no categorical data', () => {
    expect(() => fromDataView({})).toThrow(/must have categorical data/);
  });

  it('respects fieldMapping', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Datum' },
          values: ['2024-01'],
        }],
        values: Object.assign([{
          source: { displayName: 'Betrag' },
          values: [999],
        }]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { fieldMapping: { Datum: 'x', Betrag: 'y' } });
    expect(data[0]).toEqual({ x: '2024-01', y: 999 });
  });

  it('attaches __selectionId when createSelectionId is provided', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Monat' },
          values: ['Jan', 'Feb', 'Mär'],
        }],
        values: Object.assign([{
          source: { displayName: 'Umsatz' },
          values: [100, 200, 300],
        }]) as DataViewValueColumns,
      },
    };

    const mockIds = ['id-0', 'id-1', 'id-2'];
    const data = fromDataView(dv, {
      createSelectionId: (index) => mockIds[index],
    });

    expect(data).toHaveLength(3);
    expect(data[0].__selectionId).toBe('id-0');
    expect(data[1].__selectionId).toBe('id-1');
    expect(data[2].__selectionId).toBe('id-2');
  });

  it('attaches __selectionId in grouped (series) mode', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Jahr' },
          values: ['2023', '2024'],
        }],
        values: Object.assign([
          { source: { displayName: 'Umsatz', groupName: 'Nord' }, values: [10, 20] },
          { source: { displayName: 'Umsatz', groupName: 'Süd' }, values: [30, 40] },
        ], { source: { displayName: 'Region' } }) as DataViewValueColumns,
      },
    };

    // Each row's id names its category AND its series: a click on the
    // Nord line must not select Süd's rows of the same years.
    const data = fromDataView(dv, {
      createSelectionId: (index, series) => `sel-${index}|${String(series)}`,
    });

    expect(data).toHaveLength(4);
    expect(data[0].__selectionId).toBe('sel-0|Nord');
    expect(data[1].__selectionId).toBe('sel-0|Süd');
    expect(data[2].__selectionId).toBe('sel-1|Nord');
    expect(data[3].__selectionId).toBe('sel-1|Süd');
  });

  it('does not attach __selectionId when createSelectionId is not provided', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'X' },
          values: ['a'],
        }],
        values: Object.assign([{
          source: { displayName: 'Y' },
          values: [1],
        }]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv);
    expect(data[0].__selectionId).toBeUndefined();
  });

  it('maps value columns by role using roleMapping', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Stadt' },
          values: ['Berlin', 'München'],
        }],
        values: Object.assign([{
          source: { displayName: 'Sum of Umsatz', roles: { yAxis: true } },
          values: [100, 200],
        }]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: { yAxis: 'y1' } });
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ Stadt: 'Berlin', y1: 100 });
    expect(data[1]).toEqual({ Stadt: 'München', y1: 200 });
  });

  it('maps X measure by role using roleMapping', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Category' },
          values: ['Outdoor', 'Office'],
        }],
        values: Object.assign([{
          source: { displayName: 'Share', roles: { x: true } },
          values: [0.82, 0.67],
        }]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ Category: 'Outdoor', x: 0.82 });
    expect(data[1]).toEqual({ Category: 'Office', x: 0.67 });
  });

  it('keeps detail category for row-level strip plot identity', () => {
    const dv: DataView = {
      categorical: {
        categories: [
          {
            source: { displayName: 'Category' },
            values: ['Outdoor', 'Outdoor', 'Office'],
          },
          {
            source: { displayName: 'Document ID' },
            values: ['doc-1', 'doc-2', 'doc-3'],
          },
        ],
        values: Object.assign([{
          source: { displayName: 'Share', roles: { x: true } },
          values: [0.82, 0.91, 0.67],
        }]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, {
      fieldMapping: { 'Document ID': 'detail' },
      roleMapping: DEFAULT_ROLE_MAPPING,
      numberedRoles: NUMBERED_ROLES,
    });

    expect(data).toHaveLength(3);
    expect(data[0]).toEqual({ Category: 'Outdoor', detail: 'doc-1', x: 0.82 });
    expect(data[1]).toEqual({ Category: 'Outdoor', detail: 'doc-2', x: 0.91 });
    expect(data[2]).toEqual({ Category: 'Office', detail: 'doc-3', x: 0.67 });
  });

  it('maps two Y fields to y1 and y2 via numberedRoles', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'ID' },
          values: ['A', 'B', 'C'],
        }],
        values: Object.assign([
          { source: { displayName: 'Revenue', roles: { y: true } }, values: [60, 75, 90] },
          { source: { displayName: 'Cost', roles: { y: true } }, values: [170, 180, 165] },
        ]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(3);
    expect(data[0]).toEqual({ ID: 'A', y1: 60, y2: 170 });
    expect(data[1]).toEqual({ ID: 'B', y1: 75, y2: 180 });
    expect(data[2]).toEqual({ ID: 'C', y1: 90, y2: 165 });
  });

  it('maps y, size and tooltip roles', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Country' },
          values: ['DE', 'AT'],
        }],
        values: Object.assign([
          { source: { displayName: 'Population', roles: { y: true } }, values: [83, 9] },
          { source: { displayName: 'Area', roles: { size: true } }, values: [357, 84] },
          { source: { displayName: 'HDI', roles: { tooltip: true } }, values: [0.94, 0.92] },
        ]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ Country: 'DE', y1: 83, size: 357, tooltip: 0.94 });
    expect(data[1]).toEqual({ Country: 'AT', y1: 9, size: 84, tooltip: 0.92 });
  });

  it('maps label role for text layers', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Category' },
          values: ['Outdoor', 'Office'],
        }],
        values: Object.assign([
          { source: { displayName: 'Share', roles: { x: true } }, values: [0.82, 0.67] },
          { source: { displayName: 'Firma', roles: { label: true } }, values: ['Alpha GmbH', 'Beta AG'] },
        ]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ Category: 'Outdoor', x: 0.82, label: 'Alpha GmbH' });
    expect(data[1]).toEqual({ Category: 'Office', x: 0.67, label: 'Beta AG' });
  });

  it('falls back to displayName when role has no roleMapping entry', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'X' },
          values: ['a'],
        }],
        values: Object.assign([
          { source: { displayName: 'Umsatz', roles: { unknownRole: true } }, values: [42] },
        ]) as DataViewValueColumns,
      },
    };

    // roleMapping doesn't include 'unknownRole'
    const data = fromDataView(dv, { roleMapping: { yAxis: 'y1' } });
    expect(data[0]).toEqual({ X: 'a', Umsatz: 42 });
  });

  it('maps two Y fields for combo charts (both y role)', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Month' },
          values: ['Jan', 'Feb'],
        }],
        values: Object.assign([
          { source: { displayName: 'Revenue', roles: { y: true } }, values: [100, 150] },
          { source: { displayName: 'Cost', roles: { y: true } }, values: [80, 90] },
        ]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ Month: 'Jan', y1: 100, y2: 80 });
    expect(data[1]).toEqual({ Month: 'Feb', y1: 150, y2: 90 });
  });

  it('maps Y with series grouping', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'ID' },
          values: ['P1', 'P2'],
        }],
        values: Object.assign([
          { source: { displayName: 'Y', roles: { y: true }, groupName: 'Group A' }, values: [50, 60] },
          { source: { displayName: 'Y', roles: { y: true }, groupName: 'Group B' }, values: [70, 80] },
        ], { source: { displayName: 'Category' } }) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(4);
    // Interleaved by category (ID)
    expect(data[0]).toEqual({ ID: 'P1', y1: 50, Category: 'Group A' });
    expect(data[1]).toEqual({ ID: 'P1', y1: 70, Category: 'Group B' });
    expect(data[2]).toEqual({ ID: 'P2', y1: 60, Category: 'Group A' });
    expect(data[3]).toEqual({ ID: 'P2', y1: 80, Category: 'Group B' });
  });

  it('single Y field gets numbered as y1', () => {
    const dv: DataView = {
      categorical: {
        categories: [{
          source: { displayName: 'Month' },
          values: ['Jan', 'Feb'],
        }],
        values: Object.assign([
          { source: { displayName: 'Revenue', roles: { y: true } }, values: [100, 200] },
        ]) as DataViewValueColumns,
      },
    };

    const data = fromDataView(dv, { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES });
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ Month: 'Jan', y1: 100 });
    expect(data[1]).toEqual({ Month: 'Feb', y1: 200 });
  });
});

describe('DEFAULT_ROLE_MAPPING', () => {
  it('has correct mapping for aesthetic data roles', () => {
    expect(DEFAULT_ROLE_MAPPING).toEqual({
      x: 'x',
      y: 'y',
      size: 'size',
      label: 'label',
      fill: 'fill',
      pattern: 'pattern',
      tooltip: 'tooltip',
    });
  });

  it('NUMBERED_ROLES includes y for multi-field numbering', () => {
    expect(NUMBERED_ROLES.has('y')).toBe(true);
    expect(NUMBERED_ROLES.size).toBe(1);
  });
});

describe('getObjects', () => {
  it('returns defaults when no objects set', () => {
    const objs = getObjects({});
    expect(objs.geomType).toBe('bar');
    expect(objs.alpha).toBeUndefined();
    expect(objs.scaleX).toBeUndefined();
    expect(objs.showLegend).toBeUndefined();
  });

  it('reads geom type from objects', () => {
    const objs = getObjects({
      metadata: { objects: { geom: { type: 'point' } } },
    });
    expect(objs.geomType).toBe('point');
  });

  it('reads style properties', () => {
    const objs = getObjects({
      metadata: { objects: { geomStyle: { alpha: 0.5, size: 8 } } },
    });
    expect(objs.alpha).toBe(0.5);
    expect(objs.size).toBe(8);
  });

  it('ignores "auto" scale type', () => {
    const objs = getObjects({
      metadata: { objects: { scaleX: { type: 'auto' } } },
    });
    expect(objs.scaleX).toBeUndefined();
  });

  it('reads non-auto scale type', () => {
    const objs = getObjects({
      metadata: { objects: { scaleY: { type: 'log' } } },
    });
    expect(objs.scaleY).toBe('log');
  });

  it('reads axis labels', () => {
    const objs = getObjects({
      metadata: { objects: { scaleX: { label: 'Datum' }, scaleY: { label: 'EUR' } } },
    });
    expect(objs.xLabel).toBe('Datum');
    expect(objs.yLabel).toBe('EUR');
  });

  it('reads showLegend toggle', () => {
    const objs = getObjects({
      metadata: { objects: { legend: { show: false } } },
    });
    expect(objs.showLegend).toBe(false);
  });

  it('resolves fill from solid color', () => {
    const objs = getObjects({
      metadata: { objects: { geomStyle: { fill: { solid: { color: '#ff0000' } } } } },
    });
    expect(objs.fill).toBe('#ff0000');
  });

  it('resolves fill from ThemeDataColor with palette', () => {
    const palette = ['#aaaaaa', '#bbbbbb', '#cccccc'];
    const objs = getObjects({
      metadata: { objects: { geomStyle: { fill: { ThemeDataColor: { ColorId: 1, Percent: 0 } } } } },
    }, palette);
    expect(objs.fill).toBe('#bbbbbb');
  });

  it('reads theme properties from objects', () => {
    const objs = getObjects({
      metadata: {
        objects: {
          theme: {
            panelFill: { solid: { color: '#2d2d2d' } },
            gridlineColor: { solid: { color: '#444444' } },
            ink: { solid: { color: '#e0e0e0' } },
            paper: { solid: { color: '#1a1a1a' } },
            baseSize: 14,
          },
        },
      },
    });
    expect(objs.panelFill).toBe('#2d2d2d');
    expect(objs.gridlineColor).toBe('#444444');
    expect(objs.ink).toBe('#e0e0e0');
    expect(objs.paper).toBe('#1a1a1a');
    expect(objs.baseSize).toBe(14);
  });

  it('returns undefined theme properties when not set', () => {
    const objs = getObjects({});
    expect(objs.panelFill).toBeUndefined();
    expect(objs.gridlineColor).toBeUndefined();
    expect(objs.ink).toBeUndefined();
    expect(objs.paper).toBeUndefined();
    expect(objs.baseSize).toBeUndefined();
  });
});

describe('resolveColor', () => {
  it('returns undefined for falsy input', () => {
    expect(resolveColor(null)).toBeUndefined();
    expect(resolveColor(undefined)).toBeUndefined();
    expect(resolveColor('')).toBeUndefined();
  });

  it('returns hex string as-is', () => {
    expect(resolveColor('#ff0000')).toBe('#ff0000');
  });

  it('extracts solid.color', () => {
    expect(resolveColor({ solid: { color: '#00ff00' } })).toBe('#00ff00');
  });

  it('resolves ThemeDataColor with palette', () => {
    const palette = ['#111111', '#222222', '#333333'];
    expect(resolveColor({ ThemeDataColor: { ColorId: 0, Percent: 0 } }, palette)).toBe('#111111');
    expect(resolveColor({ ThemeDataColor: { ColorId: 2, Percent: 0 } }, palette)).toBe('#333333');
  });

  it('resolves ThemeDataColor with ColorId wrapping', () => {
    const palette = ['#aaa', '#bbb'];
    expect(resolveColor({ ThemeDataColor: { ColorId: 3, Percent: 0 } }, palette)).toBe('#bbb');
  });

  it('resolves ThemeDataColor with Percent adjustment', () => {
    const palette = ['#000000'];
    const result = resolveColor({ ThemeDataColor: { ColorId: 0, Percent: 50 } }, palette);
    // 50% lighter from black → #808080 area
    expect(result).toBeDefined();
    expect(result!.startsWith('#')).toBe(true);
  });

  it('returns undefined for ThemeDataColor without palette', () => {
    expect(resolveColor({ ThemeDataColor: { ColorId: 0, Percent: 0 } })).toBeUndefined();
  });

  it('resolves nested expr.ThemeDataColor', () => {
    const palette = ['#abcdef'];
    expect(resolveColor({ expr: { ThemeDataColor: { ColorId: 0, Percent: 0 } } }, palette)).toBe('#abcdef');
  });
});

describe('adjustBrightness', () => {
  it('returns same color for 0 percent', () => {
    expect(adjustBrightness('#808080', 0)).toBe('#808080');
  });

  it('lightens with positive percent', () => {
    const result = adjustBrightness('#000000', 100);
    expect(result).toBe('#ffffff');
  });

  it('darkens with negative percent', () => {
    const result = adjustBrightness('#ffffff', -100);
    expect(result).toBe('#000000');
  });

  it('clamps within valid range', () => {
    const result = adjustBrightness('#ff0000', 50);
    // Red channel: 255 + (255-255)*0.5 = 255
    // Green: 0 + (255-0)*0.5 = 128
    // Blue: 0 + (255-0)*0.5 = 128
    expect(result).toBe('#ff8080');
  });
});

describe('resolveLabelBinding (shared Label column)', () => {
  it('remaps to the synthetic label field when the column is exclusive', () => {
    expect(resolveLabelBinding('name', ['region', undefined]))
      .toEqual({ remap: true, aesLabel: 'label' });
  });

  it('binds aes.label to the shared field when the column also serves Color/X/Detail', () => {
    expect(resolveLabelBinding('name', ['name', undefined]))
      .toEqual({ remap: false, aesLabel: 'name' });
    expect(resolveLabelBinding('name', [undefined, 'other', 'name']))
      .toEqual({ remap: false, aesLabel: 'name' });
  });

  it('no label field: nothing to remap', () => {
    expect(resolveLabelBinding(undefined, ['name'])).toEqual({ remap: false });
  });
});

describe('restoreSharedFieldAliases (dual-role category columns)', () => {
  it('copies a remapped raw-Y column back under its display name for Color', () => {
    // "Category" dragged into Y (raw category → yRaw1) AND Color.
    const rows = [
      { x: 0.1, yRaw1: 'Outdoor' },
      { x: 0.2, yRaw1: 'Kitchen' },
    ];
    restoreSharedFieldAliases(rows, { Category: 'yRaw1' }, ['Category', undefined, undefined]);
    expect(rows[0].Category).toBe('Outdoor');
    expect(rows[1].Category).toBe('Kitchen');
  });

  it('handles Detail-remapped columns and multiple bound names', () => {
    const rows = [{ detail: 'Swift', yRaw1: 'Kitchen' }];
    restoreSharedFieldAliases(
      rows,
      { Product: 'detail', Category: 'yRaw1' },
      ['Category', 'Category', 'Product'],
    );
    expect((rows[0] as any).Product).toBe('Swift');
    expect((rows[0] as any).Category).toBe('Kitchen');
  });

  it('leaves rows untouched when no bound name was remapped', () => {
    const rows = [{ x: 1, color: 'a' }];
    restoreSharedFieldAliases(rows, { Something: 'yRaw1' }, ['color', undefined]);
    expect(rows[0]).toEqual({ x: 1, color: 'a' });
  });

  it('end to end: colour aesthetic binds after aliasing (the Category crash)', () => {
    const dataView: DataView = {
      categorical: {
        categories: [
          { source: { displayName: 'Category' }, values: ['Outdoor', 'Kitchen', 'Outdoor'] },
        ],
        values: [
          {
            source: { displayName: 'Share', roles: { x: true } },
            values: [0.33, 0.07, 0.06],
          },
        ] as unknown as DataViewValueColumns,
      },
    };
    const rows = fromDataView(dataView, {
      fieldMapping: { Category: 'yRaw1' },
      roleMapping: DEFAULT_ROLE_MAPPING,
      numberedRoles: NUMBERED_ROLES,
    });
    // Before aliasing: the display name is gone — aes.color would dangle.
    expect(rows[0].Category).toBeUndefined();
    restoreSharedFieldAliases(rows, { Category: 'yRaw1' }, ['Category']);
    expect(rows.map(r => r.Category)).toEqual(['Outdoor', 'Kitchen', 'Outdoor']);
    expect(rows.map(r => r.yRaw1)).toEqual(['Outdoor', 'Kitchen', 'Outdoor']);
    expect(rows.map(r => r.x)).toEqual([0.33, 0.07, 0.06]);
  });
});

describe('resolveSoloMeasureMode (measure-only field wells)', () => {
  it('a measure in X and nothing else is x-only', () => {
    expect(resolveSoloMeasureMode({ hasCategories: false, hasValues: true, xMeasures: 1, yFields: 0 }))
      .toBe('x-only');
  });

  it('a measure in Y (or any other values-only shape) is y-only', () => {
    expect(resolveSoloMeasureMode({ hasCategories: false, hasValues: true, xMeasures: 0, yFields: 1 }))
      .toBe('y-only');
    expect(resolveSoloMeasureMode({ hasCategories: false, hasValues: true, xMeasures: 1, yFields: 1 }))
      .toBe('y-only');
  });

  it('categories present or no values: no solo mode', () => {
    expect(resolveSoloMeasureMode({ hasCategories: true, hasValues: true, xMeasures: 1, yFields: 0 }))
      .toBeNull();
    expect(resolveSoloMeasureMode({ hasCategories: false, hasValues: false, xMeasures: 0, yFields: 0 }))
      .toBeNull();
  });
});

describe('resolveReferencePositions (Reference Lines card)', () => {
  const data = [{ v: 10 }, { v: 20 }, { v: 60 }, { v: 30 }];

  it('parses a comma-separated list of numbers', () => {
    expect(resolveReferencePositions('10, 25.5', data, 'v')).toEqual([10, 25.5]);
  });

  it("resolves 'mean' against the field", () => {
    expect(resolveReferencePositions('mean', data, 'v')).toEqual([30]);
  });

  it("resolves 'median' (even count → midpoint of the two middle values)", () => {
    // sorted: 10, 20, 30, 60 → (20 + 30) / 2
    expect(resolveReferencePositions('median', data, 'v')).toEqual([25]);
  });

  it('mixes keywords and numbers, case-insensitively', () => {
    expect(resolveReferencePositions('MEAN, 5', data, 'v')).toEqual([30, 5]);
  });

  it('accepts avg/average as aliases of mean', () => {
    expect(resolveReferencePositions('avg', data, 'v')).toEqual([30]);
    expect(resolveReferencePositions('average', data, 'v')).toEqual([30]);
  });

  it('skips unparsable entries instead of failing', () => {
    expect(resolveReferencePositions('20, nonsense, , 40', data, 'v')).toEqual([20, 40]);
  });

  it('empty input or no numeric values → no lines', () => {
    expect(resolveReferencePositions('', data, 'v')).toEqual([]);
    expect(resolveReferencePositions('  ', data, 'v')).toEqual([]);
    expect(resolveReferencePositions('mean', [{ v: 'a' }] as any, 'v')).toEqual([]);
    expect(resolveReferencePositions('mean', data, undefined)).toEqual([]);
  });

  it('ignores NA rows when averaging', () => {
    const withNa = [{ v: 10 }, { v: null }, { v: 30 }, { v: NaN }];
    expect(resolveReferencePositions('mean', withNa as any, 'v')).toEqual([20]);
  });
});

describe('fieldDisplayNames (data key → field name)', () => {
  const conversion = { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES };

  it('names every key fromDataView writes', () => {
    const dv: DataView = {
      categorical: {
        categories: [
          { source: { displayName: 'wt' }, values: [2.62, 2.875] },
          { source: { displayName: 'mpg' }, values: [21, 21] },
          { source: { displayName: 'hp' }, values: [110, 110] },
          { source: { displayName: 'model' }, values: ['Mazda RX4', 'Mazda RX4 Wag'] },
        ],
        values: Object.assign([
          { source: { displayName: 'Average of qsec', roles: { y: true } }, values: [16.46, 17.02] },
          { source: { displayName: 'Sum of disp', roles: { label: true } }, values: [160, 160] },
          { source: { displayName: 'Sum of drat', roles: { tooltip: true } }, values: [3.9, 3.9] },
        ]) as DataViewValueColumns,
      },
    };
    const options = { ...conversion, fieldMapping: { mpg: 'yRaw1', hp: 'size', model: 'detail' } };
    const names = fieldDisplayNames(dv, options);
    // Every key of a converted row has a name.
    for (const key of Object.keys(fromDataView(dv, options)[0])) {
      expect(names[key], key).toBeDefined();
    }
    expect(names).toEqual({
      wt: 'wt',
      yRaw1: 'mpg',
      size: 'hp',
      detail: 'model',
      y1: 'Average of qsec',
      label: 'Sum of disp',
      tooltip: 'Sum of drat',
    });
  });

  it('names numbered X measures', () => {
    const dv: DataView = {
      categorical: {
        categories: [{ source: { displayName: 'model' }, values: ['Valiant'] }],
        values: Object.assign([
          { source: { displayName: 'Min of wt', roles: { x: true } }, values: [3.46] },
          { source: { displayName: 'Max of wt', roles: { x: true } }, values: [3.46] },
          { source: { displayName: 'Sum of mpg', roles: { y: true } }, values: [18.1] },
          { source: { displayName: 'Sum of hp', roles: { y: true } }, values: [105] },
        ]) as DataViewValueColumns,
      },
    };
    expect(fieldDisplayNames(dv, conversion)).toEqual({
      model: 'model',
      x1: 'Min of wt',
      x2: 'Max of wt',
      y1: 'Sum of mpg',
      y2: 'Sum of hp',
    });
  });

  it('names a grouped series and its measures', () => {
    // Power BI groups the values by the Color well: one column per
    // (series value × measure), the series field in values.source.
    const values = Object.assign([
      { source: { displayName: 'Average of len', roles: { y: true }, groupName: 'OJ' }, values: [13.23, 22.7] },
      { source: { displayName: 'Average of len', roles: { y: true }, groupName: 'VC' }, values: [7.98, 16.77] },
    ], { source: { displayName: 'supp' } }) as DataViewValueColumns;
    const dv: DataView = {
      categorical: {
        categories: [{ source: { displayName: 'dose' }, values: [0.5, 1] }],
        values,
      },
    };
    const names = fieldDisplayNames(dv, conversion);
    for (const key of Object.keys(fromDataView(dv, conversion)[0])) {
      expect(names[key], key).toBeDefined();
    }
    expect(names).toEqual({ dose: 'dose', supp: 'supp', y1: 'Average of len' });
  });
});

describe('roleDataKeys (the keys of one well)', () => {
  const conversion = { roleMapping: DEFAULT_ROLE_MAPPING, numberedRoles: NUMBERED_ROLES };

  it('keys the Tooltips well as fromDataView does: columns, then measures', () => {
    const dv: DataView = {
      categorical: {
        categories: [
          { source: { displayName: 'wt', roles: { x: true } }, values: [2.62, 2.875] },
          { source: { displayName: 'qsec', roles: { tooltip: true } }, values: [16.46, 17.02] },
        ],
        values: Object.assign([
          { source: { displayName: 'Sum of hp', roles: { tooltip: true } }, values: [110, 110] },
          { source: { displayName: 'Average of mpg', roles: { y: true } }, values: [21, 21] },
          { source: { displayName: 'Average of drat', roles: { tooltip: true } }, values: [3.9, 3.9] },
        ]) as DataViewValueColumns,
      },
    };
    const keys = roleDataKeys(dv, 'tooltip', conversion);
    expect(keys).toEqual(['qsec', 'tooltip1', 'tooltip2']);
    const row = fromDataView(dv, conversion)[0];
    expect(keys.map(k => row[k])).toEqual([16.46, 110, 3.9]);
  });

  it('keys a measure once when the values are grouped by a series', () => {
    // One column per (series value × measure): the tooltip measure is in
    // every group, under the same key.
    const values = Object.assign([
      { source: { displayName: 'Average of len', roles: { y: true }, groupName: 'OJ' }, values: [13.23, 22.7] },
      { source: { displayName: 'Max of len', roles: { tooltip: true }, groupName: 'OJ' }, values: [21.5, 27.3] },
      { source: { displayName: 'Average of len', roles: { y: true }, groupName: 'VC' }, values: [7.98, 16.77] },
      { source: { displayName: 'Max of len', roles: { tooltip: true }, groupName: 'VC' }, values: [11.5, 22.5] },
    ], { source: { displayName: 'supp' } }) as DataViewValueColumns;
    const dv: DataView = {
      categorical: {
        categories: [{ source: { displayName: 'dose', roles: { x: true } }, values: [0.5, 1] }],
        values,
      },
    };
    expect(roleDataKeys(dv, 'tooltip', conversion)).toEqual(['tooltip']);
    const rows = fromDataView(dv, conversion);
    expect(rows.map(r => r.tooltip)).toEqual([21.5, 11.5, 27.3, 22.5]);
  });
});

describe('withFieldNames (Power BI tooltip rows)', () => {
  function recordingService() {
    const calls: Array<[string, any]> = [];
    return {
      calls,
      enabled: () => true,
      show: (o: any) => { calls.push(['show', o]); },
      move: (o: any) => { calls.push(['move', o]); },
      hide: (o: any) => { calls.push(['hide', o]); },
    };
  }

  it('renames rows on show and move, and keeps every other option', () => {
    const service = recordingService();
    const named = withFieldNames(service, { yRaw1: 'mpg', size: 'hp' });
    const options = {
      dataItems: [
        { displayName: 'wt', value: '2.62' },
        { displayName: 'yRaw1', value: '21' },
        { displayName: 'size', value: '110' },
      ],
      coordinates: [10, 20],
      identities: [],
      isTouchEvent: false,
    };
    named.show(options);
    named.move(options);
    for (const [, shown] of service.calls) {
      expect(shown.dataItems).toEqual([
        { displayName: 'wt', value: '2.62' },
        { displayName: 'mpg', value: '21' },
        { displayName: 'hp', value: '110' },
      ]);
      expect(shown.coordinates).toEqual([10, 20]);
    }
    // The caller's options are not changed.
    expect(options.dataItems[1].displayName).toBe('yRaw1');
  });

  it('passes hide and enabled through', () => {
    const service = recordingService();
    const named = withFieldNames(service, {});
    named.hide({ isTouchEvent: false, immediately: false });
    expect(service.calls).toEqual([['hide', { isTouchEvent: false, immediately: false }]]);
    expect(named.enabled()).toBe(true);
  });
});
