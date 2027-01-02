import type { VideoEditorPanelsDeps } from './panels/shared';
import { renderFiltersPanel } from './panels/filters';
import { renderTransformPanel } from './panels/transform';
import { renderAudioPanel } from './panels/audio';
import { renderCaptionsPanel } from './panels/captions';

export type { VideoEditorPanelsDeps };

export function createVideoEditorPanels(deps: VideoEditorPanelsDeps) {
  return {
    renderFiltersTab: () => renderFiltersPanel(deps),
    renderTransformTab: () => renderTransformPanel(deps),
    renderAudioTab: () => renderAudioPanel(deps),
    renderCaptionsTab: () => renderCaptionsPanel(deps),
  };
}