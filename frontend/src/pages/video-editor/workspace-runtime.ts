import { createTimelineTrackShell, createVideoEditorTabBar } from './editor-shell';
import { createVideoEditorLayout } from './layout';
import { bindEditorShortcuts } from './shortcuts';
import type { VideoTab } from './types';

export interface VideoEditorWorkspaceRuntimeDependencies {
  fileInput: HTMLInputElement;
  interactionToggleButton: HTMLButtonElement;
  toolContainer: HTMLElement;
  videoContainer: HTMLElement;
  playerHud: HTMLElement;
  timelineRuler: HTMLElement;
  timelineTrackArea: HTMLElement;
  activeTab: VideoTab;
  onTabChange: (tab: VideoTab) => void;
  undo: () => void;
  redo: () => void;
  flushVideo: () => void;
  renderVideo: () => void;
  zoomViewport: (scale: number) => void;
  resetZoom: () => void;
  resetEditor: () => void;
  saveChanges: () => void;
  togglePlay: () => void;
  updateTransforms: () => void;
  pushState: () => void;
  getDuration: () => number;
  getInteractionMode: () => boolean;
  videoElement: HTMLVideoElement;
  setRotation: (value: number) => void;
  getRotation: () => number;
  getFlipH: () => boolean;
  setFlipH: (value: boolean) => void;
}

export function createVideoEditorWorkspaceRuntime({
  fileInput,
  interactionToggleButton,
  toolContainer,
  videoContainer,
  playerHud,
  timelineRuler,
  timelineTrackArea,
  activeTab,
  onTabChange,
  undo,
  redo,
  flushVideo,
  renderVideo,
  zoomViewport,
  resetZoom,
  resetEditor,
  saveChanges,
  togglePlay,
  updateTransforms,
  pushState,
  getDuration,
  getInteractionMode,
  videoElement,
  setRotation,
  getRotation,
  getFlipH,
  setFlipH,
}: VideoEditorWorkspaceRuntimeDependencies) {
  const tabs: { id: VideoTab; label: string }[] = [
    { id: 'timeline', label: 'TRIM' },
    { id: 'filters', label: 'FILTERS' },
    { id: 'transform', label: 'CANVAS' },
    { id: 'audio', label: 'AUDIO' },
    { id: 'captions', label: 'TEXT' },
    { id: 'export', label: 'EXPORT' },
  ];
  const sidePanelNav = createVideoEditorTabBar({ tabs, activeTab, onTabChange });
  const timelineContainer = createTimelineTrackShell({ timelineRuler, timelineTrackArea });
  const layout = createVideoEditorLayout({
    fileInput,
    interactionToggleButton,
    toolContainer,
    videoContainer,
    playerHud,
    timelineContainer,
    sidePanelNav,
    onUndo: undo,
    onRedo: redo,
    onFlushVideo: flushVideo,
    onRenderVideo: renderVideo,
    zoomIn: () => zoomViewport(1.15),
    zoomOut: () => zoomViewport(1 / 1.15),
    resetZoom,
    resetEditor,
    saveChanges,
  });

  bindEditorShortcuts({
    undo,
    redo,
    togglePlay,
    zoomViewport,
    updateTransforms,
    pushState,
    duration: getDuration,
    interactionModeEnabled: getInteractionMode,
    videoElement,
    setRotation,
    rotationValue: getRotation,
    flipHValue: getFlipH,
    setFlipH,
  });

  return { ...layout, sidePanelNav, timelineContainer, tabs };
}
