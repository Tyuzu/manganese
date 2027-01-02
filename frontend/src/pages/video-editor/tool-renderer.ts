import { div } from '../../components/ui/dom';
import { createDetailPanel } from '../shared';
import type { BlendMode, ClipTransition, VideoEditorState, VideoTab, TimelineClipSegment } from './types';
import { createTimelinePanel } from './timeline';
import { createExportPanel } from './export';
import type { createEditorControls } from './controls';
import type { createVideoEditorPanels } from './panels';

export interface VideoEditorToolState {
  isVideoReady: boolean;
  activeTab: VideoTab;
  renderProgress: number;
  isRendering: boolean;
  trimStart: number;
  trimEnd: number;
  duration: number;
  playbackRate: number;
  activeTransition: ClipTransition;
  currentTime: number;
  clipSegments: TimelineClipSegment[];
  exportResolution: '720p' | '1080p' | '4k';
  exportFps: 24 | 30 | 60;
  exportFormat: 'webm' | 'mp4';
  exportBitrate: number;
  activeBlendMode: BlendMode;
  aspectRatio: VideoEditorState['aspectRatio'];
  captionCount: number;
  historyIndex: number;
  historyLength: number;
}

export interface VideoEditorToolRendererContext {
  toolContainer: HTMLElement;
  videoElement: HTMLVideoElement;
  getState: () => VideoEditorToolState;
  editorPanels: ReturnType<typeof createVideoEditorPanels>;
  controls: Pick<ReturnType<typeof createEditorControls>, 'createSliderControl' | 'createSelectDropdown' | 'createPresetButton'>;
  setTrimStart: (value: number) => void;
  setTrimEnd: (value: number) => void;
  setPlaybackRate: (value: number) => void;
  setActiveTransition: (value: ClipTransition) => void;
  setActiveBlendMode: (value: BlendMode) => void;
  setExportResolution: (value: '720p' | '1080p' | '4k') => void;
  setExportFps: (value: 24 | 30 | 60) => void;
  setExportFormat: (value: 'webm' | 'mp4') => void;
  setExportBitrate: (value: number) => void;
  pushState: () => void;
  updateTrimMarkers: () => void;
  updateCaptions: () => void;
  applyVideoFilters: () => void;
  renderTimelineRows: () => void;
  startVideoExport: () => Promise<void>;
  cancelVideoExport: () => void;
  exportProjectFile: () => void;
  importProjectFile: () => Promise<void>;
}

export function createVideoEditorToolRenderer(context: VideoEditorToolRendererContext) {
  const {
    toolContainer, videoElement, editorPanels, controls, getState,
    setTrimStart, setTrimEnd, setPlaybackRate, setActiveTransition, setActiveBlendMode,
    setExportResolution, setExportFps, setExportFormat, setExportBitrate,
    pushState, updateTrimMarkers, updateCaptions, applyVideoFilters,
    renderTimelineRows, startVideoExport, cancelVideoExport, exportProjectFile, importProjectFile,
  } = context;
  let renderProgressLabel: HTMLElement | null = null;
  let renderProgressFill: HTMLElement | null = null;

  function renderTimelineTab(): void {
    const state = getState();
    createTimelinePanel({
      state: {
        trimStart: state.trimStart,
        trimEnd: state.trimEnd,
        duration: state.duration,
        playbackRate: state.playbackRate,
        activeTransition: state.activeTransition,
        currentTime: state.currentTime,
        clipSegments: state.clipSegments,
        videoElement,
      },
      toolContainer,
      createSliderControl: controls.createSliderControl,
      createSelectDropdown: controls.createSelectDropdown,
      createPresetButton: controls.createPresetButton,
      setTrimStart,
      setTrimEnd,
      setActiveTransition,
      setPlaybackRate,
      renderToolControls,
      pushState,
      updateTrimMarkers,
      updateCaptions,
      applyVideoFilters,
      renderTimelineRows,
    }).renderTimelineTab();
  }

  function renderToolControls(): void {
    const state = getState();
    toolContainer.replaceChildren();
    if (!state.isVideoReady) return;
    renderTimelineRows();
    renderProgressLabel = null;
    renderProgressFill = null;

    if (state.activeTab === 'timeline') renderTimelineTab();
    else if (state.activeTab === 'filters') editorPanels.renderFiltersTab();
    else if (state.activeTab === 'transform') editorPanels.renderTransformTab();
    else if (state.activeTab === 'audio') editorPanels.renderAudioTab();
    else if (state.activeTab === 'captions') editorPanels.renderCaptionsTab();
    else if (state.activeTab === 'export') {
      const exportPanel = createExportPanel({
        toolContainer,
        renderProgress: state.renderProgress,
        isRendering: state.isRendering,
        trimStart: state.trimStart,
        trimEnd: state.trimEnd,
        duration: state.duration,
        exportResolution: state.exportResolution,
        exportFps: state.exportFps,
        exportFormat: state.exportFormat,
        exportBitrate: state.exportBitrate,
        activeTransition: state.activeTransition,
        activeBlendMode: state.activeBlendMode,
        renderProgressLabel,
        renderProgressFill,
        renderToolControls,
        setExportResolution,
        setExportFps,
        setExportFormat,
        setExportBitrate,
        setActiveTransition,
        setActiveBlendMode,
        createSelectDropdown: controls.createSelectDropdown,
        createPresetButton: controls.createPresetButton,
        pushState,
        startVideoExport,
        cancelVideoExport,
        exportProjectFile,
        importProjectFile,
        aspectRatio: state.aspectRatio,
      });
      renderProgressLabel = exportPanel.progressLabel;
      renderProgressFill = exportPanel.progressFill;
    }

    toolContainer.append(div({ className: 'project-summary-wrapper' }, createDetailPanel('Project Summary', [
      { label: 'Aspect Ratio', value: state.aspectRatio },
      { label: 'Active Region', value: state.duration ? `${state.trimStart.toFixed(1)}s – ${state.trimEnd.toFixed(1)}s` : '—' },
      { label: 'Clip Segments', value: String(state.clipSegments.length) },
      { label: 'Caption Cues', value: String(state.captionCount) },
      { label: 'History Stack', value: `${state.historyIndex + 1} / ${state.historyLength}` },
      { label: 'Render Status', value: state.isRendering ? 'Rendering' : 'Ready' },
    ])));
  }

  function updateProgress(progress: number): void {
    const safeProgress = Math.min(100, Math.max(0, progress));
    if (renderProgressLabel) renderProgressLabel.textContent = `Rendering Video... ${Math.round(safeProgress)}%`;
    if (renderProgressFill) renderProgressFill.style.width = `${safeProgress}%`;
  }

  return { renderToolControls, updateProgress };
}
