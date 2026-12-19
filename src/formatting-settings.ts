/**
 * FormattingModel Settings — GoG vocabulary for Power BI Format Pane.
 *
 * Layer 1–3: CompositeCards with collapsible groups for native PBI feel.
 * Conditional visibility: slices/groups appear based on geom type selection.
 * Other cards: SimpleCards for scales, legend, theme, histogram, smooth.
 */

import { formattingSettings } from 'powerbi-visuals-utils-formattingmodel';

// --- Geom-type sets for conditional visibility ---

/** Geom types that support point-specific settings (shape, fill, stroke). */
const POINT_GEOMS = new Set(['point', 'pointrange', 'auto']);
/** Geom types that support line-specific settings (cap, join, arrows). */
const LINE_GEOMS = new Set(['line', 'area', 'smooth', 'segment', 'auto']);
/** Geom types that support bar-specific settings (alignment, orientation). */
const BAR_GEOMS = new Set(['bar', 'col', 'histogram', 'auto']);
/** Layer types that draw the pattern aesthetic (auto may resolve to a bar). */
const PATTERN_LAYER_TYPES = new Set(['bar', 'col', 'crossbar', 'auto']);

// --- Layer Card Factory ---

/** Default geom types per layer for a useful out-of-the-box combo. */
const LAYER_DEFAULTS: { type: string; enabled: boolean }[] = [
  { type: 'auto', enabled: true },
  { type: 'line', enabled: false },
  { type: 'point', enabled: false },
  // Layers 4 to 6 have no card until a report file switches them on.
  { type: 'line', enabled: false },
  { type: 'line', enabled: false },
  { type: 'line', enabled: false },
];

/** Layers a report can hold (capabilities.json: layer1 … layer6). */
export const LAYER_COUNT = LAYER_DEFAULTS.length;
/** Layers the Format Pane always offers; the rest appear once enabled. */
export const PANE_LAYER_COUNT = 3;

function createLayerCard(index: number) {
  const def = LAYER_DEFAULTS[index];

  // --- All slice definitions (shared across groups) ---

  const enabled = new formattingSettings.ToggleSwitch({
    name: 'enabled',
    displayName: 'Active',
    value: def.enabled,
  });

  const type = new formattingSettings.AutoDropdown({
    name: 'type',
    displayName: 'Type',
    value: def.type,
  });

  const yField = new formattingSettings.AutoDropdown({
    name: 'yField',
    displayName: 'Y field',
    value: 'auto',
  });

  // The X twin of Y field: which X measure this layer takes. Auto keeps
  // the first (and leaves the extra measures to segment ends and ranges).
  const xField = new formattingSettings.AutoDropdown({
    name: 'xField',
    displayName: 'X field',
    value: 'auto',
  });

  const alpha = new formattingSettings.NumUpDown({
    name: 'alpha',
    displayName: 'Transparency',
    value: 0.85,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  const size = new formattingSettings.NumUpDown({
    name: 'size',
    displayName: 'Size',
    value: 4,
    options: {
      minValue: { value: 1, type: 0 as const },
      maxValue: { value: 40, type: 1 as const },
    },
  });

  const fill = new formattingSettings.ColorPicker({
    name: 'fill',
    displayName: 'Color',
    value: { value: '' },
  });

  const lineStyle = new formattingSettings.AutoDropdown({
    name: 'lineStyle',
    displayName: 'Line type',
    value: 'solid',
  });

  const position = new formattingSettings.AutoDropdown({
    name: 'position',
    displayName: 'Position',
    value: 'identity',
  });

  const orientation = new formattingSettings.AutoDropdown({
    name: 'orientation',
    displayName: 'Orientation',
    value: 'x',
  });

  const just = new formattingSettings.NumUpDown({
    name: 'just',
    displayName: 'Bar alignment',
    value: 0.5,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  // Bar width, ggplot2 width: a fraction of the band. Narrower bars and a
  // nudge put the actual in front of the shifted previous year.
  const width = new formattingSettings.NumUpDown({
    name: 'width',
    displayName: 'Width',
    value: 0.9,
    options: {
      minValue: { value: 0.01, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  // --- Point group slices ---

  const shape = new formattingSettings.AutoDropdown({
    name: 'shape',
    displayName: 'Shape',
    value: 'circle',
  });

  const pointFill = new formattingSettings.ColorPicker({
    name: 'pointFill',
    displayName: 'Fill color (shapes 21-25)',
    value: { value: '' },
  });

  const strokeWidth = new formattingSettings.NumUpDown({
    name: 'strokeWidth',
    displayName: 'Stroke width',
    value: 0.5,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  // --- Jitter slices (visible when position = jitter) ---

  const jitterWidth = new formattingSettings.NumUpDown({
    name: 'jitterWidth',
    displayName: 'Jitter width',
    value: 0.4,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 2, type: 1 as const },
    },
  });

  const jitterHeight = new formattingSettings.NumUpDown({
    name: 'jitterHeight',
    displayName: 'Jitter height',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 2, type: 1 as const },
    },
  });

  // --- Nudge slices (visible when position = nudge) ---
  // ggplot2 position_nudge(x =, y =): category axis in category distances,
  // numeric axis in data units, time axis in days — no fixed bounds.

  const nudgeX = new formattingSettings.NumUpDown({
    name: 'nudgeX',
    displayName: 'Nudge X',
    value: 0,
  });

  const nudgeY = new formattingSettings.NumUpDown({
    name: 'nudgeY',
    displayName: 'Nudge Y',
    value: 0,
  });

  // --- Stack slice (text layers with position = stack / fill) ---
  // ggplot2 position_stack(vjust =): where in its bar segment a label
  // sits — 0 the lower edge, 0.5 the middle, 1 the upper edge.

  const stackVjust = new formattingSettings.NumUpDown({
    name: 'stackVjust',
    displayName: 'Place in segment',
    value: 1,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  // --- Line group slices ---

  const repel = new formattingSettings.ToggleSwitch({
    name: 'repel',
    displayName: 'Repel labels',
    value: false,
  });

  // Text justification, ggplot2 geom_text(hjust =, vjust =): which point
  // of the label sits on its position. Right (hjust = 1) with a nudge
  // right-aligns numbers in a table column.
  const hjust = new formattingSettings.AutoDropdown({
    name: 'hjust',
    displayName: 'Horizontal justification',
    value: 'center',
  });

  const vjust = new formattingSettings.AutoDropdown({
    name: 'vjust',
    displayName: 'Vertical justification',
    value: 'middle',
  });

  const applyHighlight = new formattingSettings.ToggleSwitch({
    name: 'applyHighlight',
    displayName: 'Apply highlight',
    value: true,
  });

  const layerFilter = new formattingSettings.AutoDropdown({
    name: 'filter',
    displayName: 'Filter rows',
    value: 'none',
  });

  const labelTemplate = new formattingSettings.TextInput({
    name: 'labelTemplate',
    displayName: 'Label template',
    value: '',
    placeholder: 'e.g. {label} {x:.1%}',
  });

  // ggplot2's constant mapped to colour, aes(colour = "Plan"): the layer's
  // own legend key, for layers that each draw a measure in a fixed colour.
  const legendLabel = new formattingSettings.TextInput({
    name: 'legendLabel',
    displayName: 'Legend label',
    value: '',
    placeholder: 'e.g. Prior year, or {field} (empty = no key)',
  });

  const lineEnd = new formattingSettings.AutoDropdown({
    name: 'lineEnd',
    displayName: 'Line cap',
    value: 'butt',
  });

  const lineJoin = new formattingSettings.AutoDropdown({
    name: 'lineJoin',
    displayName: 'Line join',
    value: 'round',
  });

  // geom_step(direction =): a line drawn as steps.
  const step = new formattingSettings.AutoDropdown({
    name: 'step',
    displayName: 'Steps',
    value: 'none',
  });

  const arrowShow = new formattingSettings.ToggleSwitch({
    name: 'arrowShow',
    displayName: 'Show arrow',
    value: false,
  });

  const arrowEnds = new formattingSettings.AutoDropdown({
    name: 'arrowEnds',
    displayName: 'Arrow position',
    value: 'last',
  });

  const arrowType = new formattingSettings.AutoDropdown({
    name: 'arrowType',
    displayName: 'Arrow type',
    value: 'open',
  });

  const arrowLength = new formattingSettings.NumUpDown({
    name: 'arrowLength',
    displayName: 'Arrow length',
    value: 8,
    options: {
      minValue: { value: 2, type: 0 as const },
      maxValue: { value: 30, type: 1 as const },
    },
  });

  const arrowAngle = new formattingSettings.NumUpDown({
    name: 'arrowAngle',
    displayName: 'Arrow angle',
    value: 30,
    options: {
      minValue: { value: 5, type: 0 as const },
      maxValue: { value: 90, type: 1 as const },
    },
  });

  // --- Direct labels and the highlighted last bar ---

  const endPoint = new formattingSettings.ToggleSwitch({
    name: 'endPoint',
    displayName: 'End point',
    value: false,
  });

  const endLabel = new formattingSettings.ToggleSwitch({
    name: 'endLabel',
    displayName: 'End label',
    value: false,
  });

  // Where the end marks go: the last point, every year end, or both.
  const endMarksAt = new formattingSettings.AutoDropdown({
    name: 'endMarksAt',
    displayName: 'Mark at',
    value: 'last',
  });

  // The layer's legend label at its last point instead of in the legend.
  const endLegend = new formattingSettings.ToggleSwitch({
    name: 'endLegend',
    displayName: 'Legend at end',
    value: false,
  });

  const lastFill = new formattingSettings.ColorPicker({
    name: 'lastFill',
    displayName: 'Last bar color',
    value: { value: '' },
  });

  // A selection shown by colour instead of fading the rest.
  const selectedFill = new formattingSettings.ColorPicker({
    name: 'selectedFill',
    displayName: 'Selected bar color',
    value: { value: '' },
  });

  // --- Pattern slices (aes(pattern), ggpattern's pattern_* arguments) ---
  // They draw only where the Pattern well hatches a bar or crossbar.

  const patternAngle = new formattingSettings.NumUpDown({
    name: 'patternAngle',
    displayName: 'Pattern angle',
    description: 'Stripe angle in degrees, counter-clockwise from horizontal (ggpattern pattern_angle). Default 45.',
    value: 45,
  });

  const patternSpacing = new formattingSettings.NumUpDown({
    name: 'patternSpacing',
    displayName: 'Pattern spacing',
    description: 'Distance between stripe centres in px (ggpattern pattern_spacing, there a fraction of the panel). Default 6.',
    value: 6,
    options: {
      minValue: { value: 2, type: 0 as const },
    },
  });

  const patternDensity = new formattingSettings.NumUpDown({
    name: 'patternDensity',
    displayName: 'Pattern density',
    description: 'Stripe width as a fraction of the spacing (ggpattern pattern_density). Default 0.35.',
    value: 0.35,
    options: {
      minValue: { value: 0.05, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  const patternColour = new formattingSettings.ColorPicker({
    name: 'patternColour',
    displayName: 'Pattern color',
    description: 'Stripe colour (ggpattern pattern_colour). Empty = the theme ink.',
    value: { value: '' },
  });

  // --- Build groups ---

  const suffix = index + 1; // 1, 2, 3 — unique per layer

  const generalGroup = new formattingSettings.Group({
    name: `general${suffix}`,
    displayName: 'General',
    slices: [type, yField, xField, legendLabel],
  });

  const appearanceGroup = new formattingSettings.Group({
    name: `appearance${suffix}`,
    displayName: 'Appearance',
    collapsible: true,
    slices: [alpha, size, fill, strokeWidth, lastFill, selectedFill, lineStyle, orientation],
  });

  const pointGroup = new formattingSettings.Group({
    name: `pointSettings${suffix}`,
    displayName: 'Point',
    collapsible: true,
    slices: [shape, pointFill],
  });

  const positionGroup = new formattingSettings.Group({
    name: `positionSettings${suffix}`,
    displayName: 'Position & Layout',
    collapsible: true,
    slices: [position, just, width, jitterWidth, jitterHeight, nudgeX, nudgeY, stackVjust, layerFilter, repel, hjust, vjust, labelTemplate, applyHighlight],
  });

  const patternGroup = new formattingSettings.Group({
    name: `patternSettings${suffix}`,
    displayName: 'Pattern',
    collapsible: true,
    slices: [patternAngle, patternSpacing, patternDensity, patternColour],
  });

  const lineGroup = new formattingSettings.Group({
    name: `lineSettings${suffix}`,
    displayName: 'Line & Arrow',
    collapsible: true,
    slices: [endPoint, endLabel, endMarksAt, endLegend, lineEnd, lineJoin, step, arrowShow, arrowEnds, arrowType, arrowLength, arrowAngle],
  });

  // --- CompositeCard with onPreProcess for conditional visibility ---

  class LayerCard extends formattingSettings.CompositeCard {
    // Expose slice references for pbi-visual.ts to read values
    enabled = enabled;
    type = type;
    yField = yField;
    xField = xField;
    alpha = alpha;
    size = size;
    fill = fill;
    lineStyle = lineStyle;
    position = position;
    orientation = orientation;
    just = just;
    width = width;
    nudgeX = nudgeX;
    nudgeY = nudgeY;
    stackVjust = stackVjust;
    shape = shape;
    pointFill = pointFill;
    strokeWidth = strokeWidth;
    jitterWidth = jitterWidth;
    jitterHeight = jitterHeight;
    repel = repel;
    hjust = hjust;
    vjust = vjust;
    applyHighlight = applyHighlight;
    layerFilter = layerFilter;
    labelTemplate = labelTemplate;
    legendLabel = legendLabel;
    lineEnd = lineEnd;
    lineJoin = lineJoin;
    step = step;
    arrowShow = arrowShow;
    arrowEnds = arrowEnds;
    arrowType = arrowType;
    arrowLength = arrowLength;
    arrowAngle = arrowAngle;
    endPoint = endPoint;
    endLabel = endLabel;
    endMarksAt = endMarksAt;
    endLegend = endLegend;
    lastFill = lastFill;
    selectedFill = selectedFill;
    patternAngle = patternAngle;
    patternSpacing = patternSpacing;
    patternDensity = patternDensity;
    patternColour = patternColour;

    name = `layer${index + 1}`;
    displayName = `Layer ${index + 1}`;
    topLevelSlice = this.enabled;

    groups = [generalGroup, appearanceGroup, pointGroup, positionGroup, patternGroup, lineGroup];

    /**
     * Conditional visibility: show/hide groups and slices based on geom type.
     * Called by FormattingSettingsService before building the formatting model.
     *
     * Also propagates the enabled/disabled state to all groups — Power BI's
     * topLevelToggle on CompositeCard does NOT automatically disable groups.
     */
    onPreProcess(): void {
      const isDisabled = !this.enabled.value;
      for (const group of this.groups) {
        group.disabled = isDisabled;
      }

      const geomType = extractEnumValue(this.type.value);

      // Point group: only for point-like geoms
      pointGroup.visible = POINT_GEOMS.has(geomType);

      // Line group: only for line-like geoms
      lineGroup.visible = LINE_GEOMS.has(geomType);

      // Arrow detail slices: only when arrowShow is true
      arrowEnds.visible = LINE_GEOMS.has(geomType) && this.arrowShow.value;
      arrowType.visible = LINE_GEOMS.has(geomType) && this.arrowShow.value;
      arrowLength.visible = LINE_GEOMS.has(geomType) && this.arrowShow.value;
      arrowAngle.visible = LINE_GEOMS.has(geomType) && this.arrowShow.value;

      // Bar alignment: only for bar-like geoms
      just.visible = BAR_GEOMS.has(geomType);

      // Orientation: only for bar-like geoms
      orientation.visible = BAR_GEOMS.has(geomType);

      // Jitter slices: only when position = jitter
      const pos = extractEnumValue(this.position.value);
      jitterWidth.visible = pos === 'jitter';
      jitterHeight.visible = pos === 'jitter';
      // Nudge slices: position = nudge, and stacked text, which moves its
      // labels after stacking (ggpp::position_stacknudge) — series names
      // beside the last column.
      const stackedText = geomType === 'text' && (pos === 'stack' || pos === 'fill');
      nudgeX.visible = pos === 'nudge' || stackedText;
      nudgeY.visible = nudgeX.visible;
      // Place in segment: text stacked on its bars (position_stack(vjust =))
      stackVjust.visible = geomType === 'text' && (pos === 'stack' || pos === 'fill');
      // Width: bar-like geoms; on a dodged text layer the dodge width
      // (position_dodge(width =)), so labels sit over their bars.
      width.visible = BAR_GEOMS.has(geomType)
        || (geomType === 'text' && (pos === 'dodge' || pos === 'dodge2'));

      // Repel labels: text geoms. The label template also names an end
      // label ("Prior year") on lines and areas.
      repel.visible = geomType === 'text';
      // Justification: text layers; repel places its labels itself.
      hjust.visible = geomType === 'text' && !this.repel.value;
      vjust.visible = hjust.visible;
      const endLabelled = (geomType === 'line' || geomType === 'area' || geomType === 'auto') && this.endLabel.value;
      labelTemplate.visible = geomType === 'text' || endLabelled;

      // End marks: lines and areas; the last bar's colour: bars.
      endPoint.visible = geomType === 'line' || geomType === 'area' || geomType === 'auto';
      endLabel.visible = endPoint.visible;
      // Steps: line layers only (geom_step is a line).
      step.visible = geomType === 'line' || geomType === 'auto';
      endMarksAt.visible = endPoint.visible && (this.endPoint.value || this.endLabel.value);
      // Needs a name: General → Legend label.
      endLegend.visible = endPoint.visible && (this.legendLabel.value ?? '').trim() !== '';
      lastFill.visible = BAR_GEOMS.has(geomType);
      selectedFill.visible = BAR_GEOMS.has(geomType);

      // Stroke width: the outline of two-tone points and of bars (a white
      // plan bar needs one).
      strokeWidth.visible = POINT_GEOMS.has(geomType) || geomType === 'bar' || geomType === 'col';

      // Pattern group: the geoms that draw aes(pattern) — bars and crossbars.
      patternGroup.visible = PATTERN_LAYER_TYPES.has(geomType);

      // Line style: relevant for line, area, smooth, point (borders)
      lineStyle.visible = LINE_GEOMS.has(geomType) || geomType === 'point'
        || geomType === 'hline' || geomType === 'vline';
    }
  }

  return new LayerCard();
}

/** Extract string value from enum/AutoDropdown value (can be string or {value: string}). */
function extractEnumValue(val: any): string {
  return typeof val === 'object' ? val?.value ?? '' : String(val ?? '');
}

/** Exported type for a single layer card instance. */
export type LayerCardInstance = ReturnType<typeof createLayerCard>;

// --- Axis slices shared by both scale cards ---

/** Fixed display unit (Power BI display units; R label_number(scale =, suffix =)). */
/**
 * Min / Max of a continuous axis, ggplot2 `limits = c(min, max)`. Text so
 * that empty means automatic; parsed by `parseScaleLimit`.
 */
const limitSlice = (name: 'min' | 'max') => new formattingSettings.TextInput({
  name,
  displayName: name === 'min' ? 'Min' : 'Max',
  description: 'ggplot2 limits = c(min, max). Empty = automatic. A number; dot or comma as decimal separator. '
    + 'The same Max in several visuals gives them the same scale. Ignored on date axes and when Min is not below Max.',
  value: '',
  placeholder: 'auto',
});

const labelUnitSlice = () => new formattingSettings.AutoDropdown({
  name: 'labelUnit',
  displayName: 'Display units',
  value: 'none',
});

/** How compact labels and display units name the unit (K/M, "7,6 M", "Mio."). */
const unitSuffixSlice = () => new formattingSettings.AutoDropdown({
  name: 'unitSuffix',
  displayName: 'Unit suffix',
  value: 'short',
});

/** Fixed decimals on every tick label (Power BI value decimal places). */
const labelDecimalsSlice = () => new formattingSettings.AutoDropdown({
  name: 'labelDecimals',
  displayName: 'Decimal places',
  value: 'auto',
});

/** Tick label colour (ggplot2 axis.text = element_text(colour =)). */
const labelColorSlice = () => new formattingSettings.ColorPicker({
  name: 'labelColor',
  displayName: 'Label color',
  value: { value: '' },
});

/**
 * Tick labels on or off. Off is ggplot2 axis.text = element_blank(): no
 * labels and no room, so stacked charts start their panels at one pixel.
 */
const showLabelsSlice = () => new formattingSettings.ToggleSwitch({
  name: 'showLabels',
  displayName: 'Show labels',
  value: true,
});

/** Categories in reverse order (ggplot2 scale_y_discrete(limits = rev)). */
const reverseSlice = () => new formattingSettings.ToggleSwitch({
  name: 'reverse',
  displayName: 'Reverse order',
  value: false,
});

/** Fixed spacing of time-axis breaks (ggplot2 date_breaks). */
const dateBreaksSlice = () => new formattingSettings.TextInput({
  name: 'dateBreaks',
  displayName: 'Date breaks',
  value: '',
  placeholder: 'e.g. 6 months',
});

// --- ScaleX Card ---

class ScaleXCard extends formattingSettings.SimpleCard {
  type = new formattingSettings.AutoDropdown({
    name: 'type',
    displayName: 'Scale type',
    value: 'auto',
  });

  label = new formattingSettings.TextInput({
    name: 'label',
    displayName: 'Axis title',
    value: '',
    placeholder: 'e.g. Month',
  });

  labelFormat = new formattingSettings.AutoDropdown({
    name: 'labelFormat',
    displayName: 'Label format',
    value: 'auto',
  });

  // Time axes need their own control: a number format cannot express
  // "Mär 2015", and the granularity a report wants is often coarser than
  // the tick spacing suggests.
  dateFormat = new formattingSettings.AutoDropdown({
    name: 'dateFormat',
    displayName: 'Date format',
    value: 'auto',
  });

  min = limitSlice('min');
  max = limitSlice('max');
  labelUnit = labelUnitSlice();
  unitSuffix = unitSuffixSlice();
  labelDecimals = labelDecimalsSlice();
  labelColor = labelColorSlice();
  showLabels = showLabelsSlice();
  reverse = reverseSlice();
  dateBreaks = dateBreaksSlice();

  /**
   * How far the axis reaches past the data (ggplot2 expand). Anything but
   * Auto ignores the geoms' room, so stacked charts map dates alike.
   */
  expand = new formattingSettings.AutoDropdown({
    name: 'expand',
    displayName: 'Expand',
    value: 'auto',
  });

  /** Which side the axis sits on (ggplot2 scale_x_discrete(position = "top")). */
  position = new formattingSettings.AutoDropdown({
    name: 'position',
    displayName: 'Position',
    value: 'bottom',
  });

  /** Time labels on the break (ggplot2) or centred over each period's data. */
  dateLabelPosition = new formattingSettings.AutoDropdown({
    name: 'dateLabelPosition',
    displayName: 'Date label position',
    value: 'break',
  });

  name = 'scaleX';
  displayName = 'X Axis';
  slices: formattingSettings.Slice[] = [
    this.type, this.min, this.max, this.label, this.position, this.labelFormat, this.labelUnit, this.unitSuffix, this.labelDecimals, this.dateFormat, this.dateBreaks,
    this.dateLabelPosition, this.labelColor, this.showLabels, this.reverse, this.expand,
  ];
}

// --- ScaleY Card ---

class ScaleYCard extends formattingSettings.SimpleCard {
  type = new formattingSettings.AutoDropdown({
    name: 'type',
    displayName: 'Scale type',
    value: 'auto',
  });

  label = new formattingSettings.TextInput({
    name: 'label',
    displayName: 'Axis title',
    value: '',
    placeholder: 'e.g. Revenue (EUR)',
  });

  labelFormat = new formattingSettings.AutoDropdown({
    name: 'labelFormat',
    displayName: 'Label format',
    value: 'auto',
  });


  dateFormat = new formattingSettings.AutoDropdown({
    name: 'dateFormat',
    displayName: 'Date format',
    value: 'auto',
  });

  min = limitSlice('min');
  max = limitSlice('max');
  labelUnit = labelUnitSlice();
  unitSuffix = unitSuffixSlice();
  labelDecimals = labelDecimalsSlice();
  labelColor = labelColorSlice();
  showLabels = showLabelsSlice();
  reverse = reverseSlice();
  dateBreaks = dateBreaksSlice();

  /** Which side the axis sits on (ggplot2 scale_y_continuous(position = "right")). */
  position = new formattingSettings.AutoDropdown({
    name: 'position',
    displayName: 'Position',
    value: 'left',
  });

  name = 'scaleY';
  displayName = 'Y Axis';
  slices: formattingSettings.Slice[] = [
    this.type, this.min, this.max, this.label, this.position, this.labelFormat, this.labelUnit, this.unitSuffix, this.labelDecimals, this.dateFormat, this.dateBreaks,
    this.labelColor, this.showLabels, this.reverse,
  ];
}

// --- Legend Card ---

// --- Discrete colour scales (scale_colour_manual / scale_fill_manual) ---

/**
 * A manual discrete colour scale: one colour per level of the mapped
 * field, by name (`pos = #2E7D32, neg = #C62828`) or in level order.
 * Empty = the report palette.
 */
class ManualScaleCard extends formattingSettings.SimpleCard {
  values: formattingSettings.TextInput;

  slices: formattingSettings.Slice[];

  constructor(
    public name: string,
    public displayName: string,
    text: { description?: string; placeholder?: string } = {},
  ) {
    super();
    this.values = new formattingSettings.TextInput({
      name: 'values',
      displayName: 'Values',
      description: text.description ?? 'Colour per level, ggplot2 scale_*_manual(values =): "pos = #2E7D32, neg = #C62828", or colours in level order. Levels without a colour are grey. Empty = report palette.',
      value: '',
      placeholder: text.placeholder ?? 'e.g. pos = #2E7D32, neg = #C62828',
    });
    this.slices = [this.values];
  }
}

class LegendCard extends formattingSettings.SimpleCard {
  show = new formattingSettings.ToggleSwitch({
    name: 'show',
    displayName: 'Show legend',
    value: true,
  });

  position = new formattingSettings.AutoDropdown({
    name: 'position',
    displayName: 'Position',
    value: 'right',
  });

  // ggplot2 legend.justification / legend.position.inside: only for a
  // legend inside the panel.
  justification = new formattingSettings.AutoDropdown({
    name: 'justification',
    displayName: 'Inside: corner',
    value: 'topRight',
  });

  positionInside = new formattingSettings.TextInput({
    name: 'positionInside',
    displayName: 'Inside: x, y',
    value: '',
    placeholder: 'e.g. 0.95, 0.9 (empty = the corner)',
  });

  // ggplot2 guide_legend(nrow =, ncol =, byrow =, reverse =): the keys
  // in a grid, and their order. 0 = automatic (a row at top/bottom, a
  // column elsewhere).
  nrow = new formattingSettings.NumUpDown({
    name: 'nrow',
    displayName: 'Rows',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 20, type: 1 as const },
    },
  });

  ncol = new formattingSettings.NumUpDown({
    name: 'ncol',
    displayName: 'Columns',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 20, type: 1 as const },
    },
  });

  byrow = new formattingSettings.ToggleSwitch({
    name: 'byrow',
    displayName: 'Fill by row',
    value: false,
  });

  reverse = new formattingSettings.ToggleSwitch({
    name: 'reverse',
    displayName: 'Reverse order',
    value: false,
  });

  // Names at the line ends: off = they go into the legend when two ends
  // lie too close to tell apart.
  endNamesAlways = new formattingSettings.ToggleSwitch({
    name: 'endNamesAlways',
    displayName: 'Line-end names always',
    value: false,
  });

  name = 'legend';
  displayName = 'Legend';
  topLevelSlice = this.show;
  slices: formattingSettings.Slice[] = [
    this.position, this.justification, this.positionInside,
    this.nrow, this.ncol, this.byrow, this.reverse, this.endNamesAlways,
  ];

  /** The inside slices only matter for a legend inside the panel. */
  updateVisibility(): void {
    const pos = typeof this.position.value === 'object'
      ? (this.position.value as { value?: string })?.value
      : this.position.value;
    const inside = pos === 'inside';
    this.justification.visible = inside;
    this.positionInside.visible = inside;
  }
}

// --- Theme Card ---

class ThemeCard extends formattingSettings.SimpleCard {
  // ggplot2 labs(title =): a line break starts a line, **bold** as in
  // ggtext, {Field} takes a field's first value (Tooltips well).
  title = new formattingSettings.TextArea({
    name: 'title',
    displayName: 'Title',
    value: '',
    placeholder: '**Sales** in mEUR',
  });

  // ggplot2 labs(caption =): the footnote at the bottom, same rules as the
  // title; long lines wrap.
  caption = new formattingSettings.TextArea({
    name: 'caption',
    displayName: 'Footnote',
    value: '',
    placeholder: '_ = YTD',
  });

  subtitle = new formattingSettings.AutoDropdown({
    name: 'subtitle',
    displayName: 'Describe the chart',
    value: 'auto',
  });

  // Defaults to on, as before. Off for charts meant to be tapped on a
  // phone, where every tap opened the Power BI tooltip; selection works
  // either way.
  tooltips = new formattingSettings.ToggleSwitch({
    name: 'tooltips',
    displayName: 'Tooltips',
    value: true,
  });

  // Defaults to on: a silently miscounted chart is worse than a notice
  // someone has to switch off once. Deliberately aggregated data is a
  // legitimate case, hence the switch.
  warnAggregated = new formattingSettings.ToggleSwitch({
    name: 'warnAggregated',
    displayName: 'Warn about aggregated rows',
    value: true,
  });

  // Stacked visuals that take turns (one per slicer choice) must draw
  // nothing while it is not their turn; the notice would show through.
  emptyNotice = new formattingSettings.ToggleSwitch({
    name: 'emptyNotice',
    displayName: 'Notice when no data',
    value: true,
  });

  // Debug aid, off by default: it overlays the chart, so it is something
  // you switch on to look at, not a display setting.
  showCode = new formattingSettings.ToggleSwitch({
    name: 'showCode',
    displayName: 'Show ggpbi code (debug)',
    value: false,
  });

  // Modal editing in the code overlay's editor. A default, not a lock:
  // Ctrl+M in the editor overrides it for the session, and a report theme
  // can set it for every ggpbi visual in the report.
  vimMode = new formattingSettings.ToggleSwitch({
    name: 'vimMode',
    displayName: 'Vim mode',
    value: false,
  });

  // Which language the code overlay speaks. Both dialects are editable;
  // ggplot2 is the one the grammar was learned from.
  codeSyntax = new formattingSettings.AutoDropdown({
    name: 'codeSyntax',
    displayName: 'Code syntax',
    value: 'ggpbi',
  });

  // ISO 4217 rather than a symbol: Intl places the symbol and spacing
  // the way the report locale expects, which "€" alone cannot express.
  currency = new formattingSettings.TextInput({
    name: 'currency',
    displayName: 'Currency code',
    value: 'EUR',
    placeholder: 'EUR, USD, CHF …',
  });

  // scales' big.mark: the group mark instead of the locale's — a narrow
  // no-break space is "1 040".
  bigMark = new formattingSettings.AutoDropdown({
    name: 'bigMark',
    displayName: 'Thousands separator',
    value: 'locale',
  });

  preset = new formattingSettings.AutoDropdown({
    name: 'preset',
    displayName: 'Preset',
    value: 'grey',
  });

  panelFill = new formattingSettings.ColorPicker({
    name: 'panelFill',
    displayName: 'Background',
    value: { value: '#EBEBEB' },
  });

  gridlineColor = new formattingSettings.ColorPicker({
    name: 'gridlineColor',
    displayName: 'Grid color',
    value: { value: '#ffffff' },
  });

  ink = new formattingSettings.ColorPicker({
    name: 'ink',
    displayName: 'Text color',
    value: { value: '#333333' },
  });

  paper = new formattingSettings.ColorPicker({
    name: 'paper',
    displayName: 'Paper color',
    value: { value: '#ffffff' },
  });

  baseSize = new formattingSettings.NumUpDown({
    name: 'baseSize',
    displayName: 'Font size',
    value: 11,
    options: {
      minValue: { value: 6, type: 0 as const },
      // 72, not 24: pages laid out at 3× device pixels (mobile layouts)
      // need a base size around 40 to read like 13 px.
      maxValue: { value: 72, type: 1 as const },
    },
  });

  // Room right of the panel for the names at the line ends; the same on
  // stacked charts keeps their time axes in line. 0 = the widest name.
  endRoom = new formattingSettings.NumUpDown({
    name: 'endRoom',
    displayName: 'Line-end room',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1000, type: 1 as const },
    },
  });

  // Panel elements, ggplot2's panel.grid.major.x / .y, panel.grid.minor
  // and axis.ticks — off reproduces a Power BI chart's sparse look.
  gridX = new formattingSettings.ToggleSwitch({
    name: 'gridX',
    displayName: 'Vertical grid lines',
    value: true,
  });

  gridY = new formattingSettings.ToggleSwitch({
    name: 'gridY',
    displayName: 'Horizontal grid lines',
    value: true,
  });

  gridMinor = new formattingSettings.ToggleSwitch({
    name: 'gridMinor',
    displayName: 'Minor grid lines',
    value: true,
  });

  ticks = new formattingSettings.ToggleSwitch({
    name: 'ticks',
    displayName: 'Tick marks',
    value: true,
  });

  // ggplot2's axis.line.x / axis.line.y: off by default, as in theme_grey().
  axisLineX = new formattingSettings.ToggleSwitch({
    name: 'axisLineX',
    displayName: 'X axis line',
    value: false,
  });

  axisLineY = new formattingSettings.ToggleSwitch({
    name: 'axisLineY',
    displayName: 'Y axis line',
    value: false,
  });

  // ggplot2's axis.text size and margin. 0 = from the font size (0.8 ×).
  axisTextSize = new formattingSettings.NumUpDown({
    name: 'axisTextSize',
    displayName: 'Axis text size',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 72, type: 1 as const },
    },
  });

  axisTextPadding = new formattingSettings.NumUpDown({
    name: 'axisTextPadding',
    displayName: 'Axis text gap',
    value: 3,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 60, type: 1 as const },
    },
  });

  // The year separator: a line before each two-line tick label.
  axisGroupLines = new formattingSettings.ToggleSwitch({
    name: 'axisGroupLines',
    displayName: 'Lines between label groups',
    value: false,
  });

  // ggplot2's base_family. Empty = Power BI's own Segoe UI stack.
  fontFamily = new formattingSettings.TextInput({
    name: 'fontFamily',
    displayName: 'Font family',
    value: '',
    placeholder: 'Segoe UI (default)',
  });

  name = 'theme';
  displayName = 'Theme';
  slices: formattingSettings.Slice[] = [
    this.title,
    this.caption,
    this.subtitle,
    this.tooltips,
    this.warnAggregated,
    this.emptyNotice,
    this.showCode,
    this.vimMode,
    this.codeSyntax,
    this.currency,
    this.bigMark,
    this.preset,
    this.panelFill,
    this.gridlineColor,
    this.ink,
    this.paper,
    this.baseSize,
    this.endRoom,
    this.fontFamily,
    this.gridX,
    this.gridY,
    this.gridMinor,
    this.ticks,
    this.axisLineX,
    this.axisLineY,
    this.axisTextSize,
    this.axisTextPadding,
    this.axisGroupLines,
  ];
}

// --- Boxplot Card ---
// Conditional visibility: notchWidth only when notch=true,
// outlier settings only when outlierShow=true.

class BoxplotCard extends formattingSettings.CompositeCard {
  coef = new formattingSettings.NumUpDown({
    name: 'coef',
    displayName: 'Whisker length (IQR ×)',
    value: 1.5,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 100, type: 1 as const },
    },
  });

  notch = new formattingSettings.ToggleSwitch({
    name: 'notch',
    displayName: 'Notch',
    value: false,
  });

  notchWidth = new formattingSettings.NumUpDown({
    name: 'notchWidth',
    displayName: 'Notch width',
    value: 0.5,
    options: {
      minValue: { value: 0.1, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  varWidth = new formattingSettings.ToggleSwitch({
    name: 'varWidth',
    displayName: 'Variable width (√n)',
    value: false,
  });

  stapleWidth = new formattingSettings.NumUpDown({
    name: 'stapleWidth',
    displayName: 'Staple width',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  fatten = new formattingSettings.NumUpDown({
    name: 'fatten',
    displayName: 'Median line thickness (×)',
    value: 2,
    options: {
      minValue: { value: 0.5, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  boxWidth = new formattingSettings.NumUpDown({
    name: 'boxWidth',
    displayName: 'Box width',
    value: 0.9,
    options: {
      minValue: { value: 0.1, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  boxFillColor = new formattingSettings.ColorPicker({
    name: 'boxFillColor',
    displayName: 'Fill color',
    value: { value: '' },
  });

  outlierShow = new formattingSettings.ToggleSwitch({
    name: 'outlierShow',
    displayName: 'Show outliers',
    value: true,
  });

  outlierSize = new formattingSettings.NumUpDown({
    name: 'outlierSize',
    displayName: 'Outlier size',
    value: 1.5,
    options: {
      minValue: { value: 0.5, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  outlierShape = new formattingSettings.AutoDropdown({
    name: 'outlierShape',
    displayName: 'Outlier shape',
    value: 'circle',
  });

  appearanceGroup = new formattingSettings.Group({
    name: 'appearance',
    displayName: 'Style',
    slices: [this.boxFillColor, this.boxWidth, this.fatten],
  });

  outlierGroup = new formattingSettings.Group({
    name: 'outliers',
    displayName: 'Outliers',
    collapsible: true,
    slices: [this.outlierShow, this.outlierSize, this.outlierShape],
  });

  statisticsGroup = new formattingSettings.Group({
    name: 'statistics',
    displayName: 'Statistics (advanced)',
    collapsible: true,
    slices: [this.coef, this.notch, this.notchWidth, this.varWidth, this.stapleWidth],
  });

  name = 'boxplot';
  displayName = 'Boxplot';
  groups = [this.appearanceGroup, this.outlierGroup, this.statisticsGroup];

  onPreProcess(): void {
    // Notch width only relevant when notch is enabled
    this.notchWidth.visible = this.notch.value;
    // Outlier detail settings only when outliers are shown
    this.outlierSize.visible = this.outlierShow.value;
    this.outlierShape.visible = this.outlierShow.value;
  }
}

// --- Histogram Card ---

class HistogramCard extends formattingSettings.SimpleCard {
  bins = new formattingSettings.NumUpDown({
    name: 'bins',
    displayName: 'Number of bins',
    value: 30,
    options: {
      minValue: { value: 1, type: 0 as const },
      maxValue: { value: 500, type: 1 as const },
    },
  });

  binwidth = new formattingSettings.NumUpDown({
    name: 'binwidth',
    displayName: 'Bin width',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1000000, type: 1 as const },
    },
  });

  boundary = new formattingSettings.NumUpDown({
    name: 'boundary',
    displayName: 'Boundary',
    value: 0,
    options: {
      minValue: { value: -1000000, type: 0 as const },
      maxValue: { value: 1000000, type: 1 as const },
    },
  });

  center = new formattingSettings.NumUpDown({
    name: 'center',
    displayName: 'Center',
    value: 0,
    options: {
      minValue: { value: -1000000, type: 0 as const },
      maxValue: { value: 1000000, type: 1 as const },
    },
  });

  closed = new formattingSettings.AutoDropdown({
    name: 'closed',
    displayName: 'Closed side',
    value: 'right',
  });

  pad = new formattingSettings.ToggleSwitch({
    name: 'pad',
    displayName: 'Pad with empty bins',
    value: false,
  });

  drop = new formattingSettings.AutoDropdown({
    name: 'drop',
    displayName: 'Drop empty bins',
    value: 'none',
  });

  histYAxis = new formattingSettings.AutoDropdown({
    name: 'histYAxis',
    displayName: 'Y-axis statistic',
    value: 'count',
  });

  histFillColor = new formattingSettings.ColorPicker({
    name: 'histFillColor',
    displayName: 'Fill color',
    value: { value: '' },
  });

  histBorderColor = new formattingSettings.ColorPicker({
    name: 'histBorderColor',
    displayName: 'Border color',
    value: { value: '' },
  });

  histBorderWidth = new formattingSettings.NumUpDown({
    name: 'histBorderWidth',
    displayName: 'Border width',
    value: 0.5,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  histBorderStyle = new formattingSettings.AutoDropdown({
    name: 'histBorderStyle',
    displayName: 'Border line type',
    value: 'solid',
  });

  histTransparency = new formattingSettings.NumUpDown({
    name: 'histTransparency',
    displayName: 'Transparency',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 100, type: 1 as const },
    },
  });

  name = 'histogram';
  displayName = 'Histogram';
  slices: formattingSettings.Slice[] = [
    this.bins,
    this.binwidth,
    this.boundary,
    this.center,
    this.closed,
    this.pad,
    this.drop,
    this.histYAxis,
    this.histFillColor,
    this.histBorderColor,
    this.histBorderWidth,
    this.histBorderStyle,
    this.histTransparency,
  ];

  onPreProcess(): void {
    // When binwidth > 0, bins is ignored (binwidth takes priority in ggplot2)
    this.bins.visible = !(this.binwidth.value > 0);
    // Center and boundary are mutually exclusive bin-alignment controls.
    this.boundary.visible = this.center.value === 0;
    this.center.visible = this.boundary.value === 0;
  }
}

// --- Smooth Card ---
// Smooth-specific parameters (ggplot2 geom_smooth / stat_smooth).

class SmoothCard extends formattingSettings.SimpleCard {
  method = new formattingSettings.AutoDropdown({
    name: 'method',
    displayName: 'Method',
    value: 'loess',
  });

  se = new formattingSettings.ToggleSwitch({
    name: 'se',
    displayName: 'Show confidence interval',
    value: true,
  });

  level = new formattingSettings.NumUpDown({
    name: 'level',
    displayName: 'Confidence level',
    value: 0.95,
    options: {
      minValue: { value: 0.5, type: 0 as const },
      maxValue: { value: 0.999, type: 1 as const },
    },
  });

  span = new formattingSettings.NumUpDown({
    name: 'span',
    displayName: 'Span (LOESS)',
    value: 0.75,
    options: {
      minValue: { value: 0.1, type: 0 as const },
      maxValue: { value: 2, type: 1 as const },
    },
  });

  n = new formattingSettings.NumUpDown({
    name: 'n',
    displayName: 'Output points',
    value: 80,
    options: {
      minValue: { value: 10, type: 0 as const },
      maxValue: { value: 500, type: 1 as const },
    },
  });

  fullrange = new formattingSettings.ToggleSwitch({
    name: 'fullrange',
    displayName: 'Full range',
    value: false,
  });

  smoothFillColor = new formattingSettings.ColorPicker({
    name: 'smoothFillColor',
    displayName: 'Ribbon color',
    value: { value: '' },
  });

  fillAlpha = new formattingSettings.NumUpDown({
    name: 'fillAlpha',
    displayName: 'Ribbon opacity',
    value: 0.4,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  lineWidth = new formattingSettings.NumUpDown({
    name: 'lineWidth',
    displayName: 'Line width',
    value: 1,
    options: {
      minValue: { value: 0.5, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  name = 'smooth';
  displayName = 'Smooth';
  slices: formattingSettings.Slice[] = [
    this.method,
    this.se,
    this.level,
    this.span,
    this.n,
    this.fullrange,
    this.smoothFillColor,
    this.fillAlpha,
    this.lineWidth,
  ];

  onPreProcess(): void {
    const m = extractEnumValue(this.method.value);
    // Confidence interval settings only when SE is shown
    this.level.visible = this.se.value;
    this.smoothFillColor.visible = this.se.value;
    this.fillAlpha.visible = this.se.value;
    // Span only relevant for LOESS
    this.span.visible = m === 'loess' || m === '';
  }
}

// --- Highlight Card (gghighlight) ---

class HighlightCard extends formattingSettings.SimpleCard {
  enabled = new formattingSettings.ToggleSwitch({
    name: 'enabled',
    displayName: 'Enabled',
    value: false,
  });

  values = new formattingSettings.TextInput({
    name: 'values',
    displayName: 'Highlight values',
    description: 'Comma-separated values of the Color field to highlight',
    value: '',
    placeholder: 'e.g. North, South',
  });

  color = new formattingSettings.ColorPicker({
    name: 'color',
    displayName: 'Unhighlighted color',
    value: { value: '#BEBEBE' },
  });

  name = 'highlight';
  displayName = 'Highlight';
  topLevelSlice = this.enabled;
  slices = [this.values, this.color];
}

// --- Selection Card (how a click shows) ---

/**
 * How a selection shows: only through alpha or colour, never through
 * added outlines or markers. Selected marks keep their own look.
 */
class SelectionCard extends formattingSettings.SimpleCard {
  style = new formattingSettings.AutoDropdown({
    name: 'style',
    displayName: 'Style',
    value: 'fade',
  });

  alpha = new formattingSettings.NumUpDown({
    name: 'alpha',
    displayName: 'Fade to',
    value: 0.3,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  name = 'selection';
  displayName = 'Selection';
  slices = [this.style, this.alpha];

  /** The fade amount only matters for the Fade style. */
  updateVisibility(): void {
    this.alpha.visible = extractEnumValue(this.style.value) !== 'grey';
  }
}

// --- Model ---

/**
 * Shared options for the two kernel-density geoms (density, violin) —
 * one card instead of two nearly identical ones.
 */
class DistributionCard extends formattingSettings.SimpleCard {
  adjust = new formattingSettings.NumUpDown({
    name: 'adjust',
    displayName: 'Smoothing (adjust)',
    value: 1,
    options: {
      minValue: { value: 0.1, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  // Density and violin keep separate trim toggles because their ggplot2
  // defaults differ (density off, violin on) — one shared toggle cannot
  // hold both defaults, and forcing the density default onto violins
  // makes their tails poke past the y domain and clip at the panel edge.
  trim = new formattingSettings.ToggleSwitch({
    name: 'trim',
    displayName: 'Trim density to data range',
    value: false,
  });

  violinTrim = new formattingSettings.ToggleSwitch({
    name: 'violinTrim',
    displayName: 'Trim violin to data range',
    value: true,
  });

  densityFill = new formattingSettings.ToggleSwitch({
    name: 'densityFill',
    displayName: 'Fill under curve',
    value: false,
  });

  fillAlpha = new formattingSettings.NumUpDown({
    name: 'fillAlpha',
    displayName: 'Fill transparency',
    value: 0.3,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 1, type: 1 as const },
    },
  });

  violinScale = new formattingSettings.AutoDropdown({
    name: 'violinScale',
    displayName: 'Violin width scaling',
    value: 'area',
  });

  name = 'distribution';
  displayName = 'Distribution (Density / Violin)';
  slices = [this.adjust, this.trim, this.violinTrim, this.densityFill, this.fillAlpha, this.violinScale];
}

/**
 * Reference lines as an overlay card rather than a layer type: they carry
 * no data, and this way they don't consume one of the three layer slots.
 * Positions accept numbers or the keywords mean/median, resolved against
 * the bound data (the "show the average" business case).
 */
class ReferenceLinesCard extends formattingSettings.SimpleCard {
  show = new formattingSettings.ToggleSwitch({
    name: 'show',
    displayName: 'Show',
    value: false,
  });

  hlineAt = new formattingSettings.TextInput({
    name: 'hlineAt',
    displayName: 'Horizontal line(s) at',
    description: "Y positions: numbers (comma-separated) or 'mean' / 'median'",
    value: '',
    placeholder: 'e.g. mean, 30',
  });

  vlineAt = new formattingSettings.TextInput({
    name: 'vlineAt',
    displayName: 'Vertical line(s) at',
    description: "X positions: numbers (comma-separated) or 'mean' / 'median'",
    value: '',
    placeholder: 'e.g. median',
  });

  lineColor = new formattingSettings.ColorPicker({
    name: 'lineColor',
    displayName: 'Line color',
    value: { value: '#E15759' },
  });

  lineStyle = new formattingSettings.AutoDropdown({
    name: 'lineStyle',
    displayName: 'Line type',
    value: 'dashed',
  });

  lineWidth = new formattingSettings.NumUpDown({
    name: 'lineWidth',
    displayName: 'Line width',
    value: 1,
    options: {
      minValue: { value: 0.5, type: 0 as const },
      maxValue: { value: 10, type: 1 as const },
    },
  });

  name = 'referenceLines';
  displayName = 'Reference Lines';
  topLevelSlice = this.show;
  slices = [this.hlineAt, this.vlineAt, this.lineColor, this.lineStyle, this.lineWidth];
}

/**
 * Facet layout. Power BI has a single Facet well, so the natural
 * translation is ggplot2's facet_wrap (a roughly square grid) rather
 * than facet_grid, which would put every level in one row.
 */
class FacetCard extends formattingSettings.SimpleCard {
  columns = new formattingSettings.NumUpDown({
    name: 'columns',
    displayName: 'Columns',
    value: 0,
    options: {
      minValue: { value: 0, type: 0 as const },
      maxValue: { value: 12, type: 1 as const },
    },
  });

  freeX = new formattingSettings.ToggleSwitch({
    name: 'freeX',
    displayName: 'Free X scale',
    value: false,
  });

  freeY = new formattingSettings.ToggleSwitch({
    name: 'freeY',
    displayName: 'Free Y scale',
    value: false,
  });

  /** Relative row heights as text ("4,1"), like patchwork's heights. */
  heights = new formattingSettings.TextInput({
    name: 'heights',
    displayName: 'Row heights',
    value: '',
    placeholder: 'e.g. 4,1',
  });

  /** Relative column widths as text ("1,1,1,3"), like patchwork's widths. */
  widths = new formattingSettings.TextInput({
    name: 'widths',
    displayName: 'Column widths',
    value: '',
    placeholder: 'e.g. 1,3',
  });

  /** Strip labels on/off (ggplot2 strip.text = element_blank()). */
  strips = new formattingSettings.ToggleSwitch({
    name: 'strips',
    displayName: 'Panel labels',
    value: true,
  });

  /** Axes per row ("xy,none"), overriding the outer-axes rule. */
  rowAxes = new formattingSettings.TextInput({
    name: 'rowAxes',
    displayName: 'Axes per row',
    value: '',
    placeholder: 'e.g. xy,none',
  });

  name = 'facet';
  displayName = 'Facets (Small Multiples)';
  slices = [this.columns, this.freeX, this.freeY, this.heights, this.widths, this.strips, this.rowAxes];
}

export class GgpbiFormattingSettings extends formattingSettings.Model {
  layer1 = createLayerCard(0);
  layer2 = createLayerCard(1);
  layer3 = createLayerCard(2);
  layer4 = createLayerCard(3);
  layer5 = createLayerCard(4);
  layer6 = createLayerCard(5);

  scaleX = new ScaleXCard();
  scaleY = new ScaleYCard();
  scaleColor = new ManualScaleCard('scaleColor', 'Color scale');
  scaleFill = new ManualScaleCard('scaleFill', 'Fill scale');
  scalePattern = new ManualScaleCard('scalePattern', 'Pattern scale', {
    description: 'Pattern per level, ggpattern scale_pattern_manual(values =): "FC = stripe, AC = none" (none, stripe, crosshatch), or patterns in level order. Levels without a pattern are plain. Empty = none, stripe, crosshatch in level order.',
    placeholder: 'e.g. FC = stripe, PL = none',
  });
  legend = new LegendCard();
  theme = new ThemeCard();
  highlight = new HighlightCard();
  selection = new SelectionCard();
  boxplot = new BoxplotCard();
  histogram = new HistogramCard();
  smooth = new SmoothCard();
  distribution = new DistributionCard();
  referenceLines = new ReferenceLinesCard();
  facet = new FacetCard();

  cards: (formattingSettings.SimpleCard | formattingSettings.CompositeCard)[] = [
    this.layer1,
    this.layer2,
    this.layer3,
    this.layer4,
    this.layer5,
    this.layer6,
    this.scaleX,
    this.scaleY,
    this.scaleColor,
    this.scaleFill,
    this.scalePattern,
    this.legend,
    this.theme,
    this.highlight,
    this.selection,
    this.boxplot,
    this.histogram,
    this.smooth,
    this.distribution,
    this.referenceLines,
    this.facet,
  ];

  /** Helper: iterate over all layer cards. */
  get layers(): LayerCardInstance[] {
    return [this.layer1, this.layer2, this.layer3, this.layer4, this.layer5, this.layer6];
  }

  /**
   * Set contextual visibility of specialized cards based on active layers.
   * Call this after populating settings from DataView.
   */
  updateCardVisibility(): void {
    const activeGeoms = new Set<string>();
    // Layers 4 to 6 come from the report file (or the code editor): the
    // pane shows their card only while they are on, so three cards stay
    // the everyday surface.
    this.layers.forEach((layer, i) => {
      layer.visible = i < PANE_LAYER_COUNT || layer.enabled.value;
    });
    for (const layer of this.layers) {
      if (layer.enabled.value) {
        activeGeoms.add(extractEnumValue(layer.type.value));
      }
    }

    // Show boxplot/histogram/smooth cards only when that geom is active
    // (or when any layer is set to 'auto', since auto could resolve to anything)
    const hasAuto = activeGeoms.has('auto') || activeGeoms.has('');
    this.boxplot.visible = hasAuto || activeGeoms.has('boxplot');
    this.histogram.visible = hasAuto || activeGeoms.has('histogram');
    this.smooth.visible = hasAuto || activeGeoms.has('smooth');
    this.distribution.visible = hasAuto || activeGeoms.has('density') || activeGeoms.has('violin');
    this.selection.updateVisibility();
    this.legend.updateVisibility();
  }

  /**
   * Refine the Format Pane once the data has resolved every layer:
   *
   * - Layer card titles show what will actually be drawn — "Layer 1 ·
   *   Auto (Bar)" for the auto choice, "Layer 2 · Line" for explicit
   *   types — so 'Auto' is never a black box.
   * - Specialized cards (Boxplot/Histogram/Smooth) only stay visible for
   *   geoms that are REALLY active after auto resolution, instead of all
   *   three whenever any layer says 'auto'.
   *
   * Call after resolving layers in update(); refines updateCardVisibility.
   */
  applyResolvedGeoms(resolved: Array<{ type: string; auto: boolean } | null>): void {
    this.layers.forEach((card, i) => {
      const r = resolved[i];
      const base = `Layer ${i + 1}`;
      if (!r) {
        card.displayName = base;
        return;
      }
      const label = GEOM_LABELS[r.type] ?? r.type;
      card.displayName = r.auto ? `${base} · Auto (${label})` : `${base} · ${label}`;
    });

    const active = new Set(resolved.filter((r): r is { type: string; auto: boolean } => r != null).map(r => r.type));
    this.boxplot.visible = active.has('boxplot');
    this.histogram.visible = active.has('histogram');
    this.smooth.visible = active.has('smooth');
    this.distribution.visible = active.has('density') || active.has('violin');

    // Density/violin-only slices follow the geoms that use them.
    this.distribution.densityFill.visible = active.has('density');
    this.distribution.fillAlpha.visible = active.has('density');
    this.distribution.violinScale.visible = active.has('violin');
  }
}

/** Display labels for resolved geom types (layer card titles). */
const GEOM_LABELS: Record<string, string> = {
  point: 'Point',
  line: 'Line',
  bar: 'Bar',
  col: 'Column',
  area: 'Area',
  text: 'Text',
  boxplot: 'Boxplot',
  histogram: 'Histogram',
  smooth: 'Smooth',
  density: 'Density',
  violin: 'Violin',
  segment: 'Segment',
  pointrange: 'Point range',
  linerange: 'Line range',
  errorbar: 'Error bar',
  crossbar: 'Crossbar',
  blank: 'Blank (scale only)',
  hline: 'Horizontal line',
  vline: 'Vertical line',
  abline: 'Reference line',
};
