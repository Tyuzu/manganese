import type { VideoFilters } from '../types';
import type { VideoEditorPanelsDeps } from './shared';
import { div, p } from '../../../components/ui/dom';

type FilterPresetConfig = {
  name: string;
  icon: string;
  values: Partial<VideoFilters>;
};

const FILTER_PRESETS: FilterPresetConfig[] = [
  {
    name: 'Normal', icon: '✨',
    values: { exposure: 100, brightness: 100, contrast: 100, saturate: 100, temperature: 0, tint: 0, highlights: 100, shadows: 100, blur: 0, sharpen: 0, grayscale: 0, sepia: 0, vignette: 0, filmGrain: 0, fade: 0 },
  },
  {
    name: 'Cinematic', icon: '🎬',
    values: { exposure: 105, brightness: 90, contrast: 130, saturate: 115, temperature: -10, tint: 5, highlights: 90, shadows: 110, blur: 0, sharpen: 10, grayscale: 0, sepia: 0, vignette: 20, filmGrain: 15, fade: 5 },
  },
  {
    name: 'Mono Noir', icon: '🎞️',
    values: { exposure: 100, brightness: 105, contrast: 140, saturate: 0, temperature: 0, tint: 0, highlights: 100, shadows: 90, blur: 0, sharpen: 15, grayscale: 100, sepia: 0, vignette: 30, filmGrain: 25, fade: 10 },
  },
  {
    name: 'Warm Vintage', icon: '🌅',
    values: { exposure: 100, brightness: 105, contrast: 105, saturate: 120, temperature: 25, tint: 10, highlights: 105, shadows: 95, blur: 0, sharpen: 0, grayscale: 0, sepia: 25, vignette: 25, filmGrain: 20, fade: 15 },
  },
];

export function renderFiltersPanel(deps: VideoEditorPanelsDeps): void {
  const { toolContainer, filters, createThumbnailPresetCard, createSliderControl, applyVideoFilters } = deps;
  const presetGrid = div(
    { className: 'preset-grid' },
    ...FILTER_PRESETS.map((preset) => createThumbnailPresetCard(preset.name, preset.values, preset.icon)),
  );

  const updateFilter = <K extends keyof VideoFilters>(key: K, value: VideoFilters[K]) => {
    filters[key] = value;
    applyVideoFilters();
  };

  toolContainer.append(
    p({ className: 'section-title' }, 'One-Click Filter Presets'),
    presetGrid,
    p({ className: 'section-title mt-lg' }, 'Basic Adjustments'),
    createSliderControl('Exposure', filters.exposure, 0, 200, (v) => updateFilter('exposure', v)),
    createSliderControl('Brightness', filters.brightness, 0, 200, (v) => updateFilter('brightness', v)),
    createSliderControl('Contrast', filters.contrast, 0, 200, (v) => updateFilter('contrast', v)),
    createSliderControl('Saturation', filters.saturate, 0, 200, (v) => updateFilter('saturate', v)),
    createSliderControl('Temperature', filters.temperature, -50, 50, (v) => updateFilter('temperature', v)),
    createSliderControl('Tint', filters.tint, -50, 50, (v) => updateFilter('tint', v)),
    createSliderControl('Highlights', filters.highlights, 0, 200, (v) => updateFilter('highlights', v)),
    createSliderControl('Shadows', filters.shadows, 0, 200, (v) => updateFilter('shadows', v)),
    p({ className: 'section-title mt-lg' }, 'Creative Effects'),
    createSliderControl('Blur (px)', filters.blur, 0, 20, (v) => updateFilter('blur', v)),
    createSliderControl('Sharpen', filters.sharpen, 0, 100, (v) => updateFilter('sharpen', v)),
    createSliderControl('Grayscale (%)', filters.grayscale, 0, 100, (v) => updateFilter('grayscale', v)),
    createSliderControl('Sepia (%)', filters.sepia, 0, 100, (v) => updateFilter('sepia', v)),
    createSliderControl('Vignette', filters.vignette, 0, 100, (v) => updateFilter('vignette', v)),
    createSliderControl('Film Grain', filters.filmGrain, 0, 100, (v) => updateFilter('filmGrain', v)),
    createSliderControl('Fade', filters.fade, 0, 100, (v) => updateFilter('fade', v)),
    p({ className: 'helper-text' }, 'Some creative effects are stored as settings but need dedicated shader or canvas implementations for accurate rendering.'),
  );
}
