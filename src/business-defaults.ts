/**
 * Try builds before the first release of the preset saved it as `ibcs`.
 * Those reports keep their look: the value reads as `business`, in the
 * chart and in the Format Pane.
 */
export function readLegacyPreset(settings: { theme: { preset: { value: unknown } } }): void {
  const { preset } = settings.theme;
  const value = preset.value as { value?: unknown } | string | undefined;
  if ((typeof value === 'object' ? value?.value : value) === 'ibcs') preset.value = 'business';
}
